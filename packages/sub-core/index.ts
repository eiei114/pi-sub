/**
 * sub-core - Shared usage data core for sub-* extensions.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { TSchema } from "typebox";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Dependencies, ProviderName, SubCoreState, UsageSnapshot } from "./src/types.js";
import { getDefaultSettings, type Settings } from "./src/settings-types.js";
import type { ProviderUsageEntry } from "./src/usage/types.js";
import type { UsageUpdate } from "./src/usage/controller.js";
import { createDefaultDependencies } from "./src/dependencies.js";
import { onCacheSnapshot, onCacheUpdate, watchCacheUpdates, type Cache } from "./src/cache.js";
import { isExpectedMissingData } from "./src/errors.js";
import { prioritizeWindowsForModel } from "./src/utils.js";
import { readDirectoryIdentity } from "./src/dir-identity.js";

import { clearSettingsCache, loadSettings, saveSettings, SETTINGS_PATH } from "./src/settings.js";
import { SCOPED_USAGE_EVENT, type ScopedUsageRequest } from "@eiei114/pi-sub-shared";

const FORCE_REFRESH_PARAMETERS = {
	type: "object",
	properties: {
		force: { type: "boolean", description: "Force refresh" },
	},
} as unknown as TSchema;

function isActiveCodex(ctx: ExtensionContext): boolean {
	return /^openai-codex(?:-\d+)?$/.test(ctx.model?.provider ?? "");
}

/**
 * Start a fire-and-forget refresh. Refreshes load modules lazily, and a load can reject mid-session
 * (for example when a package update replaced files). An unhandled rejection would crash Pi's
 * interactive mode. Failed loads are not cached, so the next refresh retries them.
 */
function runInBackground(task: Promise<unknown>): void {
	task.catch(() => undefined);
}

function createLazyLoader<T>(load: () => Promise<T>): { get: () => T | undefined; load: () => Promise<T> } {
	let cached: T | undefined;
	let pending: Promise<T> | undefined;
	return {
		get: () => cached,
		load: () => {
			if (cached) return Promise.resolve(cached);
			pending ??= load()
				.then((value) => {
					cached = value;
					return value;
				})
				.catch((error) => {
					pending = undefined;
					throw error;
				});
			return pending;
		},
	};
}

type SubCoreRequest =
	| {
			type?: "current";
			includeSettings?: boolean;
			reply: (payload: { state: SubCoreState; settings?: Settings }) => void;
	  }
	| {
			type: "entries";
			force?: boolean;
			reply: (payload: { entries: ProviderUsageEntry[] }) => void;
	  };

type SubCoreAction = {
	type: "refresh" | "cycleProvider";
	force?: boolean;
};

const TOOL_NAMES = {
	usage: ["sub_get_usage", "get_current_usage"],
	allUsage: ["sub_get_all_usage", "get_all_usage"],
} as const;

type ToolName = (typeof TOOL_NAMES)[keyof typeof TOOL_NAMES][number];

const SETTINGS_FALLBACK_POLL_MS = 30_000;
/** Largest delay `setTimeout` accepts; longer delays overflow and fire after 1 ms. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

type SubCoreGlobalState = { active: boolean };
const subCoreGlobal = globalThis as typeof globalThis & { __piSubCore?: SubCoreGlobalState };

function deepMerge<T extends object>(target: T, source: Partial<T>): T {
	const result = { ...target } as T;
	for (const key of Object.keys(source) as (keyof T)[]) {
		const sourceValue = source[key];
		const targetValue = result[key];
		if (
			sourceValue !== undefined &&
			typeof sourceValue === "object" &&
			sourceValue !== null &&
			!Array.isArray(sourceValue) &&
			typeof targetValue === "object" &&
			targetValue !== null &&
			!Array.isArray(targetValue)
		) {
			result[key] = deepMerge(targetValue as object, sourceValue as object) as T[keyof T];
		} else if (sourceValue !== undefined) {
			result[key] = sourceValue as T[keyof T];
		}
	}
	return result;
}

function stripUsageProvider(usage?: UsageSnapshot): Omit<UsageSnapshot, "provider"> | undefined {
	if (!usage) return undefined;
	const { provider: _provider, ...rest } = usage;
	return rest;
}

/**
 * Create the extension
 */
export default function createExtension(pi: ExtensionAPI, deps: Dependencies = createDefaultDependencies()): void {
	if (subCoreGlobal.__piSubCore?.active) {
		return;
	}
	subCoreGlobal.__piSubCore = { active: true };

	let usageRefreshTimer: ReturnType<typeof setTimeout> | undefined;
	let statusRefreshTimer: ReturnType<typeof setTimeout> | undefined;
	let refreshScheduleVersion = 0;
	let lastContext: ExtensionContext | undefined;
	let lastUsageRefreshAt = 0;
	let lastStatusRefreshAt = 0;
	let settings: Settings = getDefaultSettings();
	let settingsLoaded = false;
	let toolsRegistered = false;
	let lastState: SubCoreState = {};
	let settingsSnapshot = "";
	let settingsMtimeMs = 0;
	let settingsDebounce: NodeJS.Timeout | undefined;
	let settingsWatcher: fs.FSWatcher | undefined;
	let settingsPoll: NodeJS.Timeout | undefined;
	let settingsWatchStarted = false;
	const scopedLifecycle = new AbortController();
	let disposed = false;
	let startupWatchTimer: NodeJS.Timeout | undefined;
	const eventUnsubscribers: Array<() => void> = [];
	function onBus(event: string, handler: (payload: unknown) => void): void {
		eventUnsubscribers.push(pi.events.on(event, (payload) => {
			if (!disposed) return handler(payload);
		}));
	}

	const controllerLoader = createLazyLoader(() =>
		import("./src/usage/controller.js").then(({ createUsageController }) => createUsageController(deps)),
	);
	const fetchModuleLoader = createLazyLoader(() => import("./src/usage/fetch.js"));
	const activeCodexLoader = createLazyLoader(() =>
		import("./src/usage/active-codex.js").then(({ createActiveCodexUsage }) => createActiveCodexUsage(deps)),
	);
	const scopedRequestLoader = createLazyLoader(() => import("./src/usage/scoped-request.js"));

	let selectionVersion = 0;
	let selection: string | undefined;
	function selectContext(ctx: ExtensionContext): void {
		const next = `${ctx.model?.provider}/${ctx.model?.id}`;
		if (selection !== next) {
			selection = next;
			selectionVersion++;
			activeCodexLoader.get()?.clear();
		}
		lastContext = ctx;
	}
	const controllerState = {
		currentProvider: undefined as ProviderName | undefined,
		cachedUsage: undefined as UsageSnapshot | undefined,
		providerCycleIndex: 0,
	};

	let lastAllSnapshot = "";
	let lastCurrentSnapshot = "";

	const emitCurrentUpdate = (provider?: ProviderName, usage?: UsageSnapshot): void => {
		if (disposed) return;
		const model = lastContext?.model;
		const sorted = usage && model
			? { ...usage, windows: prioritizeWindowsForModel(usage.windows, model) }
			: usage;
		lastState = { provider, usage: sorted };
		const payload = JSON.stringify(lastState);
		if (payload === lastCurrentSnapshot) return;
		lastCurrentSnapshot = payload;
		pi.events.emit("sub-core:update-current", { state: lastState });
	};

	const unsubscribeCacheSnapshot = onCacheSnapshot((cache: Cache) => {
		const ttlMs = settings.behavior.refreshInterval * 1000;
		const now = Date.now();
		const entries: ProviderUsageEntry[] = [];
		const activeCodex = activeCodexLoader.get();
		const codexScoped = Boolean(activeCodex?.provider) || Boolean(lastContext && isActiveCodex(lastContext));
		for (const provider of settings.providerOrder) {
			if (provider === "codex" && codexScoped) {
				if (activeCodex?.usage) entries.push({ provider, usage: activeCodex.usage });
				continue;
			}
			const entry = cache[provider];
			if (!entry || !entry.usage) continue;
			if (now - entry.fetchedAt >= ttlMs) continue;
			const usage = { ...entry.usage, status: entry.status };
			if (usage.error && isExpectedMissingData(usage.error)) continue;
			entries.push({ provider, usage });
		}
		const payload = JSON.stringify({ provider: controllerState.currentProvider, entries });
		if (payload === lastAllSnapshot) return;
		lastAllSnapshot = payload;
		pi.events.emit("sub-core:update-all", {
			state: { provider: controllerState.currentProvider, entries },
		});
	});

	const unsubscribeCache = onCacheUpdate((provider, entry) => {
		if (provider === "codex" && (activeCodexLoader.get()?.provider || (lastContext && isActiveCodex(lastContext)))) return;
		if (!controllerState.currentProvider || provider !== controllerState.currentProvider) return;
		const usage = entry?.usage ? { ...entry.usage, status: entry.status } : undefined;
		controllerState.cachedUsage = usage;
		emitCurrentUpdate(controllerState.currentProvider, usage);
	});

	let stopCacheWatch: (() => void) | undefined;
	let cacheWatchStarted = false;

	const startCacheWatch = (): void => {
		if (cacheWatchStarted) return;
		cacheWatchStarted = true;
		stopCacheWatch = watchCacheUpdates();
	};

	function emitUpdate(update: UsageUpdate): void {
		emitCurrentUpdate(update.provider, update.usage);
	}

	async function refresh(
		ctx: ExtensionContext,
		options?: { force?: boolean; allowStaleCache?: boolean; skipFetch?: boolean }
	) {
		if (disposed) return;
		selectContext(ctx);
		ensureSettingsLoaded();
		const version = selectionVersion;
		try {
			if (isActiveCodex(ctx)) {
				const enabled = settings.providers.codex.enabled;
				if (enabled === "off" || enabled === false) {
					controllerState.currentProvider = undefined;
					controllerState.cachedUsage = undefined;
					activeCodexLoader.get()?.clear();
					emitCurrentUpdate();
					return;
				}
				const codex = activeCodexLoader.get() ?? (await activeCodexLoader.load());
				if (disposed || version !== selectionVersion) return;
				controllerState.currentProvider = "codex";
				await codex.refresh(ctx, settings.behavior.refreshInterval * 1000,
					settings.behavior.minRefreshInterval * 1000, (usage) => {
						if (version !== selectionVersion) return;
						controllerState.cachedUsage = usage;
						emitCurrentUpdate("codex", usage);
					}, options);
				return;
			}
			if (!ctx.model) {
				controllerState.currentProvider = undefined;
				controllerState.cachedUsage = undefined;
				emitCurrentUpdate();
				return;
			}
			const controller = controllerLoader.get() ?? (await controllerLoader.load());
			if (disposed || version !== selectionVersion) return;
			await controller.refresh(ctx, settings, controllerState, (update) => {
				if (version === selectionVersion) emitUpdate(update);
			}, options);
		} finally {
			if (!options?.skipFetch) {
				lastUsageRefreshAt = Date.now();
			}
		}
	}

	async function refreshStatus(
		ctx: ExtensionContext,
		options?: { force?: boolean; allowStaleCache?: boolean; skipFetch?: boolean }
	) {
		if (disposed) return;
		selectContext(ctx);
		ensureSettingsLoaded();
		const version = selectionVersion;
		try {
			if (isActiveCodex(ctx)) {
				if (options?.skipFetch) return;
				const { refreshStatusForProvider } = fetchModuleLoader.get() ?? (await fetchModuleLoader.load());
				if (disposed || version !== selectionVersion) return;
				const status = await refreshStatusForProvider(deps, settings, "codex", options);
				const codex = activeCodexLoader.get();
				if (version === selectionVersion && codex?.usage) {
					emitCurrentUpdate("codex", { ...codex.usage, status });
				}
				return;
			}
			if (!ctx.model) {
				controllerState.currentProvider = undefined;
				controllerState.cachedUsage = undefined;
				emitCurrentUpdate();
				return;
			}
			const controller = controllerLoader.get() ?? (await controllerLoader.load());
			if (disposed || version !== selectionVersion) return;
			await controller.refreshStatus(ctx, settings, controllerState, (update) => {
				if (version === selectionVersion) emitUpdate(update);
			}, options);
		} finally {
			if (!options?.skipFetch) {
				lastStatusRefreshAt = Date.now();
			}
		}
	}

	async function cycleProvider(ctx: ExtensionContext): Promise<void> {
		ensureSettingsLoaded();
		const controller = controllerLoader.get() ?? (await controllerLoader.load());
		if (disposed) return;
		await controller.cycleProvider(ctx, settings, controllerState, emitUpdate);
	}

	function schedulePeriodicRefresh(
		scheduleVersion: number,
		requestedIntervalMs: number,
		getLastAt: () => number,
		run: (ctx: ExtensionContext) => Promise<void>,
		setTimer: (timer: ReturnType<typeof setTimeout> | undefined) => void,
	): void {
		// Settings read from disk are not validated: treat NaN as disabled. Intervals beyond the
		// setTimeout limit stay intact for the elapsed-time check; only each timeout delay is capped
		// below, otherwise Node overflows it to 1 ms and the timer chain re-arms every millisecond.
		if (!Number.isFinite(requestedIntervalMs) || requestedIntervalMs <= 0 || disposed) return;
		const intervalMs = requestedIntervalMs;
		const isStale = () => disposed || scheduleVersion !== refreshScheduleVersion;
		const coldStartDelayMs = Math.min(intervalMs, 10_000);
		const arm = (delayMs: number): void => {
			if (isStale()) return;
			const timer = setTimeout(() => {
				setTimer(undefined);
				if (isStale()) return;
				if (!lastContext) {
					// Keep the <=10s cold-start deadline when the session context arrives late.
					arm(coldStartDelayMs);
					return;
				}
				const lastAt = getLastAt();
				const elapsed = lastAt > 0 ? Date.now() - lastAt : intervalMs;
				if (elapsed >= intervalMs) {
					runInBackground(run(lastContext).finally(() => {
						if (!isStale()) {
							arm(intervalMs);
						}
					}));
				} else {
					arm(Math.max(1, intervalMs - elapsed));
				}
			}, Math.min(MAX_TIMER_DELAY_MS, Math.max(1, delayMs)));
			timer.unref?.();
			setTimer(timer);
		};
		const lastAt = getLastAt();
		const initialDelay = lastAt > 0
			? Math.max(1, intervalMs - (Date.now() - lastAt))
			: coldStartDelayMs;
		arm(initialDelay);
	}

	function setupRefreshInterval(): void {
		if (disposed) return;
		const scheduleVersion = ++refreshScheduleVersion;
		if (usageRefreshTimer) {
			clearTimeout(usageRefreshTimer);
			usageRefreshTimer = undefined;
		}
		if (statusRefreshTimer) {
			clearTimeout(statusRefreshTimer);
			statusRefreshTimer = undefined;
		}

		schedulePeriodicRefresh(
			scheduleVersion,
			settings.behavior.refreshInterval * 1000,
			() => lastUsageRefreshAt,
			(ctx) => refresh(ctx),
			(timer) => { usageRefreshTimer = timer; },
		);
		schedulePeriodicRefresh(
			scheduleVersion,
			settings.statusRefresh.refreshInterval * 1000,
			() => lastStatusRefreshAt,
			(ctx) => refreshStatus(ctx),
			(timer) => { statusRefreshTimer = timer; },
		);
	}

	function applySettingsPatch(patch: Partial<Settings>): void {
		ensureSettingsLoaded();
		settings = deepMerge(settings, patch);
		if (saveSettings(settings)) {
			settingsSnapshot = JSON.stringify(settings, null, 2);
			try {
				const stat = fs.statSync(SETTINGS_PATH, { throwIfNoEntry: false });
				if (stat?.mtimeMs) settingsMtimeMs = stat.mtimeMs;
			} catch {
				// Ignore
			}
		}
		setupRefreshInterval();
		pi.events.emit("sub-core:settings:updated", { settings });
	}

	function readSettingsFile(): string | undefined {
		try {
			return fs.readFileSync(SETTINGS_PATH, "utf-8");
		} catch {
			return undefined;
		}
	}

	function applySettingsFromDisk(): void {
		clearSettingsCache();
		settings = loadSettings();
		registerToolsFromSettings(settings);
		setupRefreshInterval();
		pi.events.emit("sub-core:settings:updated", { settings });
		if (lastContext) {
			runInBackground(refresh(lastContext, { allowStaleCache: true, skipFetch: true }));
			runInBackground(refreshStatus(lastContext, { allowStaleCache: true, skipFetch: true }));
		}
	}

	function refreshSettingsSnapshot(): void {
		const content = readSettingsFile();
		if (!content || content === settingsSnapshot) return;
		try {
			JSON.parse(content);
		} catch {
			return;
		}
		settingsSnapshot = content;
		applySettingsFromDisk();
	}

	function checkSettingsFile(forceRead = false): void {
		if (disposed) return;
		try {
			const stat = fs.statSync(SETTINGS_PATH, { throwIfNoEntry: false });
			if (!stat || !stat.mtimeMs) return;
			if (!forceRead && stat.mtimeMs === settingsMtimeMs) return;
			settingsMtimeMs = stat.mtimeMs;
			refreshSettingsSnapshot();
		} catch {
			// Ignore missing files
		}
	}

	function scheduleSettingsRefresh(): void {
		if (disposed) return;
		if (settingsDebounce) clearTimeout(settingsDebounce);
		settingsDebounce = setTimeout(() => {
			settingsDebounce = undefined;
			checkSettingsFile(true);
		}, 200);
		settingsDebounce.unref?.();
	}

	const settingsDir = path.dirname(SETTINGS_PATH);
	const settingsFileName = path.basename(SETTINGS_PATH);

	function startSettingsFallbackPoll(): void {
		if (disposed || settingsPoll) return;
		settingsPoll = setInterval(() => {
			if (!settingsWatcher && tryAttachSettingsWatcher()) {
				if (settingsPoll) {
					clearInterval(settingsPoll);
					settingsPoll = undefined;
				}
			}
			checkSettingsFile();
		}, SETTINGS_FALLBACK_POLL_MS);
		settingsPoll.unref?.();
	}

	function detachSettingsWatcher(target: fs.FSWatcher): void {
		target.close();
		if (settingsWatcher === target) {
			settingsWatcher = undefined;
			startSettingsFallbackPoll();
		}
	}

	function tryAttachSettingsWatcher(): boolean {
		if (disposed || settingsWatcher) return Boolean(settingsWatcher);
		const watchedDirIdentity = readDirectoryIdentity(settingsDir);
		try {
			const nextWatcher = fs.watch(settingsDir, (eventType, filename) => {
				if (disposed) return;
				const changed = filename?.toString();
				if (
					eventType === "rename"
					&& changed !== settingsFileName
					&& watchedDirIdentity !== undefined
					&& readDirectoryIdentity(settingsDir) !== watchedDirIdentity
				) {
					// The settings directory was removed or replaced; this watcher no longer sees it.
					detachSettingsWatcher(nextWatcher);
					return;
				}
				if (changed && changed !== settingsFileName) return;
				scheduleSettingsRefresh();
			});
			nextWatcher.unref?.();
			nextWatcher.on?.("error", () => detachSettingsWatcher(nextWatcher));
			settingsWatcher = nextWatcher;
			return true;
		} catch {
			settingsWatcher = undefined;
			return false;
		}
	}

	function startSettingsWatch(): void {
		if (disposed) return;
		if (settingsWatchStarted) return;
		settingsWatchStarted = true;
		// Keep the snapshot taken when settings loaded, even if the file was missing then; capturing
		// here would treat a file created before the watcher attaches as the baseline.
		if (tryAttachSettingsWatcher()) {
			// The watcher attaches a tick after settings load; catch edits made in between.
			checkSettingsFile(true);
		} else {
			startSettingsFallbackPoll();
		}
	}

	function captureSettingsSnapshot(): void {
		const content = readSettingsFile();
		if (!content) return;
		settingsSnapshot = content;
		try {
			const stat = fs.statSync(SETTINGS_PATH, { throwIfNoEntry: false });
			if (stat?.mtimeMs) settingsMtimeMs = stat.mtimeMs;
		} catch {
			// Ignore
		}
	}

	async function getEntries(force?: boolean): Promise<ProviderUsageEntry[]> {
		ensureSettingsLoaded();
		const [controller, fetchMod] = await Promise.all([controllerLoader.load(), fetchModuleLoader.load()]);
		const scopedCodex = lastContext && isActiveCodex(lastContext);
		const enabledProviders = (await controller.getEnabledProviders(settings))
			.filter((provider) => !scopedCodex || provider !== "codex");
		const entries = force
			? await fetchMod.fetchUsageEntries(deps, settings, enabledProviders, { force: true })
			: await fetchMod.getCachedUsageEntries(enabledProviders, settings);
		if (lastContext && isActiveCodex(lastContext)) {
			if (force) await refresh(lastContext, { force });
			const codex = activeCodexLoader.get();
			if (codex?.usage) entries.push({ provider: "codex", usage: codex.usage });
		}
		return entries;
	}

	const registerUsageTool = (name: ToolName): void => {
		pi.registerTool({
			name,
			label: "Sub Usage",
			description: "Refresh and return the latest subscription usage snapshot.",
			parameters: FORCE_REFRESH_PARAMETERS,
			async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
				const { force } = params as { force?: boolean };
				await refresh(ctx, { force: force ?? true });
				const payload = { provider: lastState.provider, usage: stripUsageProvider(lastState.usage) };
				return {
					content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
					details: payload,
				};
			},
		});
	};

	const registerAllUsageTool = (name: ToolName): void => {
		pi.registerTool({
			name,
			label: "Sub All Usage",
			description: "Refresh and return usage snapshots for all enabled providers.",
			parameters: FORCE_REFRESH_PARAMETERS,
			async execute(_toolCallId, params, _signal, _onUpdate, _ctx) {
				const { force } = params as { force?: boolean };
				const entries = await getEntries(force ?? true);
				const payload = entries.map((entry) => ({
					provider: entry.provider,
					usage: stripUsageProvider(entry.usage),
				}));
				return {
					content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
					details: { entries: payload },
				};
			},
		});
	};

	function registerToolsFromSettings(nextSettings: Settings): void {
		if (toolsRegistered) return;
		const usageToolEnabled = nextSettings.tools?.usageTool ?? false;
		const allUsageToolEnabled = nextSettings.tools?.allUsageTool ?? false;

		if (usageToolEnabled) {
			for (const name of TOOL_NAMES.usage) {
				registerUsageTool(name);
			}
		}
		if (allUsageToolEnabled) {
			for (const name of TOOL_NAMES.allUsage) {
				registerAllUsageTool(name);
			}
		}
		toolsRegistered = true;
	}

	function ensureSettingsLoaded(): void {
		if (settingsLoaded) return;
		settings = loadSettings();
		settingsLoaded = true;
		// Snapshot the file now so the watcher's first comparison catches edits made before it attaches.
		captureSettingsSnapshot();
		registerToolsFromSettings(settings);
		setupRefreshInterval();
		startupWatchTimer = setTimeout(() => {
			if (disposed) return;
			startCacheWatch();
			startSettingsWatch();
		}, 0);
		startupWatchTimer.unref?.();
	}
	pi.registerCommand("sub-core:settings", {
		description: "Open sub-core settings",
		handler: async (_args, ctx) => {
			ensureSettingsLoaded();
			const handleSettingsChange = async (updatedSettings: Settings) => {
				applySettingsPatch(updatedSettings);
				if (lastContext) {
					await refresh(lastContext);
				}
			};

			const { showSettingsUI } = await import("./src/settings-ui.js");
			const newSettings = await showSettingsUI(ctx, handleSettingsChange);
			settings = newSettings;
			applySettingsPatch(newSettings);
			if (lastContext) {
				await refresh(lastContext);
			}
		},
	});

	const unsubscribeScopedUsage = pi.events.on(SCOPED_USAGE_EVENT, async (payload) => {
		if (scopedLifecycle.signal.aborted || !payload || typeof payload !== "object") return;
		const request = payload as ScopedUsageRequest;
		if (
			typeof request.reply !== "function"
			|| typeof request.provider !== "string"
			|| request.provider.length > 100
		) return;
		// Reading usage must not initialize settings, migrations, timers or tool registration.
		if (!settingsLoaded) {
			try {
				request.reply({ version: 1, provider: request.provider, error: { code: "FETCH_FAILED" } });
			} catch { /* Consumer callback. */ }
			return;
		}
		try {
			const { readScopedUsage } = scopedRequestLoader.get() ?? (await scopedRequestLoader.load());
			if (scopedLifecycle.signal.aborted || disposed) return;
			const response = await readScopedUsage(request, deps, settings, scopedLifecycle.signal);
			if (!scopedLifecycle.signal.aborted && !disposed && response) {
				try {
					request.reply(response);
				} catch { /* Consumers own their callback failures. */ }
			}
		} catch {
			if (!scopedLifecycle.signal.aborted && !disposed) {
				try {
					request.reply({ version: 1, provider: request.provider, error: { code: "FETCH_FAILED" } });
				} catch { /* Consumer callback. */ }
			}
		}
	});

	onBus("sub-core:request", async (payload) => {
		ensureSettingsLoaded();
		const request = payload as SubCoreRequest;
		if (request.type === "entries") {
			const entries = await getEntries(request.force);
			if (lastContext && settings.statusRefresh.refreshInterval > 0) {
				await refreshStatus(lastContext, { force: request.force });
			}
			request.reply({ entries });
			return;
		}
		request.reply({
			state: lastState,
			settings: request.includeSettings ? settings : undefined,
		});
	});

	onBus("sub-core:settings:patch", (payload) => {
		const patch = (payload as { patch?: Partial<Settings> }).patch;
		if (!patch) return;
		applySettingsPatch(patch);
		if (lastContext) {
			runInBackground(refresh(lastContext));
		}
	});

	onBus("sub-core:action", (payload) => {
		const action = payload as SubCoreAction;
		if (!lastContext) return;
		switch (action.type) {
			case "refresh":
				runInBackground(refresh(lastContext, { force: action.force }));
				break;
			case "cycleProvider":
				runInBackground(cycleProvider(lastContext));
				break;
		}
	});

	pi.on("session_start", async (_event, ctx) => {
		lastContext = ctx;
		ensureSettingsLoaded();
		runInBackground(refresh(ctx, { allowStaleCache: true, skipFetch: !isActiveCodex(ctx) }));
		runInBackground(refreshStatus(ctx, { allowStaleCache: true, skipFetch: true }));
		pi.events.emit("sub-core:ready", { state: lastState, settings });
	});

	pi.on("turn_start", async (_event, ctx) => {
		if (settings.behavior.refreshOnTurnStart) {
			await refresh(ctx);
		}
		if (settings.statusRefresh.refreshOnTurnStart) {
			await refreshStatus(ctx);
		}
	});

	pi.on("tool_result", async (_event, ctx) => {
		if (settings.behavior.refreshOnToolResult) {
			await refresh(ctx);
		}
		if (settings.statusRefresh.refreshOnToolResult) {
			await refreshStatus(ctx);
		}
	});

	pi.on("turn_end", async (_event, ctx) => {
		await refresh(ctx);
	});

	const resetUsageCache = async (ctx: ExtensionContext): Promise<void> => {
		controllerState.currentProvider = undefined;
		controllerState.cachedUsage = undefined;
		await refresh(ctx);
		await refreshStatus(ctx);
	};

	pi.on("session_before_switch", async (_event, ctx) => {
		await resetUsageCache(ctx);
	});

	pi.on("session_before_fork", async (_event, ctx) => {
		await resetUsageCache(ctx);
	});

	pi.on("model_select" as unknown as "session_start", async (_event: unknown, ctx: ExtensionContext) => {
		controllerState.currentProvider = undefined;
		controllerState.cachedUsage = undefined;
		runInBackground(refresh(ctx, { force: true, allowStaleCache: true }));
		runInBackground(refreshStatus(ctx, { force: true, allowStaleCache: true }));
	});

	pi.on("session_shutdown", async () => {
		scopedLifecycle.abort();
		if (typeof unsubscribeScopedUsage === "function") unsubscribeScopedUsage();
		disposed = true;
		if (startupWatchTimer) clearTimeout(startupWatchTimer);
		for (const unsubscribe of eventUnsubscribers) unsubscribe();
		selectionVersion++;
		activeCodexLoader.get()?.clear();
		if (usageRefreshTimer) {
			clearTimeout(usageRefreshTimer);
			usageRefreshTimer = undefined;
		}
		if (statusRefreshTimer) {
			clearTimeout(statusRefreshTimer);
			statusRefreshTimer = undefined;
		}
		if (settingsDebounce) {
			clearTimeout(settingsDebounce);
			settingsDebounce = undefined;
		}
		if (settingsPoll) {
			clearInterval(settingsPoll);
			settingsPoll = undefined;
		}
		settingsWatcher?.close();
		settingsWatcher = undefined;
		settingsWatchStarted = false;
		settingsSnapshot = "";
		settingsMtimeMs = 0;
		unsubscribeCache();
		unsubscribeCacheSnapshot();
		stopCacheWatch?.();
		stopCacheWatch = undefined;
		cacheWatchStarted = false;
		lastContext = undefined;
		subCoreGlobal.__piSubCore = undefined;
	});
}

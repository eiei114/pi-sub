import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const sourcePackageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(sourcePackageRoot, "..", "..");

// Probes start sub-core, whose cache watcher migrates legacy cache files that live next to the
// package (`src/paths.ts`). Run them from a disposable package copy so they never touch the checkout.
const packageCopyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-core-watch-pkg-"));
const packageRoot = path.join(packageCopyRoot, "package");
fs.mkdirSync(packageRoot, { recursive: true });
fs.copyFileSync(path.join(sourcePackageRoot, "index.ts"), path.join(packageRoot, "index.ts"));
fs.copyFileSync(path.join(sourcePackageRoot, "package.json"), path.join(packageRoot, "package.json"));
fs.cpSync(path.join(sourcePackageRoot, "src"), path.join(packageRoot, "src"), { recursive: true });
fs.symlinkSync(
	path.join(repoRoot, "node_modules"),
	path.join(packageRoot, "node_modules"),
	process.platform === "win32" ? "junction" : "dir",
);
test.after(() => {
	// Remove the node_modules link first so cleanup can never recurse into the real dependencies.
	fs.rmSync(path.join(packageRoot, "node_modules"), { force: true });
	fs.rmSync(packageCopyRoot, { recursive: true, force: true });
});

const indexUrl = pathToFileURL(path.join(packageRoot, "index.ts")).href;
const settingsUrl = pathToFileURL(path.join(packageRoot, "src/settings.ts")).href;
const settingsTypesUrl = pathToFileURL(path.join(packageRoot, "src/settings-types.ts")).href;

function runSubCoreProbe(t: test.TestContext, script: string): Record<string, unknown> {
	const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-core-watch-"));
	t.after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));
	const agentDir = path.join(fixtureDir, "agent");
	const homeDir = path.join(fixtureDir, "home");
	fs.mkdirSync(path.join(agentDir, "cache", "sub-core"), { recursive: true });
	fs.mkdirSync(homeDir, { recursive: true });

	const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], {
		cwd: packageRoot,
		env: {
			...process.env,
			NODE_OPTIONS: "",
			PI_CODING_AGENT_DIR: agentDir,
			HOME: homeDir,
			USERPROFILE: homeDir,
			XDG_CONFIG_HOME: path.join(homeDir, ".config"),
			XDG_CACHE_HOME: path.join(homeDir, ".cache"),
		},
		encoding: "utf8",
		timeout: 15_000,
	});

	assert.equal(result.status, 0, `probe failed (status=${result.status}):\n${result.stderr}\n${result.stdout}`);
	return JSON.parse(result.stdout.trim()) as Record<string, unknown>;
}

test("Given active fs.watch, When sub-core starts and settings file is atomically replaced, Then zero idle setInterval pollers run and settings reload", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";

const intervalDelays = [];
const origSetInterval = globalThis.setInterval;
globalThis.setInterval = (fn, delay, ...args) => {
	intervalDelays.push(Number(delay ?? 0));
	return origSetInterval(fn, delay, ...args);
};

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 0;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");

const bus = new EventEmitter();
const lifecycle = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: (event, fn) => {
		const list = lifecycle.get(event) ?? [];
		list.push(fn);
		lifecycle.set(event, list);
	},
	registerCommand: () => {},
	registerTool: () => {},
};
const deps = {
	fetch: async () => Response.json({}),
	readFile: () => undefined,
	fileExists: () => false,
	execFileSync: () => "",
	execFileSyncWithStderr: () => ({ stdout: "", stderr: "" }),
	homedir: () => process.env.HOME,
	env: {},
};

createExtension(pi, deps);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, { model: undefined, hasUI: false });
}
await new Promise((r) => setTimeout(r, 30));

const updates = [];
bus.on("sub-core:settings:updated", ({ settings }) => updates.push(settings));

const next = {
	...initial,
	providers: {
		...initial.providers,
		xai: { ...initial.providers.xai, enabled: "off" },
	},
};
const tmpPath = SETTINGS_PATH + ".atomic.tmp";
fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), "utf8");
fs.renameSync(tmpPath, SETTINGS_PATH);
const deadline = Date.now() + 2000;
while (updates.length === 0 && Date.now() < deadline) {
	await new Promise((r) => setTimeout(r, 25));
}

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({
	intervalDelays,
	updateCount: updates.length,
	xaiEnabled: updates.at(-1)?.providers?.xai?.enabled ?? null,
}));
`,
	);

	assert.deepEqual(report.intervalDelays, [], `expected zero setInterval pollers, got ${JSON.stringify(report.intervalDelays)}`);
	assert.ok(Number(report.updateCount) >= 1, "settings update must fire after atomic rename replacement");
	assert.equal(report.xaiEnabled, "off");
});

test("Given non-zero refresh intervals, When sub-core starts, Then no 2s/5s/10s idle setInterval pollers are scheduled", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";

const intervalDelays = [];
const origSetInterval = globalThis.setInterval;
globalThis.setInterval = (fn, delay, ...args) => {
	intervalDelays.push(Number(delay ?? 0));
	return origSetInterval(fn, delay, ...args);
};

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 60;
initial.statusRefresh.refreshInterval = 60;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");

const bus = new EventEmitter();
const lifecycle = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: (event, fn) => {
		const list = lifecycle.get(event) ?? [];
		list.push(fn);
		lifecycle.set(event, list);
	},
	registerCommand: () => {},
	registerTool: () => {},
};
const deps = {
	fetch: async () => Response.json({}),
	readFile: () => undefined,
	fileExists: () => false,
	execFileSync: () => "",
	execFileSyncWithStderr: () => ({ stdout: "", stderr: "" }),
	homedir: () => process.env.HOME,
	env: {},
};

createExtension(pi, deps);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, { model: undefined, hasUI: false });
}
await new Promise((r) => setTimeout(r, 30));

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ intervalDelays }));
`,
	);

	assert.deepEqual(
		report.intervalDelays,
		[],
		`expected zero setInterval pollers with 60s refresh intervals, got ${JSON.stringify(report.intervalDelays)}`,
	);
});

test("Given fs.watch fails for settings, When sub-core starts and shuts down, Then fallback polling activates and cleans up on shutdown", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { EventEmitter } from "node:events";

const intervalDelays = [];
let cleared = 0;
const origSetInterval = globalThis.setInterval;
const origClearInterval = globalThis.clearInterval;
globalThis.setInterval = (fn, delay, ...args) => {
	intervalDelays.push(Number(delay ?? 0));
	return origSetInterval(fn, delay, ...args);
};
globalThis.clearInterval = (id) => {
	if (id !== undefined) cleared += 1;
	return origClearInterval(id);
};
fs.watch = () => {
	throw new Error("ENOSPC: synthetic settings watch failure");
};
syncBuiltinESMExports();

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 0;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");

const bus = new EventEmitter();
const lifecycle = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: (event, fn) => {
		const list = lifecycle.get(event) ?? [];
		list.push(fn);
		lifecycle.set(event, list);
	},
	registerCommand: () => {},
	registerTool: () => {},
};
const deps = {
	fetch: async () => Response.json({}),
	readFile: () => undefined,
	fileExists: () => false,
	execFileSync: () => "",
	execFileSyncWithStderr: () => ({ stdout: "", stderr: "" }),
	homedir: () => process.env.HOME,
	env: {},
};

createExtension(pi, deps);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, { model: undefined, hasUI: false });
}
await new Promise((r) => setTimeout(r, 30));

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ intervalDelays, cleared }));
`,
	);

	const delays = report.intervalDelays as number[];
	assert.ok(delays.length >= 1, "fallback poller must activate when fs.watch throws");
	assert.ok(Number(report.cleared) >= delays.length, "session_shutdown must clear all fallback pollers");
});

test("Given periodic refresh timers, When starting cold, re-arming mid-session, and firing, Then cold delay stays <=10s, elapsed time is preserved, and timers self-reschedule", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { EventEmitter } from "node:events";

const timeoutDelays = [];
const intervalDelays = [];
const origSetTimeout = globalThis.setTimeout;
const origSetInterval = globalThis.setInterval;
globalThis.setTimeout = (fn, delay, ...args) => {
	timeoutDelays.push(Number(delay ?? 0));
	return origSetTimeout(fn, delay, ...args);
};
globalThis.setInterval = (fn, delay, ...args) => {
	intervalDelays.push(Number(delay ?? 0));
	return origSetInterval(fn, delay, ...args);
};

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 60;
initial.behavior.minRefreshInterval = 0;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");

let keyFetches = 0;
const bus = new EventEmitter();
const lifecycle = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: (event, fn) => {
		const list = lifecycle.get(event) ?? [];
		list.push(fn);
		lifecycle.set(event, list);
	},
	registerCommand: () => {},
	registerTool: () => {},
};
const deps = {
	fetch: async (url) => {
		const target = String(url);
		if (target === "https://openrouter.ai/api/v1/key") {
			keyFetches += 1;
			return Response.json({ data: { limit: 10, limit_remaining: 7, usage: 3 } });
		}
		if (target === "https://openrouter.ai/api/v1/credits") {
			return Response.json({ data: { total_credits: 20, total_usage: 5 } });
		}
		return Response.json({});
	},
	readFile: () => undefined,
	fileExists: () => false,
	execFileSync: () => "",
	execFileSyncWithStderr: () => ({ stdout: "", stderr: "" }),
	homedir: () => process.env.HOME,
	env: { OPENROUTER_API_KEY: "test-openrouter-key" },
};

createExtension(pi, deps);
const ctx = { model: { provider: "openrouter", id: "openai/gpt-4o" }, hasUI: false };
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}
const coldRefreshDelays = timeoutDelays.filter((d) => d >= 1000);

// Complete one real refresh so lastUsageRefreshAt > 0.
for (const fn of lifecycle.get("turn_end") ?? []) {
	await fn({}, ctx);
}
await new Promise((r) => origSetTimeout(r, 80));

// Re-arm via settings patch; initial delay must subtract elapsed time instead of resetting to 60_000.
const beforeRearmIndex = timeoutDelays.length;
bus.emit("sub-core:settings:patch", { patch: { behavior: { refreshInterval: 60 } } });
const rearmDelays = timeoutDelays.slice(beforeRearmIndex).filter((d) => d >= 1000);

// Lower refresh interval to 60ms so the periodic setTimeout fires and self-reschedules multiple times.
const beforeShortIndex = timeoutDelays.length;
bus.emit("sub-core:settings:patch", { patch: { behavior: { refreshInterval: 0.06, minRefreshInterval: 0 } } });
await new Promise((r) => origSetTimeout(r, 15));
const fetchesAfterShortPatch = keyFetches;

const deadline = Date.now() + 2000;
while (keyFetches < fetchesAfterShortPatch + 2 && Date.now() < deadline) {
	await new Promise((r) => origSetTimeout(r, 20));
}
const shortDelays = timeoutDelays.slice(beforeShortIndex);

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({
	intervalDelays,
	coldRefreshDelays,
	rearmDelays,
	fetchesAfterShortPatch,
	finalKeyFetches: keyFetches,
	hasExactShortReschedule: shortDelays.includes(60),
}));
`,
	);

	assert.deepEqual(report.intervalDelays, [], `expected zero setInterval pollers, got ${JSON.stringify(report.intervalDelays)}`);
	assert.deepEqual(report.coldRefreshDelays, [10_000], "cold-start refresh timer must preserve <=10s initial fetch latency");
	const rearmDelays = report.rearmDelays as number[];
	assert.equal(rearmDelays.length, 1, `expected one re-armed usage timer, got ${JSON.stringify(rearmDelays)}`);
	assert.ok(
		rearmDelays[0] > 50_000 && rearmDelays[0] <= 59_960,
		`re-armed delay must preserve elapsed time (<60000ms), got ${rearmDelays[0]}`,
	);
	assert.ok(
		Number(report.finalKeyFetches) >= Number(report.fetchesAfterShortPatch) + 2,
		`periodic setTimeout must fire and self-reschedule (afterPatch=${report.fetchesAfterShortPatch}, final=${report.finalKeyFetches})`,
	);
	assert.equal(report.hasExactShortReschedule, true, "post-refresh timer must reschedule at exact intervalMs (60ms)");
});

const SUB_CORE_PI_HARNESS = `
const bus = new EventEmitter();
const lifecycle = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: (event, fn) => {
		const list = lifecycle.get(event) ?? [];
		list.push(fn);
		lifecycle.set(event, list);
	},
	registerCommand: () => {},
	registerTool: () => {},
};
const deps = {
	fetch: async () => Response.json({}),
	readFile: () => undefined,
	fileExists: () => false,
	execFileSync: () => "",
	execFileSyncWithStderr: () => ({ stdout: "", stderr: "" }),
	homedir: () => process.env.HOME,
	env: {},
};
`;

test("Given an attached settings watcher, When the settings directory is replaced, Then sub-core detaches the stale watcher and starts fallback polling", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { EventEmitter } from "node:events";

const intervalDelays = [];
const origSetInterval = globalThis.setInterval;
globalThis.setInterval = (fn, delay, ...args) => {
	intervalDelays.push(Number(delay ?? 0));
	return origSetInterval(fn, delay, ...args);
};

// Fake directory watchers that never emit on their own, so the test drives events explicitly.
const watchers = [];
fs.watch = (target, listener) => {
	const watcher = new EventEmitter();
	watcher.target = String(target);
	watcher.listener = listener;
	watcher.closed = 0;
	watcher.close = () => { watcher.closed += 1; };
	watcher.unref = () => watcher;
	watchers.push(watcher);
	return watcher;
};
syncBuiltinESMExports();

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 0;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");
${SUB_CORE_PI_HARNESS}
createExtension(pi, deps);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, { model: undefined, hasUI: false });
}
await new Promise((r) => setTimeout(r, 30));

const settingsDir = path.dirname(SETTINGS_PATH);
const watcher = watchers.find((w) => w.target === settingsDir);
// An ordinary atomic replacement of the settings file keeps the watcher attached.
watcher.listener("rename", path.basename(SETTINGS_PATH));
const afterFileRename = { closed: watcher.closed, intervalDelays: [...intervalDelays] };

fs.renameSync(settingsDir, settingsDir + "-replaced");
fs.mkdirSync(settingsDir);
watcher.listener("rename", path.basename(settingsDir));
const afterDirReplace = { closed: watcher.closed, intervalDelays: [...intervalDelays] };

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ afterFileRename, afterDirReplace }));
`,
	);

	assert.deepEqual(report.afterFileRename, { closed: 0, intervalDelays: [] }, "a settings-file rename must not detach the watcher");
	assert.deepEqual(report.afterDirReplace, { closed: 1, intervalDelays: [30_000] }, "directory replacement must close the watcher and start fallback polling");
});

test("Given settings load before any session context, When the cold-start refresh timer fires without context, Then it re-arms within the 10s cold-start deadline", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { EventEmitter } from "node:events";

const timeouts = [];
const origSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, delay, ...args) => {
	timeouts.push({ fn, delay: Number(delay ?? 0) });
	return origSetTimeout(fn, delay, ...args);
};

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 60;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");
${SUB_CORE_PI_HARNESS}
createExtension(pi, deps);
// A sub-core:request loads settings and arms refresh timers before session_start provides a context.
await new Promise((resolve) => bus.emit("sub-core:request", { type: "state", reply: resolve }));
const coldTimers = timeouts.filter((entry) => entry.delay >= 1000);
const beforeFire = timeouts.length;
coldTimers[0]?.fn();
const rearmDelays = timeouts.slice(beforeFire).map((entry) => entry.delay);

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ coldDelays: coldTimers.map((entry) => entry.delay), rearmDelays }));
`,
	);

	assert.deepEqual(report.coldDelays, [10_000], "settings load must arm one usage timer at the cold-start delay");
	assert.deepEqual(report.rearmDelays, [10_000], "a context-less cold-start tick must re-arm at <=10s, not the full interval");
});

test("Given invalid refresh intervals from settings, When timers are armed, Then NaN disables the timer and oversized intervals cap each timeout but keep the full interval", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { EventEmitter } from "node:events";

const timeouts = [];
const origSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, delay, ...args) => {
	timeouts.push({ fn, delay: Number(delay) });
	return origSetTimeout(fn, delay, ...args);
};

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 60;
initial.statusRefresh.refreshInterval = 0;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");
${SUB_CORE_PI_HARNESS}
createExtension(pi, deps);
const ctx = { model: undefined, hasUI: false };
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}

// A non-numeric value from disk becomes NaN; it must not arm a timer.
const beforeNaN = timeouts.length;
bus.emit("sub-core:settings:patch", { patch: { behavior: { refreshInterval: "60s" } } });
const nanDelays = timeouts.slice(beforeNaN).map((entry) => entry.delay).filter((d) => !Number.isFinite(d) || d >= 1000);

// The NaN patch also ran a refresh, so the next schedule starts from the full interval.
// An interval beyond the setTimeout limit must be capped, not overflow to a 1 ms delay.
const beforeHuge = timeouts.length;
bus.emit("sub-core:settings:patch", { patch: { behavior: { refreshInterval: 3_000_000 } } });
await new Promise((r) => origSetTimeout(r, 50));
const hugeTimers = timeouts.slice(beforeHuge).filter((entry) => !Number.isFinite(entry.delay) || entry.delay >= 1000);
const hugeDelays = hugeTimers.map((entry) => entry.delay);

// Fire the capped timer as if it elapsed. The requested 3,000,000,000 ms interval has not passed,
// so the scheduler must wait for the remainder instead of refreshing.
const realDateNow = Date.now;
const firedAt = realDateNow() + 2_147_483_647;
Date.now = () => firedAt;
const beforeFire = timeouts.length;
hugeTimers[0]?.fn();
await new Promise((r) => origSetTimeout(r, 50));
const remainingDelays = timeouts.slice(beforeFire).map((entry) => entry.delay).filter((d) => !Number.isFinite(d) || d >= 1000);
Date.now = realDateNow;

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ nanDelays, hugeDelays, remainingDelays }));
`,
	);

	assert.deepEqual(report.nanDelays, [], "a NaN refresh interval must not arm a refresh timer");
	const hugeDelays = report.hugeDelays as number[];
	assert.equal(hugeDelays.length, 1, `expected one usage timer, got ${JSON.stringify(hugeDelays)}`);
	// The interval is capped at the setTimeout limit; elapsed time since the last refresh may shave a few ms.
	assert.ok(
		hugeDelays[0] > 2_147_000_000 && hugeDelays[0] <= 2_147_483_647,
		`an oversized interval must arm at the setTimeout limit, got ${hugeDelays[0]}`,
	);
	const remainingDelays = report.remainingDelays as number[];
	assert.equal(remainingDelays.length, 1, `expected one re-armed timer, got ${JSON.stringify(remainingDelays)}`);
	// A refresh would re-arm at the full capped delay instead. Remaining wait: 3,000,000,000 - 2,147,483,647 = 852,516,353 ms, minus the few ms the probe itself took.
	assert.ok(
		remainingDelays[0] > 852_000_000 && remainingDelays[0] <= 852_516_353,
		`the scheduler must wait for the rest of the requested interval, got ${remainingDelays[0]}`,
	);
});

test("Given a settings edit after load but before the deferred watcher attaches, When the watcher attaches, Then sub-core applies the edit", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { EventEmitter } from "node:events";

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
initial.behavior.refreshInterval = 60;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");
${SUB_CORE_PI_HARNESS}
createExtension(pi, deps);
// Loads settings synchronously; the watcher attaches on a later macrotask.
await new Promise((resolve) => bus.emit("sub-core:request", { type: "state", reply: resolve }));
const edited = getDefaultSettings();
edited.behavior.refreshInterval = 120;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(edited, null, 2), "utf8");

await new Promise((r) => setTimeout(r, 300));
const reply = await new Promise((resolve) => bus.emit("sub-core:request", { includeSettings: true, reply: resolve }));

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ refreshInterval: reply.settings?.behavior?.refreshInterval }));
`,
	);

	assert.equal(report.refreshInterval, 120, "an edit made before the watcher attached must be applied once it attaches");
});

test("Given no settings file at load, When one is created before the deferred watcher attaches, Then sub-core applies it", (t) => {
	const report = runSubCoreProbe(
		t,
		`
import fs from "node:fs";
import { EventEmitter } from "node:events";

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

fs.rmSync(SETTINGS_PATH, { force: true });
${SUB_CORE_PI_HARNESS}
createExtension(pi, deps);
// Loads default settings synchronously because the file is missing; the watcher attaches later.
await new Promise((resolve) => bus.emit("sub-core:request", { type: "state", reply: resolve }));
const created = getDefaultSettings();
created.behavior.refreshInterval = 120;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(created, null, 2), "utf8");

await new Promise((r) => setTimeout(r, 300));
const reply = await new Promise((resolve) => bus.emit("sub-core:request", { includeSettings: true, reply: resolve }));

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}
console.log(JSON.stringify({ refreshInterval: reply.settings?.behavior?.refreshInterval }));
`,
	);

	assert.equal(report.refreshInterval, 120, "a settings file created before the watcher attached must be applied once it attaches");
});

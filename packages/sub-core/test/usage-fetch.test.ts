/**
 * Tests for src/usage/fetch.ts (fetchUsageEntries scheduling/filtering,
 * fetchUsageForProvider min-refresh short-circuit, getCachedUsageEntries TTL).
 *
 * This suite must be imported FIRST in all.test.ts: it points
 * PI_CODING_AGENT_DIR at a fresh temp directory before any src module computes
 * CACHE_PATH/LOCK_PATH, so no case reads or writes the user's real ~/.pi
 * agent directory. Every path the storage adapter receives is asserted to be
 * under that temp directory (except read-only legacy probes inside the repo).
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { StorageAdapter } from "../src/storage.js";
import type { ProviderName, UsageSnapshot } from "../src/types.js";

const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-usage-fetch-"));
process.env.PI_CODING_AGENT_DIR = agentDir;

// Dynamic imports so the env override above lands before src modules load.
const { fetchUsageEntries, fetchUsageForProvider, getCachedUsageEntries } = await import("../src/usage/fetch.js");
const { CACHE_PATH } = await import("../src/cache.js");
const { getLegacyCachePath, getLegacyCacheLockPath } = await import("../src/paths.js");
const { getDefaultSettings } = await import("../src/settings-types.js");
const { getStorage, setStorage } = await import("../src/storage.js");
const { createDeps, createJsonResponse, getAuthPath } = await import("./helpers.js");

after(() => {
	fs.rmSync(agentDir, { recursive: true, force: true });
});

// migrateLegacyCache probes these repo-local paths read-only; they are the
// only non-temp paths the storage adapter may ever see.
const LEGACY_PROBE_PATHS = new Set([getLegacyCachePath(), getLegacyCacheLockPath()]);

function createMemoryStorage(): { storage: StorageAdapter; files: Map<string, string>; paths: string[] } {
	const files = new Map<string, string>();
	const paths: string[] = [];
	const storage: StorageAdapter = {
		readFile: (filePath) => {
			paths.push(filePath);
			return files.get(filePath);
		},
		writeFile: (filePath, contents) => {
			paths.push(filePath);
			files.set(filePath, contents);
		},
		// The cross-process cache lock must not serialize the in-process
		// workers here: letting every acquire succeed keeps these cases
		// focused on the fetch scheduler instead of lock contention.
		writeFileExclusive: (filePath, contents) => {
			paths.push(filePath);
			files.set(filePath, contents);
			return true;
		},
		exists: (filePath) => {
			paths.push(filePath);
			return files.has(filePath);
		},
		removeFile: (filePath) => {
			paths.push(filePath);
			files.delete(filePath);
		},
		ensureDir: (dirPath) => {
			paths.push(dirPath);
		},
	};
	return { storage, files, paths };
}

function assertOnlyTempPaths(paths: string[]): void {
	for (const filePath of paths) {
		assert.ok(
			filePath.startsWith(agentDir + path.sep) || LEGACY_PROBE_PATHS.has(filePath),
			`storage adapter touched a non-temp path: ${filePath}`,
		);
	}
}

async function withMemoryStorage(fn: (files: Map<string, string>) => Promise<void>): Promise<void> {
	const { storage, files, paths } = createMemoryStorage();
	const originalStorage = getStorage();
	setStorage(storage);
	try {
		await fn(files);
	} finally {
		setStorage(originalStorage);
		assertOnlyTempPaths(paths);
	}
}

async function flushMicrotasks(): Promise<void> {
	for (let i = 0; i < 5; i++) {
		await new Promise((resolve) => setImmediate(resolve));
	}
}

const CONCURRENCY_PROVIDERS: ProviderName[] = ["zai", "kimi-coding", "ollama-cloud", "xai", "opencode", "openrouter"];
const CONCURRENCY_ENV = {
	ZAI_API_KEY: "zai-token",
	KIMI_API_KEY: "kimi-token",
	OLLAMA_API_KEY: "ollama-token",
	XAI_OAUTH_TOKEN: "xai-token",
	OPENCODE_API_KEY: "opencode-token",
	OPENROUTER_API_KEY: "openrouter-token",
};

test("fetchUsageEntries bounds in-flight provider fetches to 3 and keeps provider order", async () => {
	await withMemoryStorage(async () => {
		const settings = getDefaultSettings();
		for (const provider of CONCURRENCY_PROVIDERS) {
			settings.providers[provider].enabled = "on";
		}

		let calls = 0;
		let inFlight = 0;
		let peak = 0;
		const gates: Array<() => void> = [];
		const waitForGateCount = async (expected: number): Promise<void> => {
			const deadline = Date.now() + 5000;
			while (gates.length < expected && Date.now() < deadline) {
				await new Promise((resolve) => setTimeout(resolve, 5));
			}
		};
		const { deps } = createDeps({
			env: CONCURRENCY_ENV,
			fetch: async () => {
				calls += 1;
				inFlight += 1;
				peak = Math.max(peak, inFlight);
				await new Promise<void>((resolve) => gates.push(resolve));
				inFlight -= 1;
				// A real (non-expected-missing) error keeps the entry without
				// writing the cache, so this case stays fully in-memory.
				return createJsonResponse({}, { ok: false, status: 500 });
			},
		});

		const pending = fetchUsageEntries(deps, settings, CONCURRENCY_PROVIDERS);
		await waitForGateCount(3);
		await flushMicrotasks();
		// Promise.all instead of mapWithConcurrency would start all 6 here.
		assert.equal(gates.length, 3);
		assert.equal(inFlight, 3);

		let released = 0;
		while (released < CONCURRENCY_PROVIDERS.length) {
			const release = gates.shift();
			assert.ok(release, "expected another gated fetch to be in flight");
			release();
			released += 1;
			const remaining = CONCURRENCY_PROVIDERS.length - released;
			await waitForGateCount(Math.min(3, remaining));
			await flushMicrotasks();
			assert.ok(inFlight <= 3, `in-flight fetches exceeded the limit: ${inFlight}`);
		}

		const entries = await pending;
		assert.equal(calls, CONCURRENCY_PROVIDERS.length);
		assert.equal(peak, 3);
		assert.deepEqual(entries.map((entry) => entry.provider), CONCURRENCY_PROVIDERS);
		for (const entry of entries) {
			assert.equal(entry.usage.error?.code, "HTTP_ERROR");
		}
	});
});

test("fetchUsageEntries drops expected-missing-data errors and keeps real errors", async () => {
	await withMemoryStorage(async () => {
		const settings = getDefaultSettings();
		settings.providers.zai.enabled = "on";
		settings.providers["kimi-coding"].enabled = "on";

		let calls = 0;
		const { deps, files } = createDeps({
			fetch: async () => {
				calls += 1;
				return createJsonResponse({}, { ok: false, status: 500 });
			},
		});
		// zai has no credentials anywhere -> NO_CREDENTIALS (expected missing).
		files.set(getAuthPath(deps.homedir()), JSON.stringify({ "kimi-coding": { access: "token" } }));

		const entries = await fetchUsageEntries(deps, settings, ["zai", "kimi-coding"]);

		assert.deepEqual(entries.map((entry) => entry.provider), ["kimi-coding"]);
		assert.equal(entries[0].usage.error?.code, "HTTP_ERROR");
		assert.equal(calls, 1);
	});
});

test("fetchUsageEntries returns [] for an empty provider list without fetching", async () => {
	await withMemoryStorage(async () => {
		let calls = 0;
		const { deps } = createDeps({
			fetch: async () => {
				calls += 1;
				return createJsonResponse({});
			},
		});

		const entries = await fetchUsageEntries(deps, getDefaultSettings(), []);

		assert.deepEqual(entries, []);
		assert.equal(calls, 0);
	});
});

test("fetchUsageForProvider with force returns cached usage inside minRefreshInterval", async () => {
	await withMemoryStorage(async (files) => {
		const settings = getDefaultSettings();
		settings.providers.zai.enabled = "on";
		settings.behavior.minRefreshInterval = 60;

		const cachedUsage: UsageSnapshot = {
			provider: "zai",
			displayName: "z.ai Plan",
			windows: [{ label: "Month", usedPercent: 10 }],
		};
		files.set(CACHE_PATH, JSON.stringify({
			zai: { fetchedAt: Date.now(), usage: cachedUsage, status: { indicator: "none" } },
		}));

		let calls = 0;
		const { deps } = createDeps({
			env: { ZAI_API_KEY: "zai-token" },
			fetch: async () => {
				calls += 1;
				return createJsonResponse({}, { ok: false, status: 500 });
			},
		});

		const result = await fetchUsageForProvider(deps, settings, "zai", { force: true });

		assert.equal(calls, 0);
		assert.deepEqual(result.usage?.windows, cachedUsage.windows);
		assert.equal(result.usage?.status?.indicator, "none");
	});
});

test("fetchUsageForProvider with force fetches when minRefreshInterval is 0", async () => {
	await withMemoryStorage(async (files) => {
		const settings = getDefaultSettings();
		settings.providers.zai.enabled = "on";
		settings.behavior.minRefreshInterval = 0;

		const cachedUsage: UsageSnapshot = {
			provider: "zai",
			displayName: "z.ai Plan",
			windows: [{ label: "Month", usedPercent: 10 }],
		};
		files.set(CACHE_PATH, JSON.stringify({
			zai: { fetchedAt: Date.now(), usage: cachedUsage, status: { indicator: "none" } },
		}));

		let calls = 0;
		const { deps } = createDeps({
			env: { ZAI_API_KEY: "zai-token" },
			fetch: async () => {
				calls += 1;
				return createJsonResponse({}, { ok: false, status: 500 });
			},
		});

		const result = await fetchUsageForProvider(deps, settings, "zai", { force: true });

		assert.equal(calls, 1);
		assert.equal(result.usage?.error?.code, "HTTP_ERROR");
	});
});

test("getCachedUsageEntries skips entries older than refreshInterval and keeps fresh ones", async () => {
	await withMemoryStorage(async (files) => {
		const settings = getDefaultSettings();
		settings.behavior.refreshInterval = 60;

		const now = Date.now();
		const freshUsage: UsageSnapshot = {
			provider: "zai",
			displayName: "z.ai Plan",
			windows: [{ label: "Month", usedPercent: 5 }],
		};
		const staleUsage: UsageSnapshot = {
			provider: "kimi-coding",
			displayName: "Kimi for Coding",
			windows: [],
		};
		files.set(CACHE_PATH, JSON.stringify({
			zai: { fetchedAt: now - 1000, usage: freshUsage, status: { indicator: "none" } },
			"kimi-coding": { fetchedAt: now - 61_000, usage: staleUsage },
		}));

		const entries = await getCachedUsageEntries(["zai", "kimi-coding"], settings);

		assert.deepEqual(entries.map((entry) => entry.provider), ["zai"]);
		assert.deepEqual(entries[0].usage.windows, freshUsage.windows);
	});
});

/**
 * Child-process entry point for the cache tests.
 *
 * The cache module can read, write or delete six files: the current cache and lock
 * inside the Pi agent directory, the legacy agent cache and lock in the same
 * directory, and the package-local legacy cache and lock next to the running module.
 * The package-local paths are derived from this module's own location, so a test that
 * imports `src/cache.ts` from the checkout will migrate the checkout's package files.
 *
 * `cache-isolation.ts` therefore copies this package into a temporary root, points
 * `PI_CODING_AGENT_DIR` at another directory in that root and runs one scenario there.
 * Every path is asserted to be inside the temporary root before any scenario writes.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	CACHE_PATH,
	fetchWithCache,
	onCacheSnapshot,
	onCacheUpdate,
	readCache,
	updateCacheStatus,
	watchCacheUpdates,
} from '../src/cache.js';
import {
	getCacheLockPath,
	getLegacyAgentCacheLockPath,
	getLegacyAgentCachePath,
	getLegacyCacheLockPath,
	getLegacyCachePath,
} from '../src/paths.js';

const scenario = process.env.PI_SUB_CACHE_SCENARIO;
const isolationRoot = process.env.PI_SUB_CACHE_ROOT;
const agentDir = process.env.PI_CODING_AGENT_DIR;

if (!scenario || !isolationRoot || !agentDir) {
	console.error(
		'cache scenario requires PI_SUB_CACHE_SCENARIO, PI_SUB_CACHE_ROOT and PI_CODING_AGENT_DIR',
	);
	process.exit(2);
}

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_PATH = getCacheLockPath();
const LEGACY_AGENT_CACHE_PATH = getLegacyAgentCachePath();
const LEGACY_AGENT_LOCK_PATH = getLegacyAgentCacheLockPath();
const LEGACY_PACKAGE_CACHE_PATH = getLegacyCachePath();
const LEGACY_PACKAGE_LOCK_PATH = getLegacyCacheLockPath();

const ISOLATED_PATHS = {
	cachePath: CACHE_PATH,
	cacheLockPath: LOCK_PATH,
	legacyAgentCachePath: LEGACY_AGENT_CACHE_PATH,
	legacyAgentCacheLockPath: LEGACY_AGENT_LOCK_PATH,
	legacyPackageCachePath: LEGACY_PACKAGE_CACHE_PATH,
	legacyPackageCacheLockPath: LEGACY_PACKAGE_LOCK_PATH,
} as const;

const checks: Array<string> = [];

function assertInside(candidate: string, parent: string, label: string): void {
	const relative = path.relative(path.resolve(parent), path.resolve(candidate));
	assert.notEqual(relative, '', `${label} must be below ${parent}`);
	assert.notEqual(relative, '..', `${label} escapes ${parent}`);
	assert.ok(!relative.startsWith(`..${path.sep}`), `${label} escapes ${parent}`);
	assert.ok(!path.isAbsolute(relative), `${label} is not relative to ${parent}`);
}

function check(label: string, condition: boolean): void {
	assert.ok(condition, label);
	checks.push(label);
}

function readJson(filePath: string): unknown {
	return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function writeJsonFixture(filePath: string, value: unknown): void {
	fs.mkdirSync(path.dirname(filePath), { recursive: true });
	fs.writeFileSync(filePath, JSON.stringify(value), 'utf-8');
}

function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

const legacyAgentValue = {
	anthropic: {
		fetchedAt: 456,
		usage: {
			provider: 'anthropic',
			displayName: 'Claude Plan',
			windows: [],
		},
	},
};

const legacyPackageValue = {
	anthropic: {
		fetchedAt: 789,
		usage: {
			provider: 'anthropic',
			displayName: 'Claude Plan',
			windows: [],
		},
	},
};

const SCENARIOS: Record<string, () => Promise<void> | void> = {
	paths() {
		// Every path the cache module can touch is inside the temporary root.
		for (const [label, candidate] of Object.entries(ISOLATED_PATHS)) {
			assertInside(candidate, isolationRoot, label);
		}

		// The agent directory paths are under the disposable Pi agent directory.
		for (const label of [
			'cachePath',
			'cacheLockPath',
			'legacyAgentCachePath',
			'legacyAgentCacheLockPath',
		]) {
			assertInside(ISOLATED_PATHS[label as keyof typeof ISOLATED_PATHS], agentDir, label);
		}

		// The package-local legacy paths belong to the disposable package copy.
		assert.equal(path.resolve(PACKAGE_DIR), path.resolve(isolationRoot, 'package'));
		for (const label of ['legacyPackageCachePath', 'legacyPackageCacheLockPath']) {
			assertInside(ISOLATED_PATHS[label as keyof typeof ISOLATED_PATHS], PACKAGE_DIR, label);
		}

		checks.push('all six cache paths are inside the temporary root');
		checks.push('the package-local legacy paths belong to the copied package');
	},

	'legacy-agent-migration'() {
		writeJsonFixture(LEGACY_AGENT_CACHE_PATH, legacyAgentValue);
		fs.writeFileSync(LEGACY_AGENT_LOCK_PATH, String(Date.now()), 'utf-8');
		fs.writeFileSync(LEGACY_PACKAGE_LOCK_PATH, String(Date.now()), 'utf-8');
		check('the legacy package cache starts absent', !fs.existsSync(LEGACY_PACKAGE_CACHE_PATH));

		const cache = readCache();
		assert.deepEqual(cache, legacyAgentValue);
		check('legacy agent cache content is migrated into the temporary cache', true);
		check('the migrated cache file holds the legacy payload', readJson(CACHE_PATH) !== null);
		assert.deepEqual(readJson(CACHE_PATH), legacyAgentValue);
		check('the legacy agent cache file is removed', !fs.existsSync(LEGACY_AGENT_CACHE_PATH));
		check('the legacy agent lock is removed', !fs.existsSync(LEGACY_AGENT_LOCK_PATH));
		check('the package-local legacy lock is removed', !fs.existsSync(LEGACY_PACKAGE_LOCK_PATH));
	},

	'package-legacy-migration'() {
		writeJsonFixture(LEGACY_PACKAGE_CACHE_PATH, legacyPackageValue);
		fs.writeFileSync(LEGACY_PACKAGE_LOCK_PATH, String(Date.now()), 'utf-8');
		check(
			'the legacy agent cache starts absent',
			!fs.existsSync(LEGACY_AGENT_CACHE_PATH) && !fs.existsSync(LEGACY_AGENT_LOCK_PATH),
		);

		const cache = readCache();
		assert.deepEqual(cache, legacyPackageValue);
		check('the package-local legacy cache is migrated into the temporary cache', true);
		assert.deepEqual(readJson(CACHE_PATH), legacyPackageValue);
		check(
			'the package-local legacy cache file is removed',
			!fs.existsSync(LEGACY_PACKAGE_CACHE_PATH),
		);
		check('the package-local legacy lock is removed', !fs.existsSync(LEGACY_PACKAGE_LOCK_PATH));
	},

	'truncated-json'() {
		const cacheValue = {
			copilot: {
				fetchedAt: 123,
				usage: {
					provider: 'copilot',
					displayName: 'Copilot Plan',
					windows: [],
				},
			},
		};
		writeJsonFixture(CACHE_PATH, cacheValue);
		fs.writeFileSync(CACHE_PATH, `${JSON.stringify(cacheValue)}garbage`, 'utf-8');
		// Fast writes may share an mtime on Windows; ensure readCache sees this file update.
		const changedAt = new Date(Date.now() + 60_000);
		fs.utimesSync(CACHE_PATH, changedAt, changedAt);

		const cache = readCache();
		assert.equal(cache.copilot?.fetchedAt, 123);
		check('truncated JSON is recovered from the temporary cache', true);

		const repaired = readJson(CACHE_PATH) as typeof cacheValue;
		assert.ok(repaired.copilot);
		check('the repaired cache file stays parseable', true);
	},

	async 'watch-lock-release'() {
		fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
		fs.writeFileSync(CACHE_PATH, '{}', 'utf-8');
		fs.writeFileSync(LOCK_PATH, String(Date.now()), 'utf-8');

		const snapshots: Array<Record<string, unknown>> = [];
		const updates: Array<string> = [];
		const offSnapshot = onCacheSnapshot((cache) => snapshots.push(cache));
		const offUpdate = onCacheUpdate((provider) => updates.push(provider));
		const stop = watchCacheUpdates({ debounceMs: 5, pollIntervalMs: 20, lockRetryMs: 50 });

		const cacheValue = {
			copilot: {
				fetchedAt: Date.now(),
				usage: { provider: 'copilot', displayName: 'Copilot', windows: [] },
			},
		};
		fs.writeFileSync(CACHE_PATH, JSON.stringify(cacheValue), 'utf-8');

		await wait(40);
		assert.equal(snapshots.length, 0);

		fs.unlinkSync(LOCK_PATH);
		await wait(80);

		stop();
		offSnapshot();
		offUpdate();

		assert.ok(snapshots.length > 0);
		assert.ok(updates.includes('copilot'));
		check('watcher ignores the temporary cache while the lock is held', true);
		check('watcher reports the temporary cache update after lock release', true);
	},

	async 'watch-atomic-rename-no-poller'() {
		fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
		fs.writeFileSync(CACHE_PATH, '{}', 'utf-8');

		const intervalDelays: number[] = [];
		const origSetInterval = globalThis.setInterval;
		globalThis.setInterval = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
			intervalDelays.push(Number(delay ?? 0));
			return origSetInterval(fn, delay, ...args);
		}) as typeof globalThis.setInterval;

		const providersSeen: string[] = [];
		const snapshotsSeen: number[] = [];
		const offUpdate = onCacheUpdate((provider) => providersSeen.push(provider));
		const offSnapshot = onCacheSnapshot((cache) => snapshotsSeen.push(Object.keys(cache).length));
		const stop = watchCacheUpdates({ debounceMs: 15 });

		try {
			assert.deepEqual(
				intervalDelays,
				[],
				`watchCacheUpdates must not create a setInterval poller when fs.watch succeeds, got ${JSON.stringify(intervalDelays)}`,
			);

			const writeAtomic = (payload: unknown) => {
				const tempPath = `${CACHE_PATH}.atomic-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`;
				fs.writeFileSync(tempPath, JSON.stringify(payload), 'utf-8');
				fs.renameSync(tempPath, CACHE_PATH);
			};

			writeAtomic({
				anthropic: {
					fetchedAt: Date.now(),
					usage: { provider: 'anthropic', displayName: 'Anthropic', windows: [{ label: '5h', usedPercent: 10 }] },
				},
			});
			await wait(100);
			assert.ok(providersSeen.includes('anthropic'), 'first atomic cache write must emit via fs.watch');

			writeAtomic({
				anthropic: {
					fetchedAt: Date.now(),
					usage: { provider: 'anthropic', displayName: 'Anthropic', windows: [{ label: '5h', usedPercent: 10 }] },
				},
				openrouter: {
					fetchedAt: Date.now(),
					usage: { provider: 'openrouter', displayName: 'OpenRouter', windows: [] },
				},
			});
			await wait(100);
			assert.ok(providersSeen.includes('openrouter'), 'second atomic cache write must emit after inode replacement');
			assert.ok(snapshotsSeen.length >= 2, 'both atomic cache writes must emit snapshots');
			check('zero setInterval pollers created when fs.watch succeeds', true);
			check('consecutive atomic cache renames both trigger updates', true);
		} finally {
			stop();
			offUpdate();
			offSnapshot();
			globalThis.setInterval = origSetInterval;
		}
	},

	async 'watch-fallback-on-error'() {
		fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
		fs.writeFileSync(CACHE_PATH, '{}', 'utf-8');

		const intervalDelays: number[] = [];
		const origSetInterval = globalThis.setInterval;
		const origWatch = fs.watch;
		globalThis.setInterval = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
			intervalDelays.push(Number(delay ?? 0));
			return origSetInterval(fn, delay, ...args);
		}) as typeof globalThis.setInterval;
		fs.watch = (() => {
			throw new Error('ENOSPC: synthetic watch unavailable');
		}) as typeof fs.watch;
		syncBuiltinESMExports();

		const providersSeen: string[] = [];
		const offUpdate = onCacheUpdate((provider) => providersSeen.push(provider));
		const stop = watchCacheUpdates({ debounceMs: 5, pollIntervalMs: 25 });

		try {
			assert.deepEqual(intervalDelays, [25], 'fallback poller must activate only when fs.watch throws');
			fs.writeFileSync(
				CACHE_PATH,
				JSON.stringify({
					xai: {
						fetchedAt: Date.now(),
						usage: { provider: 'xai', displayName: 'xAI', windows: [] },
					},
				}),
				'utf-8',
			);
			await wait(90);
			assert.ok(providersSeen.includes('xai'), 'fallback poller must deliver cache updates');
			check('fallback polling activates when fs.watch throws and delivers updates', true);
		} finally {
			stop();
			offUpdate();
			fs.watch = origWatch;
			syncBuiltinESMExports();
			globalThis.setInterval = origSetInterval;
		}
	},

	async 'watch-initial-reconcile'() {
		fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
		// Written before the watcher attaches, so no watch event will ever report it.
		fs.writeFileSync(
			CACHE_PATH,
			JSON.stringify({
				zai: {
					fetchedAt: Date.now(),
					usage: { provider: 'zai', displayName: 'z.ai', windows: [] },
				},
			}),
			'utf-8',
		);

		const intervalDelays: number[] = [];
		const origSetInterval = globalThis.setInterval;
		globalThis.setInterval = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
			intervalDelays.push(Number(delay ?? 0));
			return origSetInterval(fn, delay, ...args);
		}) as typeof globalThis.setInterval;

		const providersSeen: string[] = [];
		const offUpdate = onCacheUpdate((provider) => providersSeen.push(provider));
		const stop = watchCacheUpdates({ debounceMs: 5 });

		try {
			await wait(80);
			assert.deepEqual(intervalDelays, [], 'the initial reconcile must not start a poller');
			assert.ok(providersSeen.includes('zai'), 'a cache written before attachment must be emitted once');
			check('watcher emits the existing cache once after attaching', true);
		} finally {
			stop();
			offUpdate();
			globalThis.setInterval = origSetInterval;
		}
	},

	async 'watch-dir-replaced'() {
		const cacheDir = path.dirname(CACHE_PATH);
		fs.mkdirSync(cacheDir, { recursive: true });
		fs.writeFileSync(CACHE_PATH, '{}', 'utf-8');

		const intervalDelays: number[] = [];
		const origSetInterval = globalThis.setInterval;
		const origWatch = fs.watch;
		globalThis.setInterval = ((fn: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
			intervalDelays.push(Number(delay ?? 0));
			return origSetInterval(fn, delay, ...args);
		}) as typeof globalThis.setInterval;
		// Fake directory watchers that never emit on their own, so the scenario drives events explicitly.
		const watchers: Array<{ target: string; listener: (eventType: string, filename: string) => void; closed: number }> = [];
		fs.watch = ((target: fs.PathLike, listener: (eventType: string, filename: string) => void) => {
			const entry = { target: String(target), listener, closed: 0 };
			watchers.push(entry);
			return {
				close: () => {
					entry.closed += 1;
				},
				unref() {
					return this;
				},
				on() {
					return this;
				},
			};
		}) as unknown as typeof fs.watch;
		syncBuiltinESMExports();

		const providersSeen: string[] = [];
		const offUpdate = onCacheUpdate((provider) => providersSeen.push(provider));
		const stop = watchCacheUpdates({ debounceMs: 5, pollIntervalMs: 25 });

		try {
			assert.equal(watchers.length, 1);
			const first = watchers[0];
			assert.equal(first.target, cacheDir);

			// An ordinary atomic cache replacement keeps the watcher attached.
			first.listener('rename', path.basename(CACHE_PATH));
			assert.equal(first.closed, 0);
			assert.deepEqual(intervalDelays, []);

			fs.renameSync(cacheDir, `${cacheDir}-replaced`);
			fs.mkdirSync(cacheDir, { recursive: true });
			first.listener('rename', path.basename(cacheDir));
			assert.equal(first.closed, 1, 'directory replacement must close the stale watcher');
			assert.deepEqual(intervalDelays, [25], 'directory replacement must start fallback polling');

			fs.writeFileSync(
				CACHE_PATH,
				JSON.stringify({
					kimi: {
						fetchedAt: Date.now(),
						usage: { provider: 'kimi', displayName: 'Kimi', windows: [] },
					},
				}),
				'utf-8',
			);
			await wait(90);
			assert.ok(providersSeen.includes('kimi'), 'fallback polling must deliver writes in the recreated directory');
			assert.equal(watchers.length, 2, 'fallback polling must re-attach a watcher to the recreated directory');
			check('directory replacement detaches the stale watcher and recovers via fallback polling', true);
		} finally {
			stop();
			offUpdate();
			fs.watch = origWatch;
			syncBuiltinESMExports();
			globalThis.setInterval = origSetInterval;
		}
	},

	async 'fetch-cache-lock'() {
		fs.mkdirSync(path.dirname(CACHE_PATH), { recursive: true });
		fs.writeFileSync(
			LOCK_PATH,
			JSON.stringify({ token: 'other', acquiredAt: Date.now() }),
			'utf-8',
		);
		const releaseTimer = setTimeout(() => {
			if (fs.existsSync(LOCK_PATH)) {
				fs.unlinkSync(LOCK_PATH);
			}
		}, 50);

		let fetchCalls = 0;
		const result = await fetchWithCache('copilot', 0, async () => {
			fetchCalls += 1;
			return {
				usage: {
					provider: 'copilot' as const,
					displayName: 'Copilot',
					windows: [],
				},
			};
		});
		clearTimeout(releaseTimer);

		assert.equal(fetchCalls, 0);
		assert.equal(result.usage, undefined);
		check('a held temporary lock skips the duplicate fetch', true);
	},

	async 'status-lock'() {
		const initialCache = {
			copilot: {
				fetchedAt: 123,
				usage: {
					provider: 'copilot',
					displayName: 'Copilot',
					windows: [],
				},
				status: { indicator: 'none' as const },
			},
		};
		writeJsonFixture(CACHE_PATH, initialCache);
		fs.writeFileSync(
			LOCK_PATH,
			JSON.stringify({ token: 'other', acquiredAt: Date.now() }),
			'utf-8',
		);

		await updateCacheStatus('copilot', { indicator: 'major' });

		const after = readJson(CACHE_PATH) as typeof initialCache;
		assert.equal(after.copilot.status?.indicator, 'none');
		check('a held temporary lock skips the status write', true);
	},
};

const runner = SCENARIOS[scenario];
if (!runner) {
	console.error(`unknown cache scenario: ${scenario}`);
	process.exit(2);
}

try {
	await runner();
	process.stdout.write(
		`PI_SUB_CACHE_REPORT ${JSON.stringify({
			scenario,
			ok: true,
			root: isolationRoot,
			packageDir: PACKAGE_DIR,
			agentDir,
			paths: ISOLATED_PATHS,
			checks,
		})}\n`,
	);
} catch (error) {
	console.error(
		`cache scenario ${scenario} failed: ${error instanceof Error ? error.message : String(error)}`,
	);
	process.exit(1);
}

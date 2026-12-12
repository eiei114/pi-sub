import { TEST_AGENT_DIR } from './test-agent-dir.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
	assertIsolatedReport,
	fingerprintSource,
	runCacheScenario,
	type CacheScenario,
	type SourceFingerprint,
} from './cache-isolation.js';

const CALLER_AGENT_SENTINEL = 'caller-agent-sentinel.txt';

function assertSourceUnchanged(before: SourceFingerprint): void {
	const after = fingerprintSource();
	assert.deepEqual(after, before);
}

function assertCallerAgentDirUntouched(): void {
	const sentinelPath = `${TEST_AGENT_DIR}/${CALLER_AGENT_SENTINEL}`;
	if (!fs.existsSync(sentinelPath)) {
		fs.writeFileSync(sentinelPath, 'caller-sentinel\n', 'utf-8');
	}
	assert.equal(fs.readFileSync(sentinelPath, 'utf-8'), 'caller-sentinel\n');

	const leftovers = fs
		.readdirSync(TEST_AGENT_DIR, { recursive: true })
		.map((entry) => String(entry))
		.filter((entry) => entry.includes('cache'));
	assert.deepEqual(leftovers, []);
}

function runIsolated(scenario: CacheScenario): void {
	const before = fingerprintSource();
	const report = runCacheScenario(scenario);
	assertIsolatedReport(report);
	assert.ok(report.checks.length > 0);
	assert.deepEqual(report.checks, [...new Set(report.checks)]);
	assertSourceUnchanged(before);
	assertCallerAgentDirUntouched();
}

test('cache and migration paths resolve inside a disposable package copy', () => {
	runIsolated('paths');
});

test('readCache migrates a legacy agent cache file without touching shared paths', () => {
	runIsolated('legacy-agent-migration');
});

test('readCache migrates a package-local legacy cache file without touching the checkout', () => {
	runIsolated('package-legacy-migration');
});

test('readCache recovers from truncated JSON in the isolated cache', () => {
	runIsolated('truncated-json');
});

test('watchCacheUpdates waits for lock release in the isolated cache', () => {
	runIsolated('watch-lock-release');
});

test('watchCacheUpdates uses directory fs.watch without setInterval and survives atomic renames', () => {
	runIsolated('watch-atomic-rename-no-poller');
});

test('watchCacheUpdates falls back safely to polling when fs.watch fails', () => {
	runIsolated('watch-fallback-on-error');
});

test('watchCacheUpdates emits the existing cache once after the watcher attaches', () => {
	runIsolated('watch-initial-reconcile');
});

test('watchCacheUpdates falls back to polling when the cache directory is replaced', () => {
	runIsolated('watch-dir-replaced');
});

test('fetchWithCache skips duplicate fetch when the isolated lock is unavailable', () => {
	runIsolated('fetch-cache-lock');
});

test('updateCacheStatus skips writes when the isolated lock is unavailable', () => {
	runIsolated('status-lock');
});

/**
 * Parent-side harness that runs cache scenarios in a disposable package copy.
 *
 * `src/cache.ts` keeps the cache, lock and legacy paths as module-load constants and
 * derives the package-local legacy paths from the module's own location, so a test
 * process that imports the checkout would migrate the checkout's own package files.
 * Each scenario therefore runs in a child process against:
 *
 * - a temporary copy of this package (`PACKAGE_DIR` is the copy, not the checkout),
 * - a temporary Pi agent directory,
 * - a `node_modules` junction back to the workspace so dependencies still resolve.
 *
 * The parent asserts the child's reported paths are inside the temporary root, that the
 * sentinels in the copy and in the agent directory survive, and that the checkout and
 * the user's default Pi agent directory are byte-identical before and after the run.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = path.resolve(PACKAGE_DIR, '..', '..');

const DEFAULT_AGENT_DIR = path.join(os.homedir(), '.pi', 'agent');
const SENTINEL_CONTENT = 'cache-test-sentinel\n';
const REPORT_PREFIX = 'PI_SUB_CACHE_REPORT ';

export type CacheScenario =
	| 'paths'
	| 'legacy-agent-migration'
	| 'package-legacy-migration'
	| 'truncated-json'
	| 'watch-lock-release'
	| 'watch-atomic-rename-no-poller'
	| 'watch-fallback-on-error'
	| 'watch-initial-reconcile'
	| 'watch-dir-replaced'
	| 'fetch-cache-lock'
	| 'status-lock';

export interface ScenarioReport {
	scenario: CacheScenario;
	ok: boolean;
	root: string;
	packageDir: string;
	agentDir: string;
	paths: Record<string, string>;
	checks: Array<string>;
}

export type SourceFingerprint = Record<string, string | null>;

function hashFile(filePath: string): string | null {
	if (!fs.existsSync(filePath)) return null;
	return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

/**
 * Fingerprints the files a leaky cache test could touch. `index.ts` and
 * `package.json` are pre-existing sentinels in the package that must never change.
 */
export function fingerprintSource(): SourceFingerprint {
	return {
		'checkout package cache.json': hashFile(path.join(PACKAGE_DIR, 'cache.json')),
		'checkout package cache.lock': hashFile(path.join(PACKAGE_DIR, 'cache.lock')),
		'checkout package index.ts sentinel': hashFile(path.join(PACKAGE_DIR, 'index.ts')),
		'checkout package package.json sentinel': hashFile(path.join(PACKAGE_DIR, 'package.json')),
		'user agent cache': hashFile(path.join(DEFAULT_AGENT_DIR, 'cache', 'sub-core', 'cache.json')),
		'user agent cache lock': hashFile(
			path.join(DEFAULT_AGENT_DIR, 'cache', 'sub-core', 'cache.lock'),
		),
		'user agent legacy cache': hashFile(path.join(DEFAULT_AGENT_DIR, 'pi-sub-core-cache.json')),
		'user agent legacy cache lock': hashFile(
			path.join(DEFAULT_AGENT_DIR, 'pi-sub-core-cache.lock'),
		),
	};
}

export function assertIsolatedReport(report: ScenarioReport): void {
	if (!report.ok) throw new Error(`cache scenario ${report.scenario} reported failure`);

	const root = path.resolve(report.root);
	for (const [label, candidate] of Object.entries(report.paths)) {
		const relative = path.relative(root, path.resolve(candidate));
		if (relative === '' || relative === '..' || relative.startsWith(`..${path.sep}`)) {
			throw new Error(`${label} (${candidate}) is outside the temporary root ${root}`);
		}
		if (path.isAbsolute(relative)) {
			throw new Error(`${label} (${candidate}) is not relative to ${root}`);
		}
	}

	if (path.resolve(report.packageDir) !== path.join(root, 'package')) {
		throw new Error(`the scenario package ${report.packageDir} is not the temporary copy`);
	}
	if (path.relative(root, path.resolve(report.agentDir)).startsWith('..')) {
		throw new Error(`the scenario agent directory ${report.agentDir} is outside ${root}`);
	}
	if (path.resolve(report.agentDir) === path.resolve(process.env.PI_CODING_AGENT_DIR ?? '')) {
		throw new Error('the scenario reused the caller agent directory');
	}
}

export function runCacheScenario(scenario: CacheScenario): ScenarioReport {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), `pi-sub-core-cache-${scenario}-`));
	const packageCopyDir = path.join(root, 'package');
	const agentDir = path.join(root, 'agent');
	const packageSentinel = path.join(packageCopyDir, 'sentinel-keep.txt');
	const agentSentinel = path.join(agentDir, 'sentinel-keep.txt');

	let report: ScenarioReport;
	try {
		fs.mkdirSync(agentDir, { recursive: true });
		fs.cpSync(path.join(PACKAGE_DIR, 'src'), path.join(packageCopyDir, 'src'), {
			recursive: true,
		});
		fs.mkdirSync(path.join(packageCopyDir, 'test'), { recursive: true });
		fs.copyFileSync(
			path.join(PACKAGE_DIR, 'test', 'cache-scenarios.ts'),
			path.join(packageCopyDir, 'test', 'cache-scenarios.ts'),
		);
		fs.writeFileSync(
			path.join(packageCopyDir, 'package.json'),
			`${JSON.stringify({ name: 'pi-sub-core-cache-isolation', private: true, type: 'module' }, null, 2)}\n`,
			'utf-8',
		);
		fs.writeFileSync(packageSentinel, SENTINEL_CONTENT, 'utf-8');
		fs.writeFileSync(agentSentinel, SENTINEL_CONTENT, 'utf-8');
		fs.symlinkSync(
			path.join(REPO_ROOT, 'node_modules'),
			path.join(packageCopyDir, 'node_modules'),
			process.platform === 'win32' ? 'junction' : 'dir',
		);

		const child = spawnSync(
			process.execPath,
			['--import', 'tsx', path.join(packageCopyDir, 'test', 'cache-scenarios.ts')],
			{
				cwd: REPO_ROOT,
				encoding: 'utf-8',
				env: {
					...process.env,
					PI_CODING_AGENT_DIR: agentDir,
					PI_SUB_CACHE_SCENARIO: scenario,
					PI_SUB_CACHE_ROOT: root,
				},
			},
		);

		if (child.status !== 0) {
			throw new Error(
				`cache scenario ${scenario} exited with ${child.status}\n${child.stdout}\n${child.stderr}`,
			);
		}

		const reportLine = (child.stdout ?? '')
			.split(/\r?\n/)
			.reverse()
			.find((line) => line.startsWith(REPORT_PREFIX));
		if (!reportLine) {
			throw new Error(`cache scenario ${scenario} printed no report\n${child.stdout}`);
		}
		report = JSON.parse(reportLine.slice(REPORT_PREFIX.length)) as ScenarioReport;

		if (fs.readFileSync(packageSentinel, 'utf-8') !== SENTINEL_CONTENT) {
			throw new Error(`cache scenario ${scenario} changed the package copy sentinel`);
		}
		if (fs.readFileSync(agentSentinel, 'utf-8') !== SENTINEL_CONTENT) {
			throw new Error(`cache scenario ${scenario} changed the agent directory sentinel`);
		}
	} finally {
		fs.rmSync(root, { recursive: true, force: true });
	}

	if (fs.existsSync(root)) throw new Error(`cache scenario ${scenario} left ${root} behind`);
	return report;
}

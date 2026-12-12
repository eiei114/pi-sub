import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const indexUrl = pathToFileURL(path.join(packageRoot, "index.ts")).href;
const settingsUrl = pathToFileURL(path.join(packageRoot, "src/settings.ts")).href;
const settingsTypesUrl = pathToFileURL(path.join(packageRoot, "src/settings-types.ts")).href;

function runSubBarProbe(t: test.TestContext, script: string): Record<string, unknown> {
	const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-bar-watch-"));
	t.after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));
	const agentDir = path.join(fixtureDir, "agent");
	const homeDir = path.join(fixtureDir, "home");
	fs.mkdirSync(agentDir, { recursive: true });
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

test("Given active fs.watch, When sub-bar starts and settings file is atomically replaced, Then zero 2s setInterval pollers run, settings reload, and watcher closes on shutdown", (t) => {
	const report = runSubBarProbe(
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

let watcherClosed = 0;
const origWatch = fs.watch;
fs.watch = (...args) => {
	const watcher = origWatch(...args);
	const origClose = watcher.close.bind(watcher);
	watcher.close = () => {
		watcherClosed += 1;
		return origClose();
	};
	return watcher;
};
syncBuiltinESMExports();

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH, getSettings } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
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
	registerShortcut: () => {},
	sendMessage: () => {},
};

// Respond to sub-core probe so sub-bar does not attempt dynamic sub-core bootstrap.
bus.on("sub-core:request", (req) => req?.reply?.({ state: {} }));

createExtension(pi);
const ctx = {
	hasUI: true,
	cwd: process.cwd(),
	model: undefined,
	ui: {
		notify: () => {},
		setWidget: () => {},
		setStatus: () => {},
	},
};
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}
await new Promise((r) => setTimeout(r, 30));

const updated = {
	...initial,
	display: {
		...initial.display,
		alignment: "right",
	},
};
const tmpPath = SETTINGS_PATH + ".atomic.tmp";
fs.writeFileSync(tmpPath, JSON.stringify(updated, null, 2), "utf8");
fs.renameSync(tmpPath, SETTINGS_PATH);
const deadline = Date.now() + 2000;
while (getSettings().display.alignment !== "right" && Date.now() < deadline) {
	await new Promise((r) => setTimeout(r, 25));
}

const alignmentAfterReload = getSettings().display.alignment;

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, ctx);
}
console.log(JSON.stringify({
	intervalDelays,
	alignmentAfterReload,
	watcherClosed,
}));
`,
	);

	assert.deepEqual(report.intervalDelays, [], `expected zero setInterval pollers in sub-bar, got ${JSON.stringify(report.intervalDelays)}`);
	assert.equal(report.alignmentAfterReload, "right", "sub-bar must reload settings after atomic file replacement");
	assert.ok(Number(report.watcherClosed) >= 1, "sub-bar session_shutdown must close settingsWatcher");
});

test("Given fs.watch fails in sub-bar, When session starts and shuts down, Then fallback poller activates and clears on shutdown", (t) => {
	const report = runSubBarProbe(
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
	throw new Error("ENOSPC: synthetic sub-bar watch failure");
};
syncBuiltinESMExports();

const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

fs.writeFileSync(SETTINGS_PATH, JSON.stringify(getDefaultSettings(), null, 2), "utf8");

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
	registerShortcut: () => {},
	sendMessage: () => {},
};
bus.on("sub-core:request", (req) => req?.reply?.({ state: {} }));

createExtension(pi);
const ctx = {
	hasUI: true,
	cwd: process.cwd(),
	model: undefined,
	ui: {
		notify: () => {},
		setWidget: () => {},
		setStatus: () => {},
	},
};
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}
await new Promise((r) => setTimeout(r, 30));

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, ctx);
}
console.log(JSON.stringify({ intervalDelays, cleared }));
`,
	);

	const delays = report.intervalDelays as number[];
	assert.ok(delays.length >= 1, "sub-bar fallback poller must activate when fs.watch throws");
	assert.ok(Number(report.cleared) >= delays.length, "sub-bar session_shutdown must clear fallback poller");
});

const SUB_BAR_FAKE_WATCH_PRELUDE = `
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

// Fake directory watchers that never emit on their own, so each test drives events explicitly.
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
`;

const SUB_BAR_PI_HARNESS = `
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
	registerShortcut: () => {},
	sendMessage: () => {},
};
bus.on("sub-core:request", (req) => req?.reply?.({ state: {} }));
const ctx = {
	hasUI: true,
	cwd: process.cwd(),
	model: undefined,
	ui: {
		notify: () => {},
		setWidget: () => {},
		setStatus: () => {},
	},
};
`;

test("Given settings change between the session_start snapshot and deferred watcher attachment, When the watcher attaches, Then sub-bar applies the change without a poller", (t) => {
	const report = runSubBarProbe(
		t,
		`${SUB_BAR_FAKE_WATCH_PRELUDE}
const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH, getSettings } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

const initial = getDefaultSettings();
fs.writeFileSync(SETTINGS_PATH, JSON.stringify(initial, null, 2), "utf8");
${SUB_BAR_PI_HARNESS}
createExtension(pi);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}
// The watcher attaches on a deferred timer; this edit lands before it and emits no watch event.
const watchersBeforeEdit = watchers.length;
fs.writeFileSync(SETTINGS_PATH, JSON.stringify({
	...initial,
	display: { ...initial.display, alignment: "right" },
}, null, 2), "utf8");
await new Promise((r) => setTimeout(r, 50));
const alignmentAfterAttach = getSettings().display.alignment;
const watchersAfterAttach = watchers.length;

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, ctx);
}
console.log(JSON.stringify({ intervalDelays, watchersBeforeEdit, watchersAfterAttach, alignmentAfterAttach }));
`,
	);

	assert.equal(report.watchersBeforeEdit, 0, "the settings watcher must attach after session_start returns");
	assert.equal(report.watchersAfterAttach, 1);
	assert.deepEqual(report.intervalDelays, [], `expected zero setInterval pollers, got ${JSON.stringify(report.intervalDelays)}`);
	assert.equal(report.alignmentAfterAttach, "right", "sub-bar must compare settings once after the watcher attaches");
});

test("Given no settings file at session_start, When one is created before the deferred watcher attaches, Then sub-bar applies it", (t) => {
	const report = runSubBarProbe(
		t,
		`${SUB_BAR_FAKE_WATCH_PRELUDE}
const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH, getSettings } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

fs.rmSync(SETTINGS_PATH, { force: true });
${SUB_BAR_PI_HARNESS}
createExtension(pi);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
}
// The file is created before the deferred watcher attaches, so no watch event reports it.
const initial = getDefaultSettings();
fs.writeFileSync(SETTINGS_PATH, JSON.stringify({
	...initial,
	display: { ...initial.display, alignment: "right" },
}, null, 2), "utf8");
await new Promise((r) => setTimeout(r, 50));
const alignmentAfterAttach = getSettings().display.alignment;

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, ctx);
}
console.log(JSON.stringify({ intervalDelays, alignmentAfterAttach }));
`,
	);

	assert.deepEqual(report.intervalDelays, [], `expected zero setInterval pollers, got ${JSON.stringify(report.intervalDelays)}`);
	assert.equal(report.alignmentAfterAttach, "right", "a settings file created before the watcher attached must be applied");
});

test("Given an attached settings watcher, When the settings directory is replaced, Then sub-bar detaches the stale watcher and starts fallback polling", (t) => {
	const report = runSubBarProbe(
		t,
		`${SUB_BAR_FAKE_WATCH_PRELUDE}
const { default: createExtension } = await import(${JSON.stringify(indexUrl)});
const { SETTINGS_PATH } = await import(${JSON.stringify(settingsUrl)});
const { getDefaultSettings } = await import(${JSON.stringify(settingsTypesUrl)});

fs.writeFileSync(SETTINGS_PATH, JSON.stringify(getDefaultSettings(), null, 2), "utf8");
${SUB_BAR_PI_HARNESS}
createExtension(pi);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, ctx);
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
	await fn({}, ctx);
}
console.log(JSON.stringify({ afterFileRename, afterDirReplace }));
`,
	);

	assert.deepEqual(report.afterFileRename, { closed: 0, intervalDelays: [] }, "a settings-file rename must not detach the watcher");
	assert.deepEqual(report.afterDirReplace, { closed: 1, intervalDelays: [30_000] }, "directory replacement must close the watcher and start fallback polling");
});

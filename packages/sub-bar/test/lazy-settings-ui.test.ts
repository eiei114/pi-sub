import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Given fresh sub-bar boot, When importing index.ts, Then settings UI is lazy-loaded only when /sub-bar:settings runs", (t) => {
	const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-bar-lazy-"));
	t.after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));
	const agentDir = path.join(fixtureDir, "agent");
	const homeDir = path.join(fixtureDir, "home");
	fs.mkdirSync(agentDir, { recursive: true });
	fs.mkdirSync(homeDir, { recursive: true });

	const probeScript = `
import module from "node:module";
import { EventEmitter } from "node:events";

const loaded = new Set();
module.registerHooks({
	load(url, context, nextLoad) {
		loaded.add(url);
		return nextLoad(url, context);
	},
});

const uiFiles = () => [...loaded]
	.filter((u) => u.includes("/src/settings-ui.") || u.includes("/src/settings/ui."))
	.map((u) => u.split("/packages/sub-bar/")[1] ?? u)
	.sort();

const { default: createExtension } = await import(${JSON.stringify(pathToFileURL(path.join(packageRoot, "index.ts")).href)});
const afterImport = { ui: uiFiles() };

const bus = new EventEmitter();
const commands = new Map();
const pi = {
	events: {
		on: (event, fn) => { bus.on(event, fn); return () => bus.off(event, fn); },
		emit: (event, payload) => bus.emit(event, payload),
	},
	on: () => {},
	registerCommand: (name, def) => commands.set(name, def.handler),
	registerTool: () => {},
	registerShortcut: () => {},
	sendMessage: () => {},
};

createExtension(pi);
const afterCreate = { ui: uiFiles(), hasSettingsCommand: commands.has("sub-bar:settings") };

let customCalled = false;
await commands.get("sub-bar:settings")("", {
	hasUI: true,
	ui: {
		notify: () => {},
		setEditorText: () => {},
		custom: async (factory) => {
			customCalled = true;
			let finished;
			const theme = { fg: (_c, t) => t, bold: (t) => t, getBgAnsi: () => "", getFgAnsi: () => "" };
			const tui = { requestRender: () => {} };
			const component = factory(tui, theme, {}, (value) => { finished = value; });
			component.handleInput("\\x1b");
			return finished;
		},
	},
});
const afterCommand = { ui: uiFiles(), customCalled };

console.log(JSON.stringify({ afterImport, afterCreate, afterCommand }));
`;

	const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", probeScript], {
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
	const report = JSON.parse(result.stdout.trim()) as {
		afterImport: { ui: string[] };
		afterCreate: { ui: string[]; hasSettingsCommand: boolean };
		afterCommand: { ui: string[]; customCalled: boolean };
	};

	assert.deepEqual(report.afterImport.ui, [], "sub-bar/index.ts import must not eagerly load settings UI modules");
	assert.deepEqual(report.afterCreate.ui, [], "sub-bar createExtension must not eagerly load settings UI modules");
	assert.equal(report.afterCreate.hasSettingsCommand, true, "sub-bar:settings command must register at startup");
	assert.equal(report.afterCommand.customCalled, true, "sub-bar:settings command must open the custom UI");
	assert.ok(
		report.afterCommand.ui.some((f) => f.includes("settings-ui.ts") || f.includes("settings/ui.ts")),
		"sub-bar:settings command must lazy-load settings-ui on demand",
	);
});

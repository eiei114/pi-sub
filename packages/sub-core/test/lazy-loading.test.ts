import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PROVIDERS, type ScopedUsageResponse } from "@eiei114/pi-sub-shared";
import { createProvider, getAllProviders, hasProviderCredentials } from "../src/providers/registry.js";
import { createDeps } from "./helpers.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Given fresh sub-core boot, When importing index.ts and starting a session, Then zero provider impls and zero settings-ui modules load until requested on demand", (t) => {
	const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-core-lazy-"));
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

const implFiles = () => [...loaded]
	.filter((u) => u.includes("/src/providers/impl/"))
	.map((u) => u.split("/src/providers/impl/")[1])
	.sort();
const uiFiles = () => [...loaded]
	.filter((u) => u.includes("/src/settings-ui.") || u.includes("/src/settings/ui.") || u.includes("/src/ui/"))
	.map((u) => u.split("/packages/sub-core/")[1] ?? u)
	.sort();

const { default: createExtension } = await import(${JSON.stringify(pathToFileURL(path.join(packageRoot, "index.ts")).href)});
const { SCOPED_USAGE_EVENT } = await import("@eiei114/pi-sub-shared");

const afterImport = { impl: implFiles(), ui: uiFiles() };

const bus = new EventEmitter();
const lifecycle = new Map();
const commands = new Map();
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
	registerCommand: (name, def) => commands.set(name, def.handler),
	registerTool: () => {},
};

const deps = {
	fetch: async (url) => {
		const target = String(url);
		if (target === "https://openrouter.ai/api/v1/key") {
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
	homedir: () => ${JSON.stringify(homeDir)},
	env: { OPENROUTER_API_KEY: "test-openrouter-key" },
};

createExtension(pi, deps);
for (const fn of lifecycle.get("session_start") ?? []) {
	await fn({}, { model: { provider: "anthropic", id: "claude-opus-4-7" }, hasUI: false });
}
await new Promise((r) => setTimeout(r, 20));
const afterSessionStart = { impl: implFiles(), ui: uiFiles(), hasSettingsCommand: commands.has("sub-core:settings") };

for (const fn of lifecycle.get("turn_end") ?? []) {
	await fn({}, { model: { provider: "anthropic", id: "claude-opus-4-7" }, hasUI: false });
}
const afterAnthropicTurnEnd = { impl: implFiles(), ui: uiFiles() };

const scopedResponse = await new Promise((resolve) => {
	bus.emit(SCOPED_USAGE_EVENT, { provider: "openrouter", reply: resolve });
});
const afterOpenRouter = { impl: implFiles(), ui: uiFiles(), scopedResponse };

let customCalled = false;
await commands.get("sub-core:settings")("", {
	hasUI: true,
	ui: {
		notify: () => {},
		custom: async (factory) => {
			customCalled = true;
			let finished;
			const theme = { fg: (_c, t) => t, bold: (t) => t };
			const tui = { requestRender: () => {} };
			const component = factory(tui, theme, {}, (value) => { finished = value; });
			component.handleInput("\\x1b");
			return finished;
		},
	},
});
const afterSettingsUi = { impl: implFiles(), ui: uiFiles(), customCalled };

for (const fn of lifecycle.get("session_shutdown") ?? []) {
	await fn({}, {});
}

console.log(JSON.stringify({
	afterImport,
	afterSessionStart,
	afterAnthropicTurnEnd,
	afterOpenRouter,
	afterSettingsUi,
}));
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
		afterImport: { impl: string[]; ui: string[] };
		afterSessionStart: { impl: string[]; ui: string[]; hasSettingsCommand: boolean };
		afterAnthropicTurnEnd: { impl: string[]; ui: string[] };
		afterOpenRouter: { impl: string[]; ui: string[]; scopedResponse: ScopedUsageResponse };
		afterSettingsUi: { impl: string[]; ui: string[]; customCalled: boolean };
	};

	assert.deepEqual(report.afterImport.impl, [], "index.ts import must not eagerly load provider implementations");
	assert.deepEqual(report.afterImport.ui, [], "index.ts import must not eagerly load settings UI modules");

	assert.deepEqual(report.afterSessionStart.impl, [], "session_start with skipFetch must not eagerly load provider implementations");
	assert.deepEqual(report.afterSessionStart.ui, [], "session_start must not eagerly load settings UI modules");
	assert.equal(report.afterSessionStart.hasSettingsCommand, true, "sub-core:settings command must register at startup");

	assert.deepEqual(
		report.afterAnthropicTurnEnd.impl,
		["anthropic.ts"],
		"turn_end with detected anthropic model must load only anthropic provider",
	);
	assert.deepEqual(report.afterAnthropicTurnEnd.ui, [], "turn_end must not load settings UI");

	assert.equal(report.afterOpenRouter.scopedResponse.version, 1);
	assert.equal(report.afterOpenRouter.scopedResponse.provider, "openrouter");
	assert.equal(report.afterOpenRouter.scopedResponse.error, undefined);
	assert.equal(report.afterOpenRouter.scopedResponse.usage?.keyRemaining, 7);
	assert.deepEqual(
		report.afterOpenRouter.impl,
		["anthropic.ts", "openrouter-parse.ts", "openrouter.ts"],
		"openrouter usage-request must load only openrouter modules",
	);
	assert.deepEqual(report.afterOpenRouter.ui, [], "usage-request must not load settings UI");

	assert.equal(report.afterSettingsUi.customCalled, true, "sub-core:settings command must open the custom UI");
	assert.ok(
		report.afterSettingsUi.ui.some((f) => f.includes("settings-ui.ts") || f.includes("settings/ui.ts")),
		"sub-core:settings command must lazy-load settings-ui on demand",
	);
});

test("Given lazy provider registry, When creating providers and checking credentials, Then every registered provider resolves asynchronously", async () => {
	const providers = await getAllProviders();
	assert.deepEqual(
		providers.map((p) => p.name),
		[...PROVIDERS],
	);

	const openrouter = await createProvider("openrouter");
	assert.equal(openrouter.name, "openrouter");

	const { deps } = createDeps({ env: { OPENROUTER_API_KEY: "test-key" } });
	assert.equal(await hasProviderCredentials("openrouter", deps), true);
	const { deps: emptyDeps } = createDeps();
	assert.equal(await hasProviderCredentials("openrouter", emptyDeps), false);
});

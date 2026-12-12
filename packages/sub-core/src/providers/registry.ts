/**
 * Provider registry - lazily loads provider implementations on demand.
 */

import type { Dependencies, ProviderName } from "../types.js";
import type { UsageProvider } from "../provider.js";
import { PROVIDERS } from "./metadata.js";

type ProviderFactory = () => UsageProvider;
type ProviderLoader = () => Promise<ProviderFactory>;

const PROVIDER_LOADERS: Record<ProviderName, ProviderLoader> = {
	anthropic: () => import("./impl/anthropic.js").then((m) => () => new m.AnthropicProvider()),
	copilot: () => import("./impl/copilot.js").then((m) => () => new m.CopilotProvider()),
	gemini: () => import("./impl/gemini.js").then((m) => () => new m.GeminiProvider()),
	antigravity: () => import("./impl/antigravity.js").then((m) => () => new m.AntigravityProvider()),
	codex: () => import("./impl/codex.js").then((m) => () => new m.CodexProvider()),
	kiro: () => import("./impl/kiro.js").then((m) => () => new m.KiroProvider()),
	zai: () => import("./impl/zai.js").then((m) => () => new m.ZaiProvider()),
	"kimi-coding": () => import("./impl/kimi-coding.js").then((m) => () => new m.KimiCodingProvider()),
	openrouter: () => import("./impl/openrouter.js").then((m) => () => new m.OpenRouterProvider()),
	cursor: () => import("./impl/cursor.js").then((m) => () => new m.CursorProvider()),
	opencode: () => import("./impl/opencode.js").then((m) => () => new m.OpenCodeProvider()),
	opendesign: () => import("./impl/opendesign.js").then((m) => () => new m.OpenDesignProvider()),
	"command-code": () => import("./impl/command-code.js").then((m) => () => new m.CommandCodeProvider()),
	xai: () => import("./impl/xai.js").then((m) => () => new m.XaiProvider()),
	devin: () => import("./impl/devin.js").then((m) => () => new m.DevinProvider()),
	"ollama-cloud": () => import("./impl/ollama-cloud.js").then((m) => () => new m.OllamaCloudProvider()),
	meta: () => import("./impl/meta.js").then((m) => () => new m.MetaProvider()),
};

const loadedFactories = new Map<ProviderName, ProviderFactory>();
const inflightLoads = new Map<ProviderName, Promise<ProviderFactory>>();

async function loadProviderFactory(name: ProviderName): Promise<ProviderFactory> {
	const cached = loadedFactories.get(name);
	if (cached) return cached;

	let pending = inflightLoads.get(name);
	if (!pending) {
		pending = PROVIDER_LOADERS[name]()
			.then((factory) => {
				loadedFactories.set(name, factory);
				return factory;
			})
			.finally(() => {
				inflightLoads.delete(name);
			});
		inflightLoads.set(name, pending);
	}
	return pending;
}

/**
 * Return a provider instance synchronously if its module is already loaded.
 */
export function getLoadedProvider(name: ProviderName): UsageProvider | undefined {
	return loadedFactories.get(name)?.();
}

/**
 * Create a provider instance by name, dynamically importing its module on first use.
 */
export async function createProvider(name: ProviderName): Promise<UsageProvider> {
	const factory = loadedFactories.get(name) ?? (await loadProviderFactory(name));
	return factory();
}

/**
 * Get all provider instances (loads all registered providers on demand).
 */
export async function getAllProviders(): Promise<UsageProvider[]> {
	return Promise.all(PROVIDERS.map((name) => createProvider(name)));
}

export async function hasProviderCredentials(name: ProviderName, deps: Dependencies): Promise<boolean> {
	const provider = await createProvider(name);
	if (provider.hasCredentials) {
		return provider.hasCredentials(deps);
	}
	return true;
}

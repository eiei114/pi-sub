/**
 * Provider status handling helpers.
 */

import type { Dependencies, ProviderName, ProviderStatus } from "../types.js";
import { PROVIDER_METADATA } from "./metadata.js";

type StatusModule = typeof import("../status.js");
let statusModuleCache: StatusModule | undefined;
let statusModulePromise: Promise<StatusModule> | undefined;

async function loadStatusModule(): Promise<StatusModule> {
	if (statusModuleCache) return statusModuleCache;
	statusModulePromise ??= import("../status.js")
		.then((mod) => {
			statusModuleCache = mod;
			return mod;
		})
		.catch((error) => {
			statusModulePromise = undefined;
			throw error;
		});
	return statusModulePromise;
}

export function providerHasStatus(
	provider: ProviderName,
	providerInstance?: { fetchStatus?: (deps: Dependencies) => Promise<ProviderStatus> }
): boolean {
	return Boolean(providerInstance?.fetchStatus) || Boolean(PROVIDER_METADATA[provider]?.status);
}

export async function fetchProviderStatusWithFallback(
	provider: ProviderName,
	providerInstance: { fetchStatus?: (deps: Dependencies) => Promise<ProviderStatus> },
	deps: Dependencies
): Promise<ProviderStatus> {
	if (providerInstance.fetchStatus) {
		return providerInstance.fetchStatus(deps);
	}
	const { fetchProviderStatus } = statusModuleCache ?? (await loadStatusModule());
	return fetchProviderStatus(provider, deps);
}

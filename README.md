# pi-sub

[![Join dotfield.xyz on Discord](https://img.shields.io/badge/Join%20dotfield.xyz%20on%20Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/4945dXZVW5)

[![CI](https://github.com/eiei114/pi-sub/actions/workflows/ci.yml/badge.svg)](https://github.com/eiei114/pi-sub/actions/workflows/ci.yml)
[![Publish](https://github.com/eiei114/pi-sub/actions/workflows/release.yml/badge.svg?branch=main&event=workflow_dispatch)](https://github.com/eiei114/pi-sub/actions/workflows/release.yml)
[![npm version](https://img.shields.io/npm/v/%40eiei114%2Fpi-sub-core.svg)](https://www.npmjs.com/package/@eiei114/pi-sub-core)
[![npm downloads](https://img.shields.io/npm/dm/%40eiei114%2Fpi-sub-core.svg)](https://www.npmjs.com/package/@eiei114/pi-sub-core)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Pi package](https://img.shields.io/badge/pi-package-purple.svg)](https://pi.dev/packages)
[![Trusted Publishing](https://img.shields.io/badge/npm-Trusted%20Publishing-blue.svg)](RELEASE_PROCESS.md)

> Unofficial continuation of [`marckrenn/pi-sub`](https://github.com/marckrenn/pi-sub).
> This fork keeps the upstream MIT license and attribution, but publishes packages under the `@eiei114` npm scope.

Monorepo for the `sub-*` extension ecosystem: a shared usage core (`sub-core`), UI clients (like `sub-bar`), and headless consumers that subscribe to usage updates.

## About this fork

This fork exists because the upstream repo has been quiet while a few maintenance issues and PRs were waiting. The goal is to keep `pi-sub` usable for current Pi users, not to present this fork as the upstream project.

Initial changes in this fork:

- Package scope changed from `@marckrenn/*` to `@eiei114/*` for npm publishing.
- Install docs updated for the `@eiei114` packages.
- Cache writes are more robust on Windows by retrying transient rename failures and cleaning up temp files.
- Cache lock ownership is safer so one process does not release another process's lock.
- `turn_end` and `tool_result` refreshes now respect the cache TTL instead of forcing network requests every turn.

See [docs/WINDOWS_CACHE_CONTRACT.md](docs/WINDOWS_CACHE_CONTRACT.md) for the exact cache/lock/TTL contract and the source files that implement it.

## Overview

- **sub-core**: fetches usage + status, manages cache/locks, owns provider selection, and emits updates via `pi.events`.
- **sub-bar**: UI widget that renders the current usage state above the editor.
- **sub-status**: compact status-line client that renders the current usage state via `ctx.ui.setStatus(...)`.
- **sub-shared**: shared types + event contract (published to npm as `@eiei114/pi-sub-shared`).

`sub-core` can power multiple `sub-*` extensions at once, including rich UI clients like `sub-bar` and compact/headless-friendly clients like `sub-status`.

## Packages

| Package | Version | Downloads | Description |
| --- | --- | --- | --- |
| [`@eiei114/pi-sub-core`](https://www.npmjs.com/package/@eiei114/pi-sub-core) | ![npm version](https://img.shields.io/npm/v/%40eiei114%2Fpi-sub-core.svg) | ![npm downloads](https://img.shields.io/npm/dm/%40eiei114%2Fpi-sub-core.svg) | Shared fetch/cache core (pi extension). |
| [`@eiei114/pi-sub-bar`](https://www.npmjs.com/package/@eiei114/pi-sub-bar) | ![npm version](https://img.shields.io/npm/v/%40eiei114%2Fpi-sub-bar.svg) | ![npm downloads](https://img.shields.io/npm/dm/%40eiei114%2Fpi-sub-bar.svg) | Rich widget display client (pi extension). |
| [`@eiei114/pi-sub-status`](https://www.npmjs.com/package/@eiei114/pi-sub-status) | ![npm version](https://img.shields.io/npm/v/%40eiei114%2Fpi-sub-status.svg) | ![npm downloads](https://img.shields.io/npm/dm/%40eiei114%2Fpi-sub-status.svg) | Compact status-line display client (pi extension). |
| [`@eiei114/pi-sub-shared`](https://www.npmjs.com/package/@eiei114/pi-sub-shared) | ![npm version](https://img.shields.io/npm/v/%40eiei114%2Fpi-sub-shared.svg) | ![npm downloads](https://img.shields.io/npm/dm/%40eiei114%2Fpi-sub-shared.svg) | Shared types + event contract (npm package). |

## Ideas / planned sub-* extensions

| Package | Description |
| --- | --- |
| `pi-sub-compare` | Usage comparison chart across multiple providers. |
| `pi-sub-model-switcher` | Auto model/provider switching when reaching a usage threshold. |
| `pi-sub-account-switcher` | Cycle between multiple subscriptions at usage thresholds. |

If you’d like to work on these, PRs or standalone packages are welcome.

## Requirements

- Node.js >= 24 (see `.nvmrc`)
- npm (bundled with Node)

## Install

Install the rich widget via the pi package manager (recommended; it bundles `sub-core`):

```bash
pi install npm:@eiei114/pi-sub-bar
```

For a compact status line, install the optional client too:

```bash
pi install npm:@eiei114/pi-sub-status
```

Install `@eiei114/pi-sub-core` separately only when you want the headless core without a display client. Installing `sub-core` separately alongside `sub-bar` or `sub-status` can load duplicate core instances.

## Quick Start (manual install fallback)

If you cannot use `pi install`, or for local development, link the display client(s) you want; their package metadata loads `sub-core` automatically:

```bash
git clone https://github.com/eiei114/pi-sub.git
cd pi-sub
npm install

ln -s /path/to/pi-sub/packages/sub-bar    ~/.pi/agent/extensions/sub-bar
ln -s /path/to/pi-sub/packages/sub-status ~/.pi/agent/extensions/sub-status
```

Alternative (no symlink): add only the client extensions you want to `~/.pi/agent/settings.json`:

```json
{
  "extensions": [
    "/path/to/pi-sub/packages/sub-bar/index.ts",
    "/path/to/pi-sub/packages/sub-status/index.ts"
  ]
}
```

> `sub-shared` is an npm dependency and is pulled automatically. The client package metadata includes `sub-core`; do not add a separate `sub-core` extension unless you are using the headless core by itself.

## Communication model (core ↔ clients)

`sub-core` is the source of truth. It emits updates and accepts requests/actions over `pi.events`.

## Rendering good practice (snappy UI)

To keep UI clients responsive (like `sub-bar`), prefer this sequence when a model or session changes:

1. **Render cached state immediately** (even if stale).
2. **Fetch fresh usage in the background**.
3. **Re-render when new data arrives**.

Why: awaiting fetches inside `pi.on("session_start")` / `pi.on("model_select")` blocks other extension handlers, so UI renders can lag behind network calls. In sub-core we use a non-blocking refresh (`void refresh(...)`) and allow stale cache (`allowStaleCache: true`) so cached usage is emitted before the forced fetch finishes. UI clients should listen for `sub-core:update-current` and render whenever state changes.

**Broadcasts**
- `sub-core:ready` → `{ state, settings }` (first load)
- `sub-core:update-current` → `{ state }` (cache hit or fresh fetch)
- `sub-core:update-all` → `{ state }` (cached entries + current provider)
- `sub-core:settings:updated` → `{ settings }`

**Requests (pull)**
- `sub-core:request` → `{ reply, includeSettings? }`
- `sub-core:request` → `{ type: "entries", reply, force? }`

**Actions (mutate core state)**
- `sub-core:settings:patch` → `{ patch }` (persists core settings)
- `sub-core:action` → `{ type: "refresh" | "cycleProvider", force? }`

UI extensions like `sub-bar` and compact clients like `sub-status` listen for updates and render the current provider state in their own format.

## Settings & Cache

Settings live in the agent directory to survive updates (legacy extension `settings.json` files are migrated on first run when present, and removed after successful migration). Cache/lock files live under `~/.pi/agent/cache/sub-core`; legacy cache/lock files next to the sub-core extension entry or in the agent root are migrated and removed on first run.

- **sub-core settings**: `~/.pi/agent/pi-sub-core-settings.json`
- **sub-bar settings**: `~/.pi/agent/pi-sub-bar-settings.json`
- **cache**: `~/.pi/agent/cache/sub-core/cache.json`
- **lock**: `~/.pi/agent/cache/sub-core/cache.lock`

## Adding a Provider (summary)

You must update **sub-shared** (provider id + metadata), **sub-core** (fetch layer), and **sub-bar** (display/UI).

> **Unofficial provider APIs:** Cursor, OpenCode, OpenDesign, Command Code, xAI (Grok), Devin, and Ollama Cloud usage endpoints are unofficial and may change without notice. Failures soft-error in the UI; disable the provider in settings if an API shape breaks.

> **xAI (Grok) limitations:** the xAI provider reports the **subscription** quota (SuperGrok/Grok plan) of the single base `xai` OAuth credential in `~/.pi/agent/auth.json`. xAI API keys (`XAI_API_KEY`) are not accepted for this endpoint — they are valid credentials for the developer API, just not for subscription quota. Additional numbered accounts (`xai-2`, …) are not supported and intentionally show no usage instead of the base account's numbers.

> **OpenCode Go accounts:** usage is read with the base OpenCode credential only. Numbered accounts (`opencode-go-2`, …) show no usage instead of the base account's numbers.

> **Meta (Muse) limitations:** the Meta provider reports only the **subscription** sign-in state of the single base `meta` OAuth credential in `~/.pi/agent/auth.json`. Meta publishes no Muse subscription usage endpoint, so no quota is shown (unknown, not unlimited). Meta API keys (`META_API_KEY`) are not accepted — they belong to the pay-as-you-go Model API, not the subscription. Additional numbered accounts (`meta-2`, …) are not supported and intentionally show no state instead of the base account's.

> **OpenDesign limitations:** the OpenDesign provider reads Design Plan Coding Plan windows (5h / Week) from `vela billing preflight --format json` after `vela login`, using `@powerformer/vela-cli` **0.1.4-test.0 or newer** (that build exposes `billing preflight`). Workspace id comes from `OPENDESIGN_WORKSPACE_ID`, `~/.pi/agent/opendesign-workspace.json`, OpenDesign desktop `app-config.json`, or (after `vela login`) `GET /api/v1/workspaces` using the control key in `~/.amr/config.json`. Set `OPENDESIGN_VELA_BIN` when `vela` is not on `PATH`. Pi's AMR Link key (`opendesign` / `sk-amr-…`) is for chat only; amr-api billing routes reject it with HTTP 401 until link-key quota reads exist.

> **Devin limitations:** the Devin provider reports the **organization** quota behind the `devin` credential in `~/.pi/agent/auth.json`, which is the same `devin-session-token$…` the `devin` model provider stores. Quota is scoped to an organization, so a token that belongs to several of them is tried primary-first and the first readable organization wins. The endpoint returns bare percentages with no documented direction; they are read as the **used** share, which is what a freshly allocated plan reporting `0` means.

> **Ollama Cloud limitations:** the Ollama provider reads `ollama.com/api/usage` with an API key (`OLLAMA_API_KEY` or the `ollama-cloud` credential in `~/.pi/agent/auth.json`, i.e. `/login ollama-cloud`); the Ed25519 CLI credential from `ollama signin` is not accepted by this endpoint. Windows appear only when the account has them — a Pro plan may report `monthly` only. `usage` is a 0..1 **used** fraction, and `activity.cost` is the period spend in USD.
### sub-shared
1. Add provider name to `PROVIDERS` / `PROVIDER_METADATA` in `packages/sub-shared/index.ts`.

### sub-core
1. Implement fetcher in `packages/sub-core/src/providers/impl/<provider>.ts`.
2. Register provider in `packages/sub-core/src/providers/registry.ts`.
3. Add URL constants in `packages/sub-core/src/config.ts` when needed.

### sub-bar
1. Add display metadata in `packages/sub-bar/src/providers/metadata.ts`.
2. Add settings UI + defaults in `packages/sub-bar/src/providers/settings.ts` and `packages/sub-bar/src/settings-types.ts`.

## Development

### Developer guide (common workflows)

### Add a new provider (core + UI)

- **sub-core** owns fetching, caching, status lookup, provider detection, and emits update events.
- **sub-bar** owns display rules, formatting, per-provider UI settings, and visibility of windows/extras.
- If you add new shared types or provider metadata used by multiple packages, update **sub-shared** and re-export.

### Add a new feature: core vs sub-*

Use this rule of thumb when deciding where a feature lives:

**Put it in sub-core when:**
- It affects **data fetching**, provider detection/selection, or status polling.
- It changes **event contracts** (`sub-core:*` events) or tools (`sub_get_usage`, `sub_get_all_usage`).
- It introduces **shared settings** that should affect all clients.
- It requires cache/lock behavior or cross-window coordination.

**Put it in sub-* when:**
- It is **presentation-only** (formatting, layout, colors, widget behavior).
- It is **UI-only settings** (visibility toggles, label text, window ordering in display).
- It targets a single client (e.g. sub-bar specific display change).

**If both layers need it:**
- Add data and settings in sub-core (and `sub-shared` types), then consume in sub-bar.
- Update docs and tests for the shared contract.

### Example decisions

- **New API field or rate window data** → sub-core (fetch + cache), then surface in sub-bar.
- **New bar style or status icon pack** → sub-bar only.
- **New provider enablement behavior** → sub-core (and sub-bar UI can forward settings).

### Dev setup

```bash
npm install
```

Common commands:

- `npm run check` — typecheck all workspaces
- `npm run test` — run workspace tests (sub-bar + sub-core + sub-shared + sub-status)
- `npm run lint` / `npm run lint:fix` — lint TypeScript
- `npm run format` — format with Prettier
- `npm run verify` — run check + test + lint + `smoke:pi`
- `npm run smoke:pi` — smoke-test the packaged Pi SDK and TUI entry points

Watch mode:

```bash
npm run check:watch -w @eiei114/pi-sub-core
npm run check:watch -w @eiei114/pi-sub-bar
npm run check:watch -w @eiei114/pi-sub-status
npm run check:watch -w @eiei114/pi-sub-shared
npm run test:watch -w @eiei114/pi-sub-bar
npm run test:watch -w @eiei114/pi-sub-status
```

Workspace-specific commands:

```bash
npm run check -w @eiei114/pi-sub-core
npm run check -w @eiei114/pi-sub-bar
npm run check -w @eiei114/pi-sub-status
npm run check -w @eiei114/pi-sub-shared
npm run test -w @eiei114/pi-sub-core
npm run test -w @eiei114/pi-sub-bar
npm run test -w @eiei114/pi-sub-shared
npm run test -w @eiei114/pi-sub-status
```

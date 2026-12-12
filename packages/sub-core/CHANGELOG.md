# @eiei114/pi-sub-core

## 2.10.2

### Patch Changes

- [#131](https://github.com/eiei114/pi-sub/pull/131) [`807efcf`](https://github.com/eiei114/pi-sub/commit/807efcf8eb663214abc6630fce321071699dff1b) Thanks [@tryingET](https://github.com/tryingET)! - Watch parent directories with `fs.watch` and remove unconditional 2 s / 5 s `setInterval` file pollers in `sub-core` and `sub-bar`, falling back to polling only if `fs.watch` fails, emits an error, or the watched directory is removed or replaced. Also replace 10 s `sub-core` refresh polling loops with exact-delay `setTimeout` timers, attach `error` listeners to file watchers, and clean up `sub-bar`'s settings watcher and timers on `session_shutdown`.

  On file systems where `fs.watch` attaches but does not report changes made by other processes (some network shares, WSL `/mnt/c`, FUSE or container mounts), or when a parent of the agent directory is moved and recreated while Pi runs, settings and cache changes from other Pi sessions are no longer picked up until the next own refresh or restart.

- [#130](https://github.com/eiei114/pi-sub/pull/130) [`527627c`](https://github.com/eiei114/pi-sub/commit/527627c401d7f1998210a0ae620f469d8204b04c) Thanks [@tryingET](https://github.com/tryingET)! - Lazy-load provider implementations, settings UI modules, and on-demand usage modules at runtime instead of eagerly importing all 17 providers and TUI settings screens during extension startup. Cuts `sub-core` and `sub-bar` startup import time significantly with no change to public commands, tools, or event contracts.
- Updated dependencies [[`ec6cd20`](https://github.com/eiei114/pi-sub/commit/ec6cd20cff2d02b1b137e340db346a656e4b0ea3), [`8391220`](https://github.com/eiei114/pi-sub/commit/8391220ec7f49351bf7dbd4f6558571b3176e386)]:
  - @eiei114/pi-sub-shared@2.10.2

## 2.10.1

### Patch Changes

- Verify the existing extension lifecycle, command, and tool integration against Pi SDK 1.5.0 while preserving wildcard peer ranges.
- Updated dependencies:
  - @eiei114/pi-sub-shared@2.10.1

## 2.10.0

### Patch Changes

- Export shared usage-error helpers and have core and bar re-export them locally, preserving existing caller imports and error text.
- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.10.0

## 2.9.1

### Patch Changes

- [#112](https://github.com/eiei114/pi-sub/pull/112) [`6e01e3c`](https://github.com/eiei114/pi-sub/commit/6e01e3c8e838f8b0239b865f166eb96a3f379742) Thanks [@eiei114](https://github.com/eiei114)! - Reuse one shared `clampPercent` helper across usage providers (Antigravity, Command Code, Cursor, OpenCode, OpenDesign, OpenRouter, xAI) instead of per-provider copies. The inclusive 0–100 boundary behavior and quota output are unchanged.

- [#110](https://github.com/eiei114/pi-sub/pull/110) [`cc86adc`](https://github.com/eiei114/pi-sub/commit/cc86adcfbe6b54c58ef2c5a8f7d3fe3d94c246c0) Thanks [@tryingET](https://github.com/tryingET)! - Normalize Anthropic, GitHub Copilot, and Codex tokens read from pi's `auth.json` before using them. Token fields now accept only non-empty strings, trim surrounding whitespace, and reject command-prefixed (`!`) values and CR/LF remaining after trimming. Command values were previously sent literally, not executed; use a resolved static token instead.

  Rejected pi tokens now allow legacy credential fallback. Copilot prefers an accepted refresh token, then an accepted access token, so an invalid refresh value no longer masks a valid access token. Valid tokens and environment override precedence remain supported; environment/legacy credential acceptance and Codex account IDs are unchanged.

- Updated dependencies [[`6e01e3c`](https://github.com/eiei114/pi-sub/commit/6e01e3c8e838f8b0239b865f166eb96a3f379742)]:
  - @eiei114/pi-sub-shared@2.9.1

## 2.9.0

### Minor Changes

- [#105](https://github.com/eiei114/pi-sub/pull/105) [`5c48ed6`](https://github.com/eiei114/pi-sub/commit/5c48ed602c6166216344ff1de1f70513a3f00453) Thanks [@tryingET](https://github.com/tryingET)! - Add a Meta (Muse) subscription provider.

  The provider reports the Muse **subscription** sign-in state of the base `meta` OAuth
  credential in `~/.pi/agent/auth.json`, so consumers such as `/limits` can list the
  account alongside the other subscriptions.

  Limitations, on purpose:

  - Meta publishes no Muse subscription usage endpoint, so there is no quota, window, or
    balance to fetch. The provider performs no network request and reports an empty window
    list: signed in, quota unknown — never unlimited, never zero used.
  - Only credential presence is read. Tokens are never refreshed, minted, logged, or
    returned; pi owns the OAuth lifecycle when a model is used.
  - Meta API keys (`META_API_KEY`, `api_key` auth entries) are never used: they are valid
    for the pay-as-you-go Model API, which is a different billing bucket.
  - Only the base `meta` account is supported. Numbered aliases (`meta-2`, …) resolve to
    no provider instead of showing the base account's state, and Muse models routed
    through other providers keep that provider's usage.

### Patch Changes

- Updated dependencies [[`5c48ed6`](https://github.com/eiei114/pi-sub/commit/5c48ed602c6166216344ff1de1f70513a3f00453)]:
  - @eiei114/pi-sub-shared@2.9.0

## 2.8.2

### Patch Changes

- Verify the existing extension lifecycle, command, and tool integration against Pi SDK 1.2.0 while preserving wildcard peer ranges.
- Updated dependencies:
  - @eiei114/pi-sub-shared@2.8.2

## 2.8.1

### Patch Changes

- Verify the existing extension lifecycle, command, and tool integration against Pi SDK 1.1.0 while preserving wildcard peer ranges.
- Updated dependencies:
  - @eiei114/pi-sub-shared@2.8.1

## 2.8.0

### Minor Changes

- [#101](https://github.com/eiei114/pi-sub/pull/101) [`ecac8aa`](https://github.com/eiei114/pi-sub/commit/ecac8aa556ebbc9e45661c2fb840d3e7cd6adacb) Thanks [@eiei114](https://github.com/eiei114)! - Add an OpenDesign usage provider.

  `sub-core` reads the Design Plan Coding Plan windows from
  `vela billing preflight --format json` (`usedCredits / limitCredits`, per window)
  after `vela login`, and `sub-bar` adds the matching `5h` / `Week` / `Month`
  window toggles. A Go plan reports `5h` and `Week`.

  The workspace id is resolved from `OPENDESIGN_WORKSPACE_ID`,
  `~/.pi/agent/opendesign-workspace.json`, the OpenDesign desktop app-config
  `workspaceScope`, or — after `vela login` — `GET /api/v1/workspaces` with the
  Vela control key in `~/.amr/config.json` (personal workspace preferred).

  The `opendesign` auth.json entry (an `sk-amr-…` AMR Link key) authenticates chat
  only: amr-api billing routes reject it, so the provider reports that HTTP error
  instead of fabricating numbers and the CLI session is what unlocks quota reads.
  Vela 0.1.4-test.0+ exposes `billing preflight`; `sub-core` resolves the Windows
  npm shim (`vela.cmd`) through `where.exe` and runs it via a quoted command line,
  because `execFileSync` cannot start a `.cmd` without a shell.

### Patch Changes

- Updated dependencies [[`ecac8aa`](https://github.com/eiei114/pi-sub/commit/ecac8aa556ebbc9e45661c2fb840d3e7cd6adacb)]:
  - @eiei114/pi-sub-shared@2.8.0

## 2.7.4

### Patch Changes

- [#98](https://github.com/eiei114/pi-sub/pull/98) [`3dc6bb8`](https://github.com/eiei114/pi-sub/commit/3dc6bb8066037f4108fbac58ba48626d3c976d43) Thanks [@tryingET](https://github.com/tryingET)! - Stop numbered OpenCode provider ids (such as `opencode-go-2`) from showing the base account's OpenCode Go usage: the usage is read with the base credential only, so a numbered alias now resolves to no provider rather than falling through to model tokens (where `opencode-go-2/gpt-6-luna` would read as Codex).
- Updated dependencies [[`3dc6bb8`](https://github.com/eiei114/pi-sub/commit/3dc6bb8066037f4108fbac58ba48626d3c976d43)]:
  - @eiei114/pi-sub-shared@2.7.4

## 2.7.3

### Patch Changes

- Require compatible shared dependencies in the core and usage widget, excluding releases without the `containsAllTokens` API. This fixes `TypeError: containsAllTokens is not a function` when an existing installation retains an older shared package.
- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.7.3

## [2.7.2] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## 2.7.1

### Patch Changes

- [#87](https://github.com/eiei114/pi-sub/pull/87) [`59cbb9b`](https://github.com/eiei114/pi-sub/commit/59cbb9be3068484f3e7549d15d58843c86d08057) Thanks [@eiei114](https://github.com/eiei114)! - Resolve Codex usage from the selected model's credentials, including numbered subscription aliases. Keep active-account usage isolated from the provider-only disk cache, discard stale selections and reload callbacks, and show the selected account in sub-bar instead of silently displaying the base account's quota.
- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.7.1

## 2.7.0

### Minor Changes

- [#85](https://github.com/eiei114/pi-sub/pull/85) [`b97ecdf`](https://github.com/eiei114/pi-sub/commit/b97ecdf8267a80815556f3224180cfdc3f4c7458) Thanks [@eiei114](https://github.com/eiei114)! - Minor version bump for the fixed release group (`sub-core` / `sub-bar` / `sub-shared`).

  No functional changes: this changeset only rolls the fixed group forward to the next
  minor version so the release can ship on its own.

### Patch Changes

- Updated dependencies [[`b97ecdf`](https://github.com/eiei114/pi-sub/commit/b97ecdf8267a80815556f3224180cfdc3f4c7458)]:
  - @eiei114/pi-sub-shared@2.7.0

## 2.6.0

### Minor Changes

- [#82](https://github.com/eiei114/pi-sub/pull/82) [`d5300bd`](https://github.com/eiei114/pi-sub/commit/d5300bd36d3bd322cbda32d8fe2f5d87526e9cb4) Thanks [@ttttmr](https://github.com/ttttmr)! - Add an Ollama Cloud usage provider.

  `sub-core` reads `ollama.com/api/usage` with an API key (`OLLAMA_API_KEY` or the
  `ollama-cloud` credential in `~/.pi/agent/auth.json`) and reports the account's
  session, weekly, and monthly quotas as `Session` / `Week` / `Month` windows —
  whichever the plan actually has — plus the current period cost.
  `sub-bar` adds the matching window visibility settings.

### Patch Changes

- Updated dependencies [[`d5300bd`](https://github.com/eiei114/pi-sub/commit/d5300bd36d3bd322cbda32d8fe2f5d87526e9cb4)]:
  - @eiei114/pi-sub-shared@2.6.0

## 2.5.0

### Minor Changes

- [#80](https://github.com/eiei114/pi-sub/pull/80) [`ff47bf5`](https://github.com/eiei114/pi-sub/commit/ff47bf59be47d1493d95093639feedf670bd625e) Thanks [@ttttmr](https://github.com/ttttmr)! - Add a Devin usage provider.

  `sub-core` reads the `devin` session token from `~/.pi/agent/auth.json`, lists the
  organizations it can see, and reports the first readable organization's daily and
  weekly quota as `Day` / `Week` windows. `sub-bar` adds the matching window
  visibility settings.

### Patch Changes

- Updated dependencies [[`ff47bf5`](https://github.com/eiei114/pi-sub/commit/ff47bf59be47d1493d95093639feedf670bd625e)]:
  - @eiei114/pi-sub-shared@2.5.0

## 2.4.0

### Minor Changes

- [#77](https://github.com/eiei114/pi-sub/pull/77) [`0aceb0b`](https://github.com/eiei114/pi-sub/commit/0aceb0be28f2abb51a702007d1e0c302f271ad8a) Thanks [@eiei114](https://github.com/eiei114)! - Distinguish the OpenRouter per-key spending cap from account wallet credit.

  Usage is now read from `GET /api/v1/key` first, which is authoritative for the
  credential in use. `GET /api/v1/credits` is documented as requiring a management
  key, so it becomes best-effort enrichment: when it fails (typically `403` for an
  ordinary inference key) the key data is kept and the wallet is reported as
  unavailable instead of falling back to an older reading.

  - **sub-shared**: `UsageSnapshot` gains `keyLimit` / `keyRemaining` / `keyUsage`
    for the credential in use and `creditUnavailable` for an unreadable wallet.
    The existing `creditTotal` / `creditUsage` / `creditRemaining` stay
    account-level and are never overloaded with key data.
  - **sub-core**: a `Key limit` window is produced only for a real numeric cap; a
    zero cap counts as fully used, and an uncapped (`limit: null`) or unknown cap
    produces no percentage. `limit_remaining` is used as-is rather than derived
    from all-time usage, and `limit_reset` is ignored because it is a period name,
    not a date. A zero-total wallet now reads as fully used instead of 0% used,
    missing amounts stay unknown instead of becoming zero, and negative or
    non-numeric values are rejected. Both requests are `GET` to fixed hosts with
    `redirect: "error"` under one timeout that stays armed through JSON parsing;
    failures report static messages only. `OPENROUTER_KEY` is no longer shadowed
    by a blank `OPENROUTER_API_KEY`, and an auth value that would need a command to
    resolve is not treated as a credential. Snapshots that carry amounts but no
    window are no longer discarded as empty.
  - **sub-bar**: key data renders as `Key spend: $…` and `Key cap: $…` /
    `Key cap: none`, separately from `Account credit: $… left` /
    `Account credit: unavailable`. New `Show Key Limit Window` and
    `Show Key Spend` toggles (both on by default) cover the key lines; the
    existing credit toggles keep their defaults and now affect only account data.
    Window-less snapshots render their extras instead of showing just the provider
    name.

  Resolving a specific account out of a multi-account auth file is a separate
  concern and is not addressed here.

- [#78](https://github.com/eiei114/pi-sub/pull/78) [`9ecc420`](https://github.com/eiei114/pi-sub/commit/9ecc4207580d053ac1f5c8581b8923b6823517d4) Thanks [@eiei114](https://github.com/eiei114)! - Add an xAI (Grok) subscription usage provider.

  The bar can now show the SuperGrok/Grok **subscription** quota for the base `xai` OAuth
  credential in `~/.pi/agent/auth.json` (or the `XAI_OAUTH_TOKEN` override) as a single
  `Week`/`Month`/`Usage` window with its reset time, plus sub-bar window toggles.

  Limitations, on purpose:

  - The billing endpoint is unofficial and undocumented, so it can change or break without
    notice. Failures soft-error with a static message plus HTTP status; response bodies are
    never surfaced.
  - Only quota percentage and reset are parsed. Prepaid balance, on-demand spend, credit/unit
    counts and plan names are not shown, and a missing percentage is reported as an error
    instead of being displayed as 0%.
  - xAI API keys (`XAI_API_KEY`, `api_key` auth entries) are never used: they are valid for the
    developer API, which is a different billing bucket that cannot report subscription quota.
  - Only the base `xai` account is supported. Numbered aliases (`xai-2`, …) resolve to no
    provider instead of showing the base account's usage.

### Patch Changes

- Updated dependencies [[`0aceb0b`](https://github.com/eiei114/pi-sub/commit/0aceb0be28f2abb51a702007d1e0c302f271ad8a), [`9ecc420`](https://github.com/eiei114/pi-sub/commit/9ecc4207580d053ac1f5c8581b8923b6823517d4)]:
  - @eiei114/pi-sub-shared@2.4.0

## 2.3.1

### Patch Changes

- [#74](https://github.com/eiei114/pi-sub/pull/74) [`29e0f83`](https://github.com/eiei114/pi-sub/commit/29e0f83baafab49fe6eb489b680f2a6e07b87de2) Thanks [@eiei114](https://github.com/eiei114)! - Stop detecting xAI (Grok) as z.ai. These are unrelated providers; an xAI session must not display the user's z.ai subscription quota. z.ai detection remains unchanged. This fix does not add xAI billing support.

- [#76](https://github.com/eiei114/pi-sub/pull/76) [`96281bd`](https://github.com/eiei114/pi-sub/commit/96281bdee0dd7432b58dcc0598e74b3ab0ca830b) Thanks [@eiei114](https://github.com/eiei114)! - Restrict root-level Command Code API-key discovery to its own native auth file. Shared Pi and OMP auth files now require a provider-scoped Command Code entry, so unrelated root credentials cannot be selected. Environment precedence and native-file compatibility are unchanged.
- Updated dependencies [[`29e0f83`](https://github.com/eiei114/pi-sub/commit/29e0f83baafab49fe6eb489b680f2a6e07b87de2)]:
  - @eiei114/pi-sub-shared@2.3.1

## 2.3.0

### Minor Changes

- [#69](https://github.com/eiei114/pi-sub/pull/69) [`c41b535`](https://github.com/eiei114/pi-sub/commit/c41b535d66fa90eb60a19ec4db5dd6f1ac69b9c0) Thanks [@tryingET](https://github.com/tryingET)! - Add an optional versioned, selective read-only usage event for exact base providers. Consumers can inspect a supported provider without changing selection, querying all providers, or reusing shared provider-cache data. Bound reads by cancellation and timeout; preserve disabled settings and reject account aliases.

### Patch Changes

- Updated dependencies [[`c41b535`](https://github.com/eiei114/pi-sub/commit/c41b535d66fa90eb60a19ec4db5dd6f1ac69b9c0)]:
  - @eiei114/pi-sub-shared@2.3.0

## 2.2.4

### Patch Changes

- [#70](https://github.com/eiei114/pi-sub/pull/70) [`3c01d47`](https://github.com/eiei114/pi-sub/commit/3c01d47a8f55dca03d5635a4a992277538c13a42) Thanks [@eiei114](https://github.com/eiei114)! - Consolidate duplicated model token normalization and multiplier lookup into `@eiei114/pi-sub-shared`.

- Updated dependencies [[`3c01d47`](https://github.com/eiei114/pi-sub/commit/3c01d47a8f55dca03d5635a4a992277538c13a42)]:
  - @eiei114/pi-sub-shared@2.2.4

## 2.2.3

### Patch Changes

- Updated dependencies [[`a304bb7`](https://github.com/eiei114/pi-sub/commit/a304bb7ec274a5d65031431f918a03427b1bb747)]:
  - @eiei114/pi-sub-shared@2.2.3

## 2.2.2

### Patch Changes

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.2.2

## 2.2.1

### Patch Changes

- [#52](https://github.com/eiei114/pi-sub/pull/52) [`2095068`](https://github.com/eiei114/pi-sub/commit/20950683b09cff0bbf5146419dfef71023a5dcdb) Thanks [@eiei114](https://github.com/eiei114)! - fix(sub-core): fall back to stored OpenCode credentials when the env key is stale

  A stale `OPENCODE_API_KEY` env var shadowed valid stored credentials (opencode auth.json /
  pi agent auth.json) and permanently returned 401, hiding the OpenCode usage windows. The
  provider now tries every credential candidate in priority order and only accepts one that
  authenticates, so an expired env key no longer blocks the stored key.

- [#52](https://github.com/eiei114/pi-sub/pull/52) [`576e257`](https://github.com/eiei114/pi-sub/commit/576e2579fd87c9f6c5e1e427c9e4cdfd47a21d22) Thanks [@eiei114](https://github.com/eiei114)! - fix(sub-core): reclaim unparseable lock files that permanently block usage refresh

  An empty/corrupt `cache.lock` (e.g. leftover from a hard-killed process) was never reclaimed
  because stale-lock detection only handled parseable records. Every refresh then fell back to
  the last cached usage forever, so macOS bars could show a frozen `0%` even while the API was
  healthy. Unparseable lock files are now age-checked via file mtime and reclaimed past the stale
  window.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.2.1

## 2.2.0

### Minor Changes

- [#49](https://github.com/eiei114/pi-sub/pull/49) [`fc591ad`](https://github.com/eiei114/pi-sub/commit/fc591ada8b90273295b7d1f0505c514b4d9933b6) Thanks [@eiei114](https://github.com/eiei114)! - Add Monthly usage window for OpenCode. The bar now shows `5h → Week → Month` for OpenCode Go plans using `usage.monthly` from the unofficial usage API, and sub-bar gains an `showMonth` window toggle (default on).

### Patch Changes

- Updated dependencies [[`fc591ad`](https://github.com/eiei114/pi-sub/commit/fc591ada8b90273295b7d1f0505c514b4d9933b6)]:
  - @eiei114/pi-sub-shared@2.2.0

## 2.1.4

### Patch Changes

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.1.4

## 2.1.3

### Patch Changes

- Read the OpenCode Go API key from pi's agent auth.json (`~/.pi/agent/auth.json`) as a fallback when neither the env vars nor opencode's own auth.json supply an `opencode-go` credential. This makes the usage widget work out of the box for pi sessions running the opencode-go provider.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.1.3

## 2.1.2

### Patch Changes

- [#41](https://github.com/eiei114/pi-sub/pull/41) [`6fc531b`](https://github.com/eiei114/pi-sub/commit/6fc531b696e92dc0beb3b274b7328868ecf8a54f) Thanks [@eiei114](https://github.com/eiei114)! - Fix sub-core Settings hint overflow crash on narrow terminals by truncating after theme.hint.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.1.2

## 2.1.1

### Patch Changes

- [#38](https://github.com/eiei114/pi-sub/pull/38) [`eb754ae`](https://github.com/eiei114/pi-sub/commit/eb754ae868bdd1d7bebc07e616feab6b583f0bb7) Thanks [@eiei114](https://github.com/eiei114)! - Fix Cursor usage for Pi `crsr_` API keys by exchanging them for a JWT before fetching Models/Other rails.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.1.1

## 2.1.0

### Minor Changes

- [#35](https://github.com/eiei114/pi-sub/pull/35) [`aa520f6`](https://github.com/eiei114/pi-sub/commit/aa520f6b7c791a216c2d7f16eb740330b9e6ef7a) Thanks [@eiei114](https://github.com/eiei114)! - Add Cursor, OpenCode, and Command Code usage providers (unofficial APIs) with soft-fail errors and bar settings.

### Patch Changes

- Updated dependencies [[`aa520f6`](https://github.com/eiei114/pi-sub/commit/aa520f6b7c791a216c2d7f16eb740330b9e6ef7a)]:
  - @eiei114/pi-sub-shared@2.1.0

## 2.0.3

### Patch Changes

- [#32](https://github.com/eiei114/pi-sub/pull/32) [`c774677`](https://github.com/eiei114/pi-sub/commit/c7746771e5ba70bd59bb54698a9e69a68b4917de) Thanks [@eiei114](https://github.com/eiei114)! - Fix Adv. Display settings crash on narrow terminals by truncating settings hint/help lines to the viewport width.

- Updated dependencies [[`c774677`](https://github.com/eiei114/pi-sub/commit/c7746771e5ba70bd59bb54698a9e69a68b4917de)]:
  - @eiei114/pi-sub-shared@2.0.3

## 2.0.2

### Patch Changes

- [#24](https://github.com/eiei114/pi-sub/pull/24) [`c761eff`](https://github.com/eiei114/pi-sub/commit/c761eff51c4b90636ba974b10b08ea9398bb06bc) Thanks [@eiei114](https://github.com/eiei114)! - Batch patch release to verify Discord release webhook delivery.

- Updated dependencies [[`c761eff`](https://github.com/eiei114/pi-sub/commit/c761eff51c4b90636ba974b10b08ea9398bb06bc)]:
  - @eiei114/pi-sub-shared@2.0.2

## 2.0.1

### Patch Changes

- Publish the missed patch release after reconciling public workspace packages with the managed npm inventory.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.0.1

## 2.0.0

### Major Changes

- [#13](https://github.com/eiei114/pi-sub/pull/13) [`83da803`](https://github.com/eiei114/pi-sub/commit/83da80316b41cb48f3616bc1353e11c3564c1f3e) Thanks [@eiei114](https://github.com/eiei114)! - Migrate the Pi SDK dependency from the frozen `@mariozechner/*` scope to the official `@earendil-works/*` scope (DOT-771).

  This is a **breaking** peerDependency change: consumers must provide `@earendil-works/pi-coding-agent` (latest 0.80.x) instead of the abandoned `@mariozechner/pi-coding-agent` (last published 0.73.1, effectively frozen).

  Notable adaptations required by the 0.51 → 0.80 SDK upgrade:
  - `@sinclair/typebox` → `typebox` (the package was renamed and is now a direct dependency of the new SDK).
  - Event handler renames to match the new event contract: `session_switch` → `session_before_switch`, `session_branch` → `session_before_fork`. Both handlers reset the usage cache and re-fetch, so behavior is preserved.
  - `ctx.getContextUsage()` now returns `tokens`/`percent` as `number | null` (null while unknown, e.g. right after compaction); coerce to `0` to keep the existing non-null render contract.

  `@eiei114/pi-sub-shared` has no source change but is bumped to stay version-locked with the `fixed` release group.

### Patch Changes

- Updated dependencies []:
  - @eiei114/pi-sub-shared@2.0.0

## 1.6.1

### Patch Changes

- [#6](https://github.com/eiei114/pi-sub/pull/6) [`3d7604e`](https://github.com/eiei114/pi-sub/commit/3d7604ef7f092f0e5b24d172f59155dfd836671d) Thanks [@eiei114](https://github.com/eiei114)! - Fix Anthropic and Copilot usage providers for upstream API changes (marckrenn/pi-sub#61, #65). Anthropic now reads Claude Code credentials and model-specific weekly quota windows. Copilot now parses chat/completions quota snapshots in addition to premium interactions. Add regression test for legacy cache migration (marckrenn/pi-sub#45).

- Updated dependencies [[`3d7604e`](https://github.com/eiei114/pi-sub/commit/3d7604ef7f092f0e5b24d172f59155dfd836671d)]:
  - @eiei114/pi-sub-shared@1.6.1

## 1.6.0

### Minor Changes

- [#2](https://github.com/eiei114/pi-sub/pull/2) [`93242b9`](https://github.com/eiei114/pi-sub/commit/93242b9f021e211796f48f4643fdecbe983f217d) Thanks [@eiei114](https://github.com/eiei114)! - Add OpenRouter and Kimi for Coding usage providers.

  Ports upstream PRs marckrenn/pi-sub#66 (OpenRouter credits) and #63 (Kimi for Coding week/5h windows) into the @eiei114 fork. PR #67 (Kiro stderr + ISO reset date) was already landed separately.
  - **OpenRouter**: credits endpoint, env/auth token resolution, sub-bar credit extras and toggles.
  - **Kimi for Coding**: `api.kimi.com/coding/v1/usages`, pi-mono `KIMI_API_KEY` / auth.json support, sub-bar week/5h window toggles.

### Patch Changes

- [#1](https://github.com/eiei114/pi-sub/pull/1) [`c43a83c`](https://github.com/eiei114/pi-sub/commit/c43a83c322d50b96df27d8f178e4bfff1fa64035) Thanks [@eiei114](https://github.com/eiei114)! - Kiro provider: capture stderr from `kiro-cli /usage` and parse `YYYY-MM-DD` reset dates.

  Ports the Kiro parts of upstream PR marckrenn/pi-sub#67 while keeping Windows working:
  - Usage retrieval now reads both stdout and stderr (kiro-cli writes some usage
    data to stderr) via a new shell-free, cross-platform dependency hook
    (`execFileSyncWithStderr`, backed by `spawnSync`). No `/bin/sh` or `cmd.exe`
    is spawned, so Windows cache/TTL behavior is unaffected.
  - The reset-date parser now accepts `resets on 2026-06-01` (`YYYY-MM-DD`) in
    addition to the existing `resets on 01/01` (`MM/DD`) format.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@1.6.0

## 1.5.2

### Patch Changes

- [#3](https://github.com/eiei114/pi-sub/pull/3) [`7507aa1`](https://github.com/eiei114/pi-sub/commit/7507aa12207cb4b545e30e32c9f09a998cd20f16) Thanks [@eiei114](https://github.com/eiei114)! - Add project status badges to the root README (npm version, license, Node.js, release workflow, PRs welcome).

- Updated dependencies [[`7507aa1`](https://github.com/eiei114/pi-sub/commit/7507aa12207cb4b545e30e32c9f09a998cd20f16)]:
  - @eiei114/pi-sub-shared@1.5.2

## 1.5.1

### Patch Changes

- [`ad79e93`](https://github.com/eiei114/pi-sub/commit/ad79e935cd51239b0e74657aabe067885ad59b82) Thanks [@eiei114](https://github.com/eiei114)! - Make shared cache writes more robust on Windows by retrying transient `EPERM`, `EACCES`, `EBUSY`, and `ENOTEMPTY` rename failures, using unique temp file names, and cleaning up leftover temp files.

  Also tighten cache lock ownership so one process does not accidentally release another process's lock, and skip duplicate fetch/status writes when another active process owns the lock.

  Fixes upstream marckrenn/pi-sub#60 and covers the Windows cache rename failure reported in marckrenn/pi-sub#68.

- [`ad79e93`](https://github.com/eiei114/pi-sub/commit/ad79e935cd51239b0e74657aabe067885ad59b82) Thanks [@eiei114](https://github.com/eiei114)! - `turn_end` and `tool_result` no longer pass `force: true` to `refresh` /
  `refreshStatus`. The forced refresh bypassed the cache TTL, so an active
  session would hit the upstream `/usage` endpoint on every turn, regardless
  of how recently the cache had been refreshed.

  When the upstream endpoint started rate-limiting (anthropic OAuth
  `/usage` returns 429s under load, especially with multiple `pi`
  instances sharing a session), `fetchWithCache` saw `usage.error`, set
  `shouldCache = false`, and never updated `fetchedAt`. Subsequent
  `turn_end`s kept retrying the rate-limited endpoint and discarding the
  results, so the cache stayed stuck on the last good entry — eventually
  older than the 60s TTL — and `sub-core:update-all` started filtering
  the current provider out of `entries`. UI clients then saw the current
  provider missing and cleared their displays.

  Removing `force: true` lets the existing `behavior.refreshInterval`
  (default 60s) and `behavior.minRefreshInterval` (default 10s) gates do
  their job: turns that arrive faster than the configured TTL reuse the
  cache instead of re-hammering the API. `model_select` keeps `force: true`
  because switching providers always needs fresh data.

  Fixes #58.

- Updated dependencies []:
  - @eiei114/pi-sub-shared@1.5.1

## 1.5.0

### Minor Changes

- [#56](https://github.com/marckrenn/pi-sub/pull/56) [`864cc1b`](https://github.com/marckrenn/pi-sub/commit/864cc1bbc91897d934c0545a29f508862231963c) - Prioritize usage windows that match the active model before emitting `sub-core:update-current`, so compact status clients show the correct quota windows (including Codex Spark and Antigravity model-specific windows).

  Also make settings list navigation compatible with both old and new `@mariozechner/pi-tui` keybinding APIs, preventing crashes in submenus on older Pi runtimes where `getEditorKeybindings()` is unavailable.

  Thanks [@dnouri](https://github.com/dnouri) for [#54](https://github.com/marckrenn/pi-sub/pull/54).

### Patch Changes

- Updated dependencies [[`864cc1b`](https://github.com/marckrenn/pi-sub/commit/864cc1bbc91897d934c0545a29f508862231963c)]:
  - @marckrenn/pi-sub-shared@1.5.0

## 1.4.0

### Minor Changes

- [#51](https://github.com/marckrenn/pi-sub/pull/51) [`477ee48`](https://github.com/marckrenn/pi-sub/commit/477ee480ae1a3841808f1e46b0541e11adcf0651) Thanks [@marckrenn](https://github.com/marckrenn)! - Align `sub-bar`, `sub-core`, and `sub-shared` to `1.4.0` in lockstep.

  No functional changes in this bump; this release normalizes package versions after the previous publish.

### Patch Changes

- Updated dependencies [[`477ee48`](https://github.com/marckrenn/pi-sub/commit/477ee480ae1a3841808f1e46b0541e11adcf0651)]:
  - @marckrenn/pi-sub-shared@1.4.0

## 1.3.1

### Patch Changes

- Updated dependencies []:
  - @marckrenn/pi-sub-shared@1.3.1

## 1.3.0

### Minor Changes

- [#42](https://github.com/marckrenn/pi-sub/pull/42) [`8bf29f3`](https://github.com/marckrenn/pi-sub/commit/8bf29f34c8f9418284cf30631a3325799c3e0f48) Thanks [@marckrenn](https://github.com/marckrenn)! - - Added an optional `showContextBar` setting (default: off), as introduced in [#10](https://github.com/marckrenn/pi-sub/pull/10) by [@pasky](https://github.com/pasky), to render the current context usage as an optional leftmost `Ctx` bar in sub-bar usage output.
  - Support for Codex Spark usage (auto-selected for `gpt-5.3-codex-spark`), including model-specific window labeling behavior.
  - OpenAI Status provider now surfaces the Codex-specific status endpoint instead of the generic status summary when available.
  - [`80b49b1`](https://github.com/marckrenn/pi-sub/commit/80b49b16c20c942135764bcf6c4cd0516e868ce2) Fixed API key auth format handling for the z.ai provider.

### Patch Changes

- Updated dependencies [[`8bf29f3`](https://github.com/marckrenn/pi-sub/commit/8bf29f34c8f9418284cf30631a3325799c3e0f48)]:
  - @marckrenn/pi-sub-shared@1.3.0

## 1.2.0

### Patch Changes

- Fixed tool registration execute signature order for compatibility with the latest Pi tool API.

### Updated dependencies:

- @marckrenn/pi-sub-shared@1.2.0

## 1.1.0

### Patch Changes

- [`7ce2a92`](https://github.com/marckrenn/pi-sub/commit/7ce2a92b15e766fd85a4b7eb85d6fc5c5aa32dca) Thanks [@marckrenn](https://github.com/marckrenn)! - Support providing credentials via environment variables for the usage providers (Anthropic, Copilot, Gemini, Antigravity, Codex, z.ai).

- Updated dependencies []:
  - @marckrenn/pi-sub-shared@1.1.0

## 1.0.6

### Patch Changes

- Watch `~/.pi/agent/pi-sub-core-settings.json` for changes and hot-reload settings (with `fs.watch` + polling fallback).

- Updated dependencies []:
  - @marckrenn/pi-sub-shared@1.0.6

## 1.0.5

### Patch Changes

- [#35](https://github.com/marckrenn/pi-sub/pull/35) [`59e2b45`](https://github.com/marckrenn/pi-sub/commit/59e2b456e0e5c41479dccedcef93f9175cc4aa55) Thanks [@marckrenn](https://github.com/marckrenn)! - Improve startup responsiveness by deferring refreshes and watchers, skipping headless UI work, and unref-ing long-lived timers so pi CLI commands exit cleanly.

- Updated dependencies [[`59e2b45`](https://github.com/marckrenn/pi-sub/commit/59e2b456e0e5c41479dccedcef93f9175cc4aa55)]:
  - @marckrenn/pi-sub-shared@1.0.5

## 1.0.4

### Patch Changes

- [#30](https://github.com/marckrenn/pi-sub/pull/30) [`af0828a`](https://github.com/marckrenn/pi-sub/commit/af0828a8d2e529497a1acff95e388a0a3eabb90e) Thanks [@marckrenn](https://github.com/marckrenn)! - Store the shared cache and lock files in the agent directory so all sub-core instances share a single cache.

- [#22](https://github.com/marckrenn/pi-sub/pull/22) [`3e5a026`](https://github.com/marckrenn/pi-sub/commit/3e5a026ea3dc113561ff32466a8aa03b91c6d876) Thanks [@marckrenn](https://github.com/marckrenn)! - Store sub-core and sub-bar settings in agent-level JSON files so updates no longer overwrite user configuration. Legacy extension `settings.json` files are migrated into the new files and removed after a successful migration.

  Manual migration (if you want to do it yourself before updating):

  ```
  cp ~/.pi/agent/extensions/sub-core/settings.json ~/.pi/agent/pi-sub-core-settings.json
  cp ~/.pi/agent/extensions/sub-bar/settings.json ~/.pi/agent/pi-sub-bar-settings.json
  ```

  Existing users should move legacy settings from the extension folders to:
  - `~/.pi/agent/pi-sub-core-settings.json`
  - `~/.pi/agent/pi-sub-bar-settings.json`

- [`a6c0d33`](https://github.com/marckrenn/pi-sub/commit/a6c0d33c8d19d2876a4a8a1a0a69302a3c63f5e8) Thanks [@marckrenn](https://github.com/marckrenn)! - Move the shared cache/lock files under `~/.pi/agent/cache/sub-core` so all clients share a single cache directory.

- [`7da1e08`](https://github.com/marckrenn/pi-sub/commit/7da1e082e634f4e4dee2560b4d490527d1543ade) Thanks [@marckrenn](https://github.com/marckrenn)! - Add a minimum refresh interval setting to cap refresh frequency even when refresh is triggered every turn.

- [`1f5e451`](https://github.com/marckrenn/pi-sub/commit/1f5e45173b9868b0d6645ae35a084142a0ac56a5) Thanks [@marckrenn](https://github.com/marckrenn)! - Gate tool registration behind `tools.usageTool` and `tools.allUsageTool` (default off) in sub-core settings.

- [`35eb185`](https://github.com/marckrenn/pi-sub/commit/35eb18590f369db4cda931b8e11099d0f3ddb4ec) Thanks [@marckrenn](https://github.com/marckrenn)! - Add usage tool aliases `get_current_usage` and `get_all_usage`.

- Updated dependencies [[`7da1e08`](https://github.com/marckrenn/pi-sub/commit/7da1e082e634f4e4dee2560b4d490527d1543ade)]:
  - @marckrenn/pi-sub-shared@1.0.4

## 1.0.3

### Patch Changes

- [`6fa2736`](https://github.com/marckrenn/pi-sub/commit/6fa27363573f34c38a372a6d7b8b74e756716724) Thanks [@marckrenn](https://github.com/marckrenn)! - Update extension tool execute signature order for compatibility with latest Pi API.

- Updated dependencies [[`6fa2736`](https://github.com/marckrenn/pi-sub/commit/6fa27363573f34c38a372a6d7b8b74e756716724)]:
  - @marckrenn/pi-sub-shared@1.0.3

## 1.0.2

### Patch Changes

- [#3](https://github.com/marckrenn/pi-sub/pull/3) [`4ceb5ad`](https://github.com/marckrenn/pi-sub/commit/4ceb5ad133166237652d197ba9296ad1589a813c) Thanks [@marckrenn](https://github.com/marckrenn)! - Bundle sub-core with sub-bar, refresh Antigravity quotas + settings, and update UI copy/controls.

- Updated dependencies [[`4ceb5ad`](https://github.com/marckrenn/pi-sub/commit/4ceb5ad133166237652d197ba9296ad1589a813c)]:
  - @marckrenn/pi-sub-shared@1.0.2

## 1.0.1

### Patch Changes

- Align repo version with npm publish.
- Updated dependencies:
  - @marckrenn/pi-sub-shared@1.0.1

## 1.0.0

### Major Changes

- [`9bedd80`](https://github.com/marckrenn/pi-sub/commit/9bedd80b0037b723e70f0376019fff59a617e7cb) Thanks [@marckrenn](https://github.com/marckrenn)! - Initial 1.0.0 release.

### Patch Changes

- Updated dependencies [[`9bedd80`](https://github.com/marckrenn/pi-sub/commit/9bedd80b0037b723e70f0376019fff59a617e7cb)]:
  - @marckrenn/pi-sub-shared@1.0.0

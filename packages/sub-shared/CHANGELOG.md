# @eiei114/pi-sub-shared

## 2.10.2

No changes in this release.

## 2.10.1

### Patch Changes

- Align the fixed workspace release group with Pi SDK 1.5.0 compatibility verification; the shared event contract is unchanged.

## 2.10.0

### Minor Changes

- Export shared usage-error helpers and have core and bar re-export them locally, preserving existing caller imports and error text.

## 2.9.1

### Patch Changes

- [#112](https://github.com/eiei114/pi-sub/pull/112) [`6e01e3c`](https://github.com/eiei114/pi-sub/commit/6e01e3c8e838f8b0239b865f166eb96a3f379742) Thanks [@eiei114](https://github.com/eiei114)! - Reuse one shared `clampPercent` helper across usage providers (Antigravity, Command Code, Cursor, OpenCode, OpenDesign, OpenRouter, xAI) instead of per-provider copies. The inclusive 0–100 boundary behavior and quota output are unchanged.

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

## 2.8.2

### Patch Changes

- Align the fixed workspace release group with Pi SDK 1.2.0 compatibility verification; the shared event contract is unchanged.

## 2.8.1

### Patch Changes

- Align the fixed workspace release group with the Pi SDK 1.1.0 compatibility verification; the shared event contract is unchanged.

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

## 2.7.4

### Patch Changes

- [#98](https://github.com/eiei114/pi-sub/pull/98) [`3dc6bb8`](https://github.com/eiei114/pi-sub/commit/3dc6bb8066037f4108fbac58ba48626d3c976d43) Thanks [@tryingET](https://github.com/tryingET)! - Stop numbered OpenCode provider ids (such as `opencode-go-2`) from showing the base account's OpenCode Go usage: the usage is read with the base credential only, so a numbered alias now resolves to no provider rather than falling through to model tokens (where `opencode-go-2/gpt-6-luna` would read as Codex).

## 2.7.3

### Patch Changes

- Require compatible shared dependencies in the core and usage widget, excluding releases without the `containsAllTokens` API. This fixes `TypeError: containsAllTokens is not a function` when an existing installation retains an older shared package.

## [2.7.2] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## 2.7.1

No changes in this release.

## 2.7.0

### Minor Changes

- [#85](https://github.com/eiei114/pi-sub/pull/85) [`b97ecdf`](https://github.com/eiei114/pi-sub/commit/b97ecdf8267a80815556f3224180cfdc3f4c7458) Thanks [@eiei114](https://github.com/eiei114)! - Minor version bump for the fixed release group (`sub-core` / `sub-bar` / `sub-shared`).

  No functional changes: this changeset only rolls the fixed group forward to the next
  minor version so the release can ship on its own.

## 2.6.0

### Minor Changes

- [#82](https://github.com/eiei114/pi-sub/pull/82) [`d5300bd`](https://github.com/eiei114/pi-sub/commit/d5300bd36d3bd322cbda32d8fe2f5d87526e9cb4) Thanks [@ttttmr](https://github.com/ttttmr)! - Add an Ollama Cloud usage provider.

  `sub-core` reads `ollama.com/api/usage` with an API key (`OLLAMA_API_KEY` or the
  `ollama-cloud` credential in `~/.pi/agent/auth.json`) and reports the account's
  session, weekly, and monthly quotas as `Session` / `Week` / `Month` windows —
  whichever the plan actually has — plus the current period cost.
  `sub-bar` adds the matching window visibility settings.

## 2.5.0

### Minor Changes

- [#80](https://github.com/eiei114/pi-sub/pull/80) [`ff47bf5`](https://github.com/eiei114/pi-sub/commit/ff47bf59be47d1493d95093639feedf670bd625e) Thanks [@ttttmr](https://github.com/ttttmr)! - Add a Devin usage provider.

  `sub-core` reads the `devin` session token from `~/.pi/agent/auth.json`, lists the
  organizations it can see, and reports the first readable organization's daily and
  weekly quota as `Day` / `Week` windows. `sub-bar` adds the matching window
  visibility settings.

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

## 2.3.1

### Patch Changes

- [#74](https://github.com/eiei114/pi-sub/pull/74) [`29e0f83`](https://github.com/eiei114/pi-sub/commit/29e0f83baafab49fe6eb489b680f2a6e07b87de2) Thanks [@eiei114](https://github.com/eiei114)! - Stop detecting xAI (Grok) as z.ai. These are unrelated providers; an xAI session must not display the user's z.ai subscription quota. z.ai detection remains unchanged. This fix does not add xAI billing support.

## 2.3.0

### Minor Changes

- [#69](https://github.com/eiei114/pi-sub/pull/69) [`c41b535`](https://github.com/eiei114/pi-sub/commit/c41b535d66fa90eb60a19ec4db5dd6f1ac69b9c0) Thanks [@tryingET](https://github.com/tryingET)! - Add an optional versioned, selective read-only usage event for exact base providers. Consumers can inspect a supported provider without changing selection, querying all providers, or reusing shared provider-cache data. Bound reads by cancellation and timeout; preserve disabled settings and reject account aliases.

## 2.2.4

### Patch Changes

- [#70](https://github.com/eiei114/pi-sub/pull/70) [`3c01d47`](https://github.com/eiei114/pi-sub/commit/3c01d47a8f55dca03d5635a4a992277538c13a42) Thanks [@eiei114](https://github.com/eiei114)! - Consolidate duplicated model token normalization and multiplier lookup into `@eiei114/pi-sub-shared`.

## 2.2.3

### Patch Changes

- [#58](https://github.com/eiei114/pi-sub/pull/58) [`a304bb7`](https://github.com/eiei114/pi-sub/commit/a304bb7ec274a5d65031431f918a03427b1bb747) Thanks [@eiei114](https://github.com/eiei114)! - Republish the unpublished 2.2.2 payload as 2.2.3. The npm publish of `@eiei114/pi-sub-shared@2.2.2` failed during the 2.2.2 release, leaving `core/bar@2.2.2` and `status@2.0.3` requiring a `shared@^2.2.2` that does not exist on the registry.

## 2.2.2

## 2.2.1

## 2.2.0

### Minor Changes

- [#49](https://github.com/eiei114/pi-sub/pull/49) [`fc591ad`](https://github.com/eiei114/pi-sub/commit/fc591ada8b90273295b7d1f0505c514b4d9933b6) Thanks [@eiei114](https://github.com/eiei114)! - Add Monthly usage window for OpenCode. The bar now shows `5h → Week → Month` for OpenCode Go plans using `usage.monthly` from the unofficial usage API, and sub-bar gains an `showMonth` window toggle (default on).

## 2.1.4

## 2.1.3

## 2.1.2

## 2.1.1

## 2.1.0

### Minor Changes

- [#35](https://github.com/eiei114/pi-sub/pull/35) [`aa520f6`](https://github.com/eiei114/pi-sub/commit/aa520f6b7c791a216c2d7f16eb740330b9e6ef7a) Thanks [@eiei114](https://github.com/eiei114)! - Add Cursor, OpenCode, and Command Code usage providers (unofficial APIs) with soft-fail errors and bar settings.

## 2.0.3

### Patch Changes

- [#32](https://github.com/eiei114/pi-sub/pull/32) [`c774677`](https://github.com/eiei114/pi-sub/commit/c7746771e5ba70bd59bb54698a9e69a68b4917de) Thanks [@eiei114](https://github.com/eiei114)! - Fix Adv. Display settings crash on narrow terminals by truncating settings hint/help lines to the viewport width.

## 2.0.2

### Patch Changes

- [#24](https://github.com/eiei114/pi-sub/pull/24) [`c761eff`](https://github.com/eiei114/pi-sub/commit/c761eff51c4b90636ba974b10b08ea9398bb06bc) Thanks [@eiei114](https://github.com/eiei114)! - Batch patch release to verify Discord release webhook delivery.

## 2.0.1

### Patch Changes

- Publish the missed patch release after reconciling public workspace packages with the managed npm inventory.

## 2.0.0

## 1.6.1

### Patch Changes

- [#6](https://github.com/eiei114/pi-sub/pull/6) [`3d7604e`](https://github.com/eiei114/pi-sub/commit/3d7604ef7f092f0e5b24d172f59155dfd836671d) Thanks [@eiei114](https://github.com/eiei114)! - Fix Anthropic and Copilot usage providers for upstream API changes (marckrenn/pi-sub#61, #65). Anthropic now reads Claude Code credentials and model-specific weekly quota windows. Copilot now parses chat/completions quota snapshots in addition to premium interactions. Add regression test for legacy cache migration (marckrenn/pi-sub#45).

## 1.6.0

## 1.5.2

### Patch Changes

- [#3](https://github.com/eiei114/pi-sub/pull/3) [`7507aa1`](https://github.com/eiei114/pi-sub/commit/7507aa12207cb4b545e30e32c9f09a998cd20f16) Thanks [@eiei114](https://github.com/eiei114)! - Add project status badges to the root README (npm version, license, Node.js, release workflow, PRs welcome).

## 1.5.1

## 1.5.0

### Minor Changes

- [#56](https://github.com/marckrenn/pi-sub/pull/56) [`864cc1b`](https://github.com/marckrenn/pi-sub/commit/864cc1bbc91897d934c0545a29f508862231963c) - Prioritize usage windows that match the active model before emitting `sub-core:update-current`, so compact status clients show the correct quota windows (including Codex Spark and Antigravity model-specific windows).

  Also make settings list navigation compatible with both old and new `@mariozechner/pi-tui` keybinding APIs, preventing crashes in submenus on older Pi runtimes where `getEditorKeybindings()` is unavailable.

  Thanks [@dnouri](https://github.com/dnouri) for [#54](https://github.com/marckrenn/pi-sub/pull/54).

## 1.4.0

### Minor Changes

- [#51](https://github.com/marckrenn/pi-sub/pull/51) [`477ee48`](https://github.com/marckrenn/pi-sub/commit/477ee480ae1a3841808f1e46b0541e11adcf0651) Thanks [@marckrenn](https://github.com/marckrenn)! - Align `sub-bar`, `sub-core`, and `sub-shared` to `1.4.0` in lockstep.

  No functional changes in this bump; this release normalizes package versions after the previous publish.

## 1.3.1

## 1.3.0

### Minor Changes

- [#42](https://github.com/marckrenn/pi-sub/pull/42) [`8bf29f3`](https://github.com/marckrenn/pi-sub/commit/8bf29f34c8f9418284cf30631a3325799c3e0f48) Thanks [@marckrenn](https://github.com/marckrenn)! - - Added an optional `showContextBar` setting (default: off), as introduced in [#10](https://github.com/marckrenn/pi-sub/pull/10) by [@pasky](https://github.com/pasky), to render the current context usage as an optional leftmost `Ctx` bar in sub-bar usage output.
  - Support for Codex Spark usage (auto-selected for `gpt-5.3-codex-spark`), including model-specific window labeling behavior.
  - OpenAI Status provider now surfaces the Codex-specific status endpoint instead of the generic status summary when available.
  - [`80b49b1`](https://github.com/marckrenn/pi-sub/commit/80b49b16c20c942135764bcf6c4cd0516e868ce2) Fixed API key auth format handling for the z.ai provider.

## 1.2.0

### Patch Changes

- No functional changes in this release; package version bumped to align with @marckrenn/pi-sub-bar and @marckrenn/pi-sub-core releases.

## 1.1.0

## 1.0.6

## 1.0.5

### Patch Changes

- [#35](https://github.com/marckrenn/pi-sub/pull/35) [`59e2b45`](https://github.com/marckrenn/pi-sub/commit/59e2b456e0e5c41479dccedcef93f9175cc4aa55) Thanks [@marckrenn](https://github.com/marckrenn)! - Improve startup responsiveness by deferring refreshes and watchers, skipping headless UI work, and unref-ing long-lived timers so pi CLI commands exit cleanly.

## 1.0.4

### Patch Changes

- [`7da1e08`](https://github.com/marckrenn/pi-sub/commit/7da1e082e634f4e4dee2560b4d490527d1543ade) Thanks [@marckrenn](https://github.com/marckrenn)! - Add a minimum refresh interval setting to cap refresh frequency even when refresh is triggered every turn.

## 1.0.3

### Patch Changes

- [`6fa2736`](https://github.com/marckrenn/pi-sub/commit/6fa27363573f34c38a372a6d7b8b74e756716724) Thanks [@marckrenn](https://github.com/marckrenn)! - Update extension tool execute signature order for compatibility with latest Pi API.

## 1.0.2

### Patch Changes

- [#3](https://github.com/marckrenn/pi-sub/pull/3) [`4ceb5ad`](https://github.com/marckrenn/pi-sub/commit/4ceb5ad133166237652d197ba9296ad1589a813c) Thanks [@marckrenn](https://github.com/marckrenn)! - Bundle sub-core with sub-bar, refresh Antigravity quotas + settings, and update UI copy/controls.

## 1.0.1

### Patch Changes

- Align repo version with npm publish.

## 1.0.0

### Major Changes

- [`9bedd80`](https://github.com/marckrenn/pi-sub/commit/9bedd80b0037b723e70f0376019fff59a617e7cb) Thanks [@marckrenn](https://github.com/marckrenn)! - Initial 1.0.0 release.

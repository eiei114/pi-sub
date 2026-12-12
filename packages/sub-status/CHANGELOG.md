# @eiei114/pi-sub-status

## 2.1.5

### Patch Changes

- [#129](https://github.com/eiei114/pi-sub/pull/129) [`20681bf`](https://github.com/eiei114/pi-sub/commit/20681bf55f0cf40bf30b8740a397a9a0b28196e7) Thanks [@eiei114](https://github.com/eiei114)! - Measure the compact status-line width budget in terminal display columns instead of code points, using `visibleWidth` from the `@earendil-works/pi-tui` peer. Full-width CJK labels now degrade instead of overflowing the terminal, and combining marks or ZWJ emoji sequences no longer force an unnecessary degrade. ASCII outputs, percent top priority, and the empty-string hide behavior are unchanged.
- Updated dependencies [[`ec6cd20`](https://github.com/eiei114/pi-sub/commit/ec6cd20cff2d02b1b137e340db346a656e4b0ea3), [`807efcf`](https://github.com/eiei114/pi-sub/commit/807efcf8eb663214abc6630fce321071699dff1b), [`527627c`](https://github.com/eiei114/pi-sub/commit/527627c401d7f1998210a0ae620f469d8204b04c), [`8391220`](https://github.com/eiei114/pi-sub/commit/8391220ec7f49351bf7dbd4f6558571b3176e386)]:
  - @eiei114/pi-sub-core@2.10.2
  - @eiei114/pi-sub-shared@2.10.2

## 2.1.4

### Patch Changes

- Verify the existing status-line extension integration against Pi SDK 1.5.0 while preserving its wildcard peer range.
- Updated dependencies:
  - @eiei114/pi-sub-core@2.10.1
  - @eiei114/pi-sub-shared@2.10.1

## 2.1.3

### Patch Changes

- Verify the existing status-line extension integration against Pi SDK 1.2.0 while preserving its wildcard peer range.
- Updated dependencies:
  - @eiei114/pi-sub-core@2.8.2
  - @eiei114/pi-sub-shared@2.8.2

## 2.1.2

### Patch Changes

- Verify the existing status-line extension integration against Pi SDK 1.1.0 while preserving its wildcard peer range.
- Updated dependencies:
  - @eiei114/pi-sub-core@2.8.1
  - @eiei114/pi-sub-shared@2.8.1

## [2.1.1] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## 2.1.0

### Minor Changes

- [#85](https://github.com/eiei114/pi-sub/pull/85) [`b97ecdf`](https://github.com/eiei114/pi-sub/commit/b97ecdf8267a80815556f3224180cfdc3f4c7458) Thanks [@eiei114](https://github.com/eiei114)! - Minor version bump for `sub-status`.

  No functional changes: this changeset only rolls the independently versioned status
  package forward to the next minor version.

### Patch Changes

- Updated dependencies [[`b97ecdf`](https://github.com/eiei114/pi-sub/commit/b97ecdf8267a80815556f3224180cfdc3f4c7458)]:
  - @eiei114/pi-sub-core@2.7.0
  - @eiei114/pi-sub-shared@2.7.0

## 2.0.4

### Patch Changes

- [#60](https://github.com/eiei114/pi-sub/pull/60) [`51aa19b`](https://github.com/eiei114/pi-sub/commit/51aa19b2f94d3e461a6d3f881060f1c36124616a) Thanks [@eiei114](https://github.com/eiei114)! - Align status internal deps to the 2.2.3 line. status@2.0.3 requires shared@^2.2.2 and core@^2.2.2, but shared@2.2.2 was never published (registry only has up to 2.2.1), breaking npm install @latest with ETARGET. This republish lets Version Packages rewrite the ranges to ^2.2.3 once shared/core/bar@2.2.3 ([#59](https://github.com/eiei114/pi-sub/issues/59)) are published.

## 2.0.3

### Patch Changes

- [#56](https://github.com/eiei114/pi-sub/pull/56) [`ddc685b`](https://github.com/eiei114/pi-sub/commit/ddc685b5d813d119ee1e75c92602c36972a40e0d) Thanks [@eiei114](https://github.com/eiei114)! - Keep usage percent visible with top priority on narrow terminals. Narrow widths now degrade in priority order (percent first, dividers and provider chrome last) using ASCII-only minimal text so macOS and Windows render identically. Lines hide only when even the first window percent cannot fit.

- Updated dependencies []:
  - @eiei114/pi-sub-core@2.2.2
  - @eiei114/pi-sub-shared@2.2.2

## 2.0.2

### Patch Changes

- [#24](https://github.com/eiei114/pi-sub/pull/24) [`c761eff`](https://github.com/eiei114/pi-sub/commit/c761eff51c4b90636ba974b10b08ea9398bb06bc) Thanks [@eiei114](https://github.com/eiei114)! - Batch patch release to verify Discord release webhook delivery.

- Updated dependencies [[`c761eff`](https://github.com/eiei114/pi-sub/commit/c761eff51c4b90636ba974b10b08ea9398bb06bc)]:
  - @eiei114/pi-sub-core@2.0.2
  - @eiei114/pi-sub-shared@2.0.2

## 2.0.1

### Patch Changes

- Publish the missed patch release after reconciling public workspace packages with the managed npm inventory.

- Updated dependencies []:
  - @eiei114/pi-sub-core@2.0.1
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

- Updated dependencies [[`83da803`](https://github.com/eiei114/pi-sub/commit/83da80316b41cb48f3616bc1353e11c3564c1f3e)]:
  - @eiei114/pi-sub-core@2.0.0
  - @eiei114/pi-sub-shared@2.0.0

## 1.5.0

### Minor Changes

- [#56](https://github.com/marckrenn/pi-sub/pull/56) [`864cc1b`](https://github.com/marckrenn/pi-sub/commit/864cc1bbc91897d934c0545a29f508862231963c) - Prioritize usage windows that match the active model before emitting `sub-core:update-current`, so compact status clients show the correct quota windows (including Codex Spark and Antigravity model-specific windows).

  Also make settings list navigation compatible with both old and new `@mariozechner/pi-tui` keybinding APIs, preventing crashes in submenus on older Pi runtimes where `getEditorKeybindings()` is unavailable.

  Thanks [@dnouri](https://github.com/dnouri) for [#54](https://github.com/marckrenn/pi-sub/pull/54).

### Patch Changes

- Updated dependencies [[`864cc1b`](https://github.com/marckrenn/pi-sub/commit/864cc1bbc91897d934c0545a29f508862231963c)]:
  - @marckrenn/pi-sub-core@1.5.0
  - @marckrenn/pi-sub-shared@1.5.0

## 1.4.0

### Minor Changes

- [#49](https://github.com/marckrenn/pi-sub/pull/49) [`8723b10`](https://github.com/marckrenn/pi-sub/commit/8723b10a240e1bf4e2ee20703c4b81f6968c44ae) Thanks [@marckrenn](https://github.com/marckrenn)! - Add `@marckrenn/pi-sub-status`, a compact status-line client that renders `sub-core` usage updates via `ctx.ui.setStatus(...)`.

  Thanks [@dnouri](https://github.com/dnouri) for PR [#48](https://github.com/marckrenn/pi-sub/pull/48).

### Patch Changes

- Updated dependencies []:
  - @marckrenn/pi-sub-core@1.3.1
  - @marckrenn/pi-sub-shared@1.3.1

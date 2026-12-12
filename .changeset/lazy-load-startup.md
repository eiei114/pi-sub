---
"@eiei114/pi-sub-core": patch
"@eiei114/pi-sub-bar": patch
---

Lazy-load provider implementations, settings UI modules, and on-demand usage modules at runtime instead of eagerly importing all 17 providers and TUI settings screens during extension startup. Cuts `sub-core` and `sub-bar` startup import time significantly with no change to public commands, tools, or event contracts.

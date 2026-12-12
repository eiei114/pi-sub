---
"@eiei114/pi-sub-core": patch
"@eiei114/pi-sub-bar": patch
---

Watch parent directories with `fs.watch` and remove unconditional 2 s / 5 s `setInterval` file pollers in `sub-core` and `sub-bar`, falling back to polling only if `fs.watch` fails or emits an error. Also replace 10 s `sub-core` refresh polling loops with exact-delay `setTimeout` timers, attach `error` listeners to file watchers, and clean up `sub-bar`'s settings watcher and timers on `session_shutdown`.

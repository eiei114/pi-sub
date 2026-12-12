---
"@eiei114/pi-sub-core": patch
"@eiei114/pi-sub-bar": patch
---

Watch parent directories with `fs.watch` and remove unconditional 2 s / 5 s `setInterval` file pollers in `sub-core` and `sub-bar`, falling back to polling only if `fs.watch` fails, emits an error, or the watched directory is removed or replaced. Also replace 10 s `sub-core` refresh polling loops with exact-delay `setTimeout` timers, attach `error` listeners to file watchers, and clean up `sub-bar`'s settings watcher and timers on `session_shutdown`.

On file systems where `fs.watch` attaches but does not report changes made by other processes (some network shares, WSL `/mnt/c`, FUSE or container mounts), or when a parent of the agent directory is moved and recreated while Pi runs, settings and cache changes from other Pi sessions are no longer picked up until the next own refresh or restart.

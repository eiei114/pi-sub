---
"@eiei114/pi-sub-status": patch
---

Measure the compact status-line width budget in terminal display columns instead of code points, using `visibleWidth` from the `@earendil-works/pi-tui` peer. Full-width CJK labels now degrade instead of overflowing the terminal, and combining marks or ZWJ emoji sequences no longer force an unnecessary degrade. ASCII outputs, percent top priority, and the empty-string hide behavior are unchanged.
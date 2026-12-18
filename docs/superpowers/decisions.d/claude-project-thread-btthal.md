## 2026-12-18 (the boot ceiling takes the translated notices and the language setting) — [LOOP]

D+1. **The `index` ceiling rises 1,980 B to 672,131 B** (`frontend/scripts/ci/bundle-budget.mjs`). The notice keys in
   both dictionaries (item 816), the Settings language row with its saved locale (item 815) and a chest's owed drop
   (item 814) load at boot, and `prepare` measured the merged branch at 672,093 B. A raise, not a cut: the strings are
   what a Chinese player reads on the first toast, so they cannot wait for a lazy chunk. **Reflection:** `prepare`'s
   build (item 799) caught the overrun before any push, as it was built to; the cost was a held lock while the raise
   was written. A lane that adds boot strings runs `npm run build` and the budget before it queues.

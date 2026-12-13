## 2026-12-13 (V2: a registry row's title, caught on the commit) — [LOOP]

D+1. **The commit tier checks the registry's schema.** #124's prepared sha 6a923a08 went red in `unit · lint · knip ·
build`: the row item 616 opened (REVIEW:v2:authored-feedback-grammar-live) had a 192-character title, over the
schema's 160 (S11), and `tests/scripts/registry-harvest.test.js` failed 18 tests on it. The title is cut to 105
characters with the list of bodies moved to the row's note. RSI: the commit ran `vitest related`, which selects tests
by what imports a staged file, and no test imports `memory/registry.jsonl`, so a staged row was checked by nothing
before CI. Process fix: `ci/pipeline.sh --tier=commit` now runs `registry-harvest.mjs --check` (0.2 s), and the gate
table says what it stops.

## 2026-12-13 (V2: the feedback-grammar spec after the model swaps) — [LOOP]

D+1. **The feedback-grammar spec stages its mob as the box body.** #124's prepared sha 27c94b6a went red
on `tests/e2e/feedback-grammar.spec.js` in the required e2e shard (and under WebGPU): the zombie and the boar now draw
the authored Husk and Boar models, so the spec's reads of the box look's hulls and rims found 2 toon parts, not 6. The
spec is about the box look, which still ships (the spider, the skitterling, hybrids, allies), so it keeps reading the
box: a DEV hook, `boxBody`, gives the staged mob its own type's body size, which keeps the box (characterModels.js
draws no model for a mob with a body size of its own). Whether the authored bodies obey the same grammar live is a
registry row (REVIEW:v2:authored-feedback-grammar-live). RSI: the model swaps were checked by unit tests and a build,
and no local check ran the e2e that stages those types. Process fix: a commit that changes which body a mob type
draws also runs `grep -ln "'<type>'" frontend/tests/e2e` and reads each hit that reads the body's materials or pixels
(stated in `.claude/rules/game-code.md`).

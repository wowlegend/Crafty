## 2026-12-13 (WebGPU: place-clear-of-player closes) — [KEVIN] "Look into place-clear"

D+1. **place-clear-of-player.spec.js stays as it is, and `REVIEW:webgpu-step4:melee-light-place` closes on its own
     criterion: main's WebGPU runs 48202035922 (48be8807) and 49102514940 (bc5386ac) both passed it first try.** Its
     one failure since, PR #115's run 48296479845 (shard 6/8, 3 of 3 at 300 s), was a runner where the whole shard ran
     about 2x slower than main's and frames came 3 to 15 s apart. A fix was tried and reverted: the walk's keyup
     dispatched in the page in the frame the walk ends, on the theory that Playwright's keyup landing a round trip
     late added frames of a 14 m/s walk. The no-retry diagnostic (run 49104904241) passed it in shard 6/8 3 of 3 (rep 2
     failed only on melee-string's dodge window, untouched) and alone 2 of 3, and the mutant (the stuck-in-rock watch never freeing the player) went red on its own verdict;
     but walks still ended 6 to 14 m off held for 1 or 2 frames, as before, because the overshoot is one long frame's
     step, not the key's lag. The alone failure hung in `page.evaluate(armClick)` mid-burst with frames 10 to 18 s
     apart: the page's main thread was not answering, which is `REVIEW:w2d:ci-page-stalls`, not this spec. Process:
     `.claude/rules/gates-and-probes.md` point 7, a flake fix lands only if its diagnostic moved the number it claims
     to move. Main's WebGPU run 49102514940 was green in all 8 shards, retrying quest-text:54, light-pool:30,
     light-script:198, forge:164 and ember:239; those are the next lane, `REVIEW:webgpu-step4:retried`.
     Reflection: the first push of this PR failed `doc-currency` on CLAUDE.md's byte ceiling, and a sibling session had
     landed item 595 meanwhile; `node frontend/scripts/ci/doc-currency.mjs` runs without node_modules, so it runs
     before any push that touches CLAUDE.md; item numbers now come at landing (`land.mjs`),
     though registry-harvest's S5 still refuses `item D+n` in a `closedBy`, so this row closes on `PR #118`.

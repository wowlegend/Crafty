## 2026-12-17 (Landing World W1+W2: a pause test's race, and prepare learns two merge lessons)

D+1. **pause-freezes-world stages its chaser 12 m out, and names a mob that arrived before the pause.** #126 went red
     3 of 3 on WebGL shard 6: after the ESC resume the zombie "never moved again". It had nothing to chase: staged 5 m
     off, it covered that in about 2.5 s at its chase speed, and on a runner drawing 3 to 4 frames a second the pause
     took that long to land, so the first hold caught it 0.013 m from the player. Main passed with the same race
     (0.76 and 0.99 m left at its pause). The zombie now spawns on the first of 16 spots on a 12 m ring that the
     spawner takes (12 m due east was refused: not open ground) with ground within 1 m of the player's, inside its
     20 m aggro range; the first hold then found it 9 to 10 m out, and both pause cases passed first try. A mob within
     0.5 m at the first pause is a SETUP failure, not a frozen world.

D+2. **`land.mjs prepare` collapses a registry row the merge of main left twice, and a DECISIONS conflict says how to
     unfold.** Reflection on landing #126: two of its merges from main came out with repeated registry ids (the union
     merge in `.gitattributes`), and CI's registry-harvest refused each, costing a full CI run before
     `registry-dedupe.mjs` was run by hand. Twice more, #126 released the lock after a prepare had folded its fragment,
     main took those item numbers meanwhile, and the next merge conflicted in DECISIONS.md; the way out was a revert of
     the fold commit, then prepare again. Process fix in this PR: prepare runs the dedupe after the merge (and stops on
     a repeat it cannot settle), and its conflict message names the revert when DECISIONS.md is among the conflicts
     (`conflictAdvice`, tests/scripts/land.test.js).

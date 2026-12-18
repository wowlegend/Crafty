## 2026-12-18 (World W2: the far land faced the ground) — [LOOP]

D+1. **The far land is wound to face the sky.** Every coast frame since the far field landed (PR #125's cube-era
frames, #132, #140 and this PR's first run) showed the sea past the ocean plane's 110 m edge as one flat colour,
exactly the sky's horizon colour by day and by night, while grey land shapes drew beyond it and far rivers stood as
dark ribbons between hills. The cause was the ring's triangle winding: `farFieldIndex` wound every triangle facing
the ground, and the material culls back faces, so from any height above the ring only the triangles whose screen
winding flips drew, the far slopes of hills and the far walls of river trenches. At the coast pose every far-sea
triangle on screen was a back face (3489 of 3489). The ring now faces the sky and its skirt keeps facing the ring's
centre; `farFieldIndex` builds the skirt band and `FarField` draws the index it returns. `tests/gates/far-field-gates.test.js`
holds the facing by geometry and by projecting the far sea through the coast camera; four mutants go red. Registry
`REVIEW:world-w2:far-sea-white` closes when this PR's re-shot coast and wild-vista frames show blue far water, and
`REVIEW:world-w2:far-river-ribbons` is judged on the same frames.

Reflection: the far field had gates for where it sits, what colour it is, its cost and its rebuild, all of them
reading numbers, and none asked whether a camera could see it. The comment above the index said "CCW seen from
above", and nobody checked the claim, because the hills it did draw looked like a hazy far field. The haze tuning in
items 763 to 765 was judged on that half-drawn field, so the next frames recheck it. Process fix, in this PR: any
mesh built from an index gets a facing test through a real camera pose, and the far field's is the first.

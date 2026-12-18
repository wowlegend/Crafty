## 2026-12-18 (World W2: the wild lands on real-GPU frames) — [LOOP]

D+1. **The real-GPU look run shoots three places past the home valley, each held to what it shows.** Every lookbook
place stood within 120 m of the Hearth, so the wild lands, the rivers, the far landmarks and the smooth ground's
hollows had never been seen on a real GPU (REVIEW:world-w1:eye-frames, REVIEW:world-w2:smooth-ao-frame). The new
`wild` set (`scripts/visual/_lookbook.mjs WILD_PLACES`) pins the camera, as the hero set does, above a river 2.4 km
east looking down it toward the coast, on a snow peak looking 1.65 km across the wild lands at a great landmark, and
in a jungle gully looking up at its 100 m head wall, at the programme's four times, after the look point's ground has
streamed in. The places were found by searching the generator on seed 12345; `tests/gates/lookbook-wild-gates.test.js`
holds each to its subject (river water under most of the sight line, a great landmark at the look point inside the
far field's full reach, a head wall 40 m and more over the floor with walls round it, every camera clear of its
ground), so a world change that moves the subject fails there and not in a frame nobody reads; five mutants go red.
`look.yml` shoots the set under both renderers. New frames have no baseline, so the judge flags only defects on them
until main has its own (look-judge pairs by file name). This is an instrument; the eye-frames row closes when the
frames have been read.

Reflection: the look run already had a real GPU on every PR; what kept the wild lands off it was a shot list written
before they existed. The fix is structural: a place is fixed ground plus a gate that says what it must show, so the
list can grow with the world without each new place being trusted by eye.

D+2. **What smooth ground costs to build is held as a ratio to cubes, not in milliseconds.** `tests/world/
smooth-mesh-cost.test.js` drives the terrain worker over the same 16 wild chunks under each ground, five interleaved
rounds in one process, and compares the best of each: a slow or loaded runner slows both paths, so the ratio moves far
less than a millisecond ceiling would. Measured 1.66 to 1.71 (smooth about 14.3 ms a chunk in that harness, cubes
about 8.5); the ceiling is 2.1. Timing the parts showed the surface mesher is only about 2.5 ms of the smooth path, and
the rest is the columns and the field with their apron, so a mesher run twice reads about 2.0 and stays under; three
times reads 2.2 to 2.3 and goes red. The gate is for a smooth path grown by about a third of the cube path's cost.
Closes REVIEW:world-w2:bench-gate.

D+3. **The look workflow's sets are held to the list the lookbook checks against.** The PR that added the wild set
passed `--sets eye,hero,wild` in `look.yml` but left `wild` off the lookbook's own list of known sets, so the
real-GPU run refused it (exit 3) twenty minutes in. The list moves to `_lookbook.mjs LOOKBOOK_SETS`, and
`tests/scripts/look-workflow-sets.test.js` reads every lookbook run in `look.yml` and fails on a set outside it; a list
without `wild` goes red. Reflection: a script whose only driver is a macOS runner a session cannot reach was changed
without being run once; the arguments it is given are now checked where a session can run them.

D+4. **A river valley ends where the land meets it, not in a wall.** The first real-GPU wild-hollow frame looked up a
gully at a dark cliff over 100 m tall. It was not rock: `riverCut` carved each river's valley as wide as the land
above the bed asked for, but `riverAt` stops reading a river past its reach, so where a valley ran wider than the
reach the cut ended in a vertical face down to the bed. A scan of an 8 km square at 4 m found 343 steps of 8 m or
more, up to 126 m. `riverAt` now returns the reach in the river's own distance units, and the valley is capped at
`RIVER_VALLEY_SHARE` (0.9) of it, so a mountain river runs in a gorge whose walls steepen inside the read band instead
of past it. The same scan finds 4 steps of 8 to 12 m, at noise saddles. `tests/world/rivers.test.js` holds every edge
where one column reads a river and its neighbour does not to a face of 0.5 m at most; an unbounded valley and a cap
of 1.05 both go red. The wild-hollow place moves to a dry jungle gully (mouth 72 m, head wall 130 m) so the frame
shows a hollow, not a river bed.

Reflection: the wall was in every river since the rivers landed, and every gate passed because each gate read one
column at a time. A field built from per-column reads is only as smooth as its worst neighbouring pair, so the new
gate reads pairs.

D+5. **Steep smooth ground is a slope, not a staircase.** On the frames, hillsides past about 2:1 drew as terraces.
The smooth mesher contours the field `H - (y + 0.5)`, which is a true distance only on flat ground: on a slope of
gradient g it grows g times faster across than up, so the contour snaps toward the voxel rows. The field is now
scaled by `1/sqrt(1 + |grad H|^2)` (`smoothMesher.js fieldScale`), each axis taking the steeper of its two sides so a
cliff edge is not halved, and `smoothChunk.js` reads the ground one column past the apron so a chunk's rim columns
scale the same as its neighbour's. On the same terrain the vertical error of the drawn surface against the height
field fell from 0.38 m to 0.03 m on slopes over 4 and from 0.12 m to 0.03 m on slopes 2 to 4. The occlusion plane now
uses the full normal. Gates: a steep-hillside case in `smooth-mesher-gates` (normal-distance error under 0.02 m), and
shared rim columns equal across chunk pairs in `smoothChunk.test.js`; a plain height field, a central-difference
slope, a vertical occlusion plane, a clamped rim and a scale that corrects a quarter of the slope all go red (the
hillside bound is 0.02 m; on a plane the field is exact to 0.0004 m).

Reflection: the staircase was visible only from eye level on a real GPU; every unit gate sampled the surface at
column centres, where the error is smallest. The gate now measures distance along the normal on steep ground.

D+6. **The haze leaves the far land its own colour.** The wild-vista frame washed everything past a few hundred metres
to white: the aerial haze still ramped for the old 500 m world (55% by 165 m), and the day's exp2 fog sat on top
through the height-fog patch, leaving about 14% of the land's own colour at 1.65 km and 8% at 2.4 km, so the great
landmarks read as fog. The haze now ramps over 40 to 400 m to 40% (68% toward the horizon), and the sunrise, day and
sunset fog densities are halved; night, pre-dawn and dusk keep theirs. Own colour left: about 89% at 165 m, 57% at
600 m, 33% at 1.65 km, 20% at 2.4 km. `tests/render/far-land-colour.test.js` runs the haze and the fog with its height
term, transcribed from the shaders they generate, and holds high land by sunrise, day and sunset to at least 80% of
its own colour at 165 m, 25% at 1.65 km and 15% at the landmarks' far reach, and at most 30% there so distance still
reads; the old ramp, the old haze share, the old day fog, no height thinning and no deep haze each go red.

Reflection: the haze constants were sized when the world ended at 500 m, and nothing re-read them when the horizon
went to 2.6 km, because every gate on them asked about colour and none about distance. The new gate reads the far
reach from the landmark field, so the next time the world's reach moves, the haze is held to it.

## 2026-12-18 (World W2: the far land faced the ground) — [LOOP]

D+7. **The far land is wound to face the sky.** Every coast frame since the far field landed (PR #125's cube-era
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
the item above was judged on that half-drawn field, so the next frames recheck it. Process fix, in this PR: any
mesh built from an index gets a facing test through a real camera pose, and the far field's is the first.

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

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

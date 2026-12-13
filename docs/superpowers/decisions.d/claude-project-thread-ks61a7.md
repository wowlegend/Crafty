## 2026-12-13 (WebGPU: the specs main passed only on retry) — [KEVIN] "keep going on everything for Crafty autonomously"; "Go in that order"

D+1. **forge.spec.js, quest-text.spec.js and the DEV `readGreyCard` hook (light-script) wait in drawn frames or read
     the body, and light-pool.spec.js logs what moved its program count; nothing a player sees changed.** Main's WebGPU
     run 49102514940 was green in all 8 shards with five specs passing only on retry. forge read Mara's distance from
     the camera, a frame's step behind the body, and settled 4.01 m past her after reading 0.6 m; its walk is now judged
     from the body's `nextTranslation()`, and in the no-retry diagnostic (run 49110687690) the settled distance matched
     the read within 0.02 m in 3 of 3 (0.56, 3.05, 2.26 m). quest-text's 1-HP zombie could stand on any floor 2.5 m out,
     metres below the swing's reach; its first three sweeps now take ground within a metre of the feet, the click's
     reach is logged, and the kill is read in the page for 20 s AND 30 drawn frames: 3 of 3, and a mutant aiming the
     click away went red on "the click did not kill". `readGreyCard` rejected after 20 s with 2 of its 3 frames; it now
     gives up after 20 s AND 10 page ticks: 2 of 3, the third reaching both grey cards and then timing out at 7.2 min
     against 3.0 and 3.1 min (`REVIEW:w2d:ci-page-stalls`). light-pool passed 3 of 3; in one, the program count rose
     75 to 79 for three rounds with the same mobs, chests and 5 point lights, then fell back. three r187's LightsNode
     keys lights by id and castShadow only, so the pool's intensity-0 parking does not re-link; the source of the 4 is
     open as `REVIEW:webgpu:light-pool-program-drift`. ember:239 is a page stall (frames 6.9 s apart).
     Reflection: point 7 of gates-and-probes held up. Each fix named its number before the run (settled against read,
     the click's reach, frames before rejecting), which is how light-pool's logging turned a red count into a lead.

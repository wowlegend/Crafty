## 2026-12-13 (World W1: the wild lands and the far horizon) — [KEVIN] "the whole world / terrain should be made a lot more immersive, expansive and never-ending, like a real world like Zelda"; "Smooth land"

D+1. **Past the home valley the world rises into mountain ranges; inside it nothing moved.** Measured first on seed
     12345: the world already streamed without end, but a 4 km square stood at p50 48 and topped out at 69, so from
     anywhere the horizon was the same low plain. `world/heightAt.js` adds a wild-land term that is exactly 0 within
     500 m of the Hearth and 150 m of the Blight Heart and full by 1000 m / 360 m: inland massifs of ridged
     multifractal ranges (to about y 200) and rolling foothills everywhere in the wild. Same square after: p50 57,
     p99 156, max 201. This narrows S4 ("tame the world Kevin called very mountainous", world-purpose plan) to the
     home valley rather than dropping it: the plain he walks first is the one he asked for, and the mountains are
     something to walk to. `tests/world/worldShape.test.js` holds both. Cost: wild columns sample at about 1.6 µs
     against 0.35 µs in the valley (node, desktop). Old saves keep their edits; an edit placed more than 500 m out
     now meets new ground and may float or sit buried (registry `REVIEW:world-w1:old-saves-wild-edits`).

D+2. **One column function, with altitude lines, for the worker and everything that samples the world.**
     `world/columnSurface.js` holds a column's height, biome, beach and the new lines: bare stone above about 104,
     snow over stone (in the snow biome) above about 136, nothing grows above about 96, each wandering ±7 m with the
     height noise. The worker fills voxels from it and `climate.surfaceBlockAt` (footsteps, ambience, the far field)
     reads it, so the near ground and the horizon cannot disagree about a snow line. Caves stop at y 72 so a range is
     not a hollow shell.

D+3. **The world is seen to 2.6 km.** A second, coarser far-field ring (56 x 224) runs from just inside the near
     ring to 2600 m, re-centred on a 256 m grid; both rings rebuild a few rows a frame into back buffers and publish
     whole, so no re-centre lands in one frame. The horizon ring discards inside the near ring's disk, whose outer
     edge carries a 40 m skirt; `horizonInnerRadius` is the exact worst case for the nested grids. Aerial haze is
     unchanged nearer than 165 m and deepens to 82% by 2.6 km; day fog thinned from 0.0025 to 0.0009 (each key about
     2.7x), and the camera's far plane went from 500 to 3000 m. Eye-level frames on a real GPU are still owed
     (`REVIEW:world-w1:eye-frames`): this session had no browser, and judged the shapes from CPU-rendered vistas only.

D+4. **Next is Kevin's pick, smooth land.** Asked to choose between blocky land with mountains and smooth land, he
     chose "Smooth land": smooth, Zelda-like ground he can still dig and shape, with blocks only for what players
     build. That is a new ground mesher and collider, not a texture change, and it is `LANE:world-w2`'s first row.
     **Reflection:** this lane spent its first hour on a browser that could not be installed here; the next world
     session should start from CPU probes kept in the repo (`REVIEW:world-w1:cpu-vista-tool`) and leave the look
     verdict to the real-GPU lookbook, instead of rebuilding throwaway scripts.

D+5. **The far horizon is its own chunk.** W1 put 2.7 KB of app code at boot over the `index` ceiling (the far
     field's second ring and its time-slicing, and the wilder height formula the store's shared chunk carries). The
     ceiling is never raised, and main sat 0.2 KB under it, so the bytes had to leave boot: `world/FarFieldSlot.jsx`
     mounts `FarField` through `React.lazy` behind the panels' boundary, with the windup chevrons' bounded retries.
     The horizon draws nothing needed before the near chunks exist, and its 6.4 KB chunk is precached. Boot app code
     measured 648.3 KB of 651.7 KB, 3.2 KB under, which also returns room to the lanes queued behind. The bundle
     budget now holds the far field's mesh name, `far-field`, out of the boot set (seen red with a static import
     added back). **Reflection:** this lane measured CPU and GPU cost but never ran the bundle budget before pushing;
     `npm run build` passed and only CI's fast tier read the ceiling. The process fix is a row
     (`REVIEW:world-w1:prepush-bundle-budget`): the pre-push hook runs the bundle budget when `frontend/src` changed,
     so a lane meets its ceiling before its queue turn.

D+6. **Natural ground meshes smooth, behind `?ground=smooth`; placed blocks stay cubes.** The worker keeps a
     ground bitmask per chunk (which cells are natural ground, not player-built), and a naive surface-nets mesher
     (`world/smoothMesher.js`) draws those cells as one smooth surface whose height is clamped inside each column's
     top cell (from top+0.5 to top+1.5), so it never floats over air or sinks into a dug hole. Everything else
     (placed blocks, trunks, ores the player exposes) keeps the greedy cube mesher, and both feed one Rapier trimesh.
     Neighbour chunks' edges are read from the worker's own prefetched columns, not a synthetic guess, so seams
     close. The vertex colour's blue channel marks smooth vertices, so the material paints them by triplanar
     projection (turf on flats, earth on slopes) and turns off the cube-only de-tiling, tint and ore glow there.
     Measured on seed 12345: generate + mesh 13.6 ms per chunk smooth against 8.9 ms cubes, a remesh after a dig
     5.3 ms against 4.6 ms, and 3,140 vertices against 8,853. It ships behind the flag until real-GPU frames and
     the e2e suite run with it on (`REVIEW:world-w2:default-on`). The mesher rides in the worker, but the hit and
     paint code is at boot: app code at boot measured 651.3 KB of the 651.7 KB ceiling, so the next boot addition
     has to move something out first.

D+7. **The game reads the smooth ground, not the cubes under it.** Three places assumed the ground was a cube
     top. Grass blades now stand on the smooth height where they are drawn (worst 10.8 cm off over 126 blades,
     typically under 3 cm) and vanish from a column the player has dug. Mining and placing aim at the cell the ray
     meant: on smooth ground 60 of 143 hits picked the air cell above the ground; `world/smoothHit.js` steps to the
     natural top unless an edit says otherwise, and cube faces keep their exact rule. The far field stands on the
     same continuous ground height (`climate.surfaceBlockAt` returns `groundY`), so the near ring meets it.
     Mobs needed nothing: their floor probes already read the collider.

D+8. **Smooth land walks at least as freely as the cubes.** A KCC gate walks 25 starts in 8 directions for 2 s on
     a 5x5-chunk patch, cubes and smooth: in the larger sample 145 of 392 walks stalled on cubes and 55 on smooth
     (the cube steps were the stalls). About 12% of the smooth area is steeper than the controller's 45 degree
     climb, and the walk gate shows it does not trap the player; a climb limit mutant survives for that reason.

D+9. **Reflection.** PR #126's second CI failure was a registry row whose `area` was not a real one, which this
     lane had first read as the shallow clone's harvest noise. Only the "not an ancestor" check is clone noise; a
     registry-harvest failure is otherwise a real defect. The process fix rides in this PR: the registry rule
     (`.claude/rules/registry.md`) now says so beside the area list, and every W2 row below was checked with the
     harvest gate before the push.
     A second miss came after the push: every W2 gate ran with smooth ground on, and none checked that cube ground was
     unchanged, so the smooth hit rule ran with the flag off and moved the e2e harness's centre-of-cell placements up a
     cell (mob-floor and ore-glow went red in CI). The fix gates the rule on the page's ground with a cube-ground gate
     beside it; the process rule from it: a flag-gated behaviour gets a flag-off gate in the same unit.

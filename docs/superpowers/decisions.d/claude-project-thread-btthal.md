## 2026-12-18 (REVIEW:w3b:row25-callers-unit-blind: the slam reaches the dragon in node) — [LOOP]

D+1. **The slam's step is `applySlam`, and a gate slams beside the dragon** (`game/hurl.js`, `world/HurlSystem.jsx`).
   The slam read the dragon through bossTargets inline in the frame loop, so a slam that read the mobs alone left the
   unit suite green. The whole step moves to a pure function that reads bossTargets itself, and `slam-dragon-gates`
   hits a fighting dragon at its body's edge and misses one that is not fighting (mutation-proven). The row stays
   open for the squad, zone and burn mutants, which only the browser reaches. **Reflection:** a caller that reads a
   shared target list inline is a seam no unit test crosses; moving the read inside the pure step is what made it
   testable, the pattern for the three systems left.
D+2. **The zones and the squad read the dragon through their pure steps too** (`game/elementZones.js`
   `tickZoneEffects`, `game/squadAI.js` `squadOrders`). Same seam as D+1: each frame loop read bossTargets inline, so a
   caller that read the mobs alone, or dropped `groundOnly`, stayed green. `dragon-reach-gates` now burns a grounded
   dragon and spares one in the air, and has an ally strike it only on the ground (mutation-proven). The spell's burn
   and the creature skills' caller remain on the row.
D+3. **The ground-cost gate reads thread CPU time and the median of 9 paired rounds** (`tests/world/
   smooth-mesh-cost.test.js`, the world thread's gate; its 2.1 ceiling is unchanged). Wall-clock best-of-5 read 2.14
   and 2.20 on CI unit runs and blocked #146: on a busy runner the wall clock counts the wait for a core, which the
   longer smooth path pays more of (1.9 to 2.7 on a 4-core box under six spinning loops). Thread CPU time with each
   round's two paths paired over the same chunks read 1.61 to 1.73 idle and 1.59 to 1.73 under the same load, and a
   mesher run three times over still goes red. **Reflection:** a timing gate in a parallel suite measures the
   scheduler unless it reads the thread's own clock; `process.threadCpuUsage` (Node 24) is the default for any
   new cost gate here.

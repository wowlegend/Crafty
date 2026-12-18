## 2026-12-18 (REVIEW:w3b:row25-callers-unit-blind: the slam reaches the dragon in node) — [LOOP]

D+1. **The slam's step is `applySlam`, and a gate slams beside the dragon** (`game/hurl.js`, `world/HurlSystem.jsx`).
   The slam read the dragon through bossTargets inline in the frame loop, so a slam that read the mobs alone left the
   unit suite green. The whole step moves to a pure function that reads bossTargets itself, and `slam-dragon-gates`
   hits a fighting dragon at its body's edge and misses one that is not fighting (mutation-proven). The row stays
   open for the squad, zone and burn mutants, which only the browser reaches. **Reflection:** a caller that reads a
   shared target list inline is a seam no unit test crosses; moving the read inside the pure step is what made it
   testable, the pattern for the three systems left.

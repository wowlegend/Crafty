## 2026-12-20 (the trees drawn are the trees that show) — [LOOP]

D+1. **Each tree kind draws only the trees the view can see or whose shadow falls into it** (frontend/src/render/
treeField.js cullKind, TreeField.jsx drawKind, shadowSchedule.js markShadowCastersChanged). The night-one thread's
frame readout (#148) showed a CI world frame at about 440k triangles with the main thread 80 to 99% busy, and every
tree drawn: each kind was one instanced draw of every loaded tree in every direction, frustum culling off because
three tests the whole mesh as one sphere, and the same draw again in the sun's shadow pass. Now each frame the camera
or the key light moved, each kind copies out the trees whose sphere, stretched along its own shadow on the ground away
from the key light (at most TREE_SHADOW_REACH, 32 m), meets the view. On a forest over the low tier's loaded square that
is 35% of the trees at noon and 38% looking into a morning sun, and 57% looking away from it, where the trees behind
the player shade the view; every tree that shows or shades the view is drawn (tests/render/treeField.test.js, three
mutants red). Pixels are unchanged except a shadow longer than 32 m, at dawn or dusk, can stop at the screen's edge. A
change of the drawn set asks the sun's shadow for a render on the throttled dynamic path, so a tree turned into view
casts within 33 ms. Reflection: the cost lead came from another thread's measurement, not this one's; a frame-cost cut
now starts from a run's `[e2e-frame]` lines (.claude/rules/game-code.md, Frame cost).

# 2026-12-23: a crowd's bones are placed in one pass

With 24 monsters about, a third of the script time of a frame went on where their bones are, not on how they move: three walks every bone
as an object once a frame (two matrices, an Euler angle kept in step), the loose parts asked for the whole walk again, each of them asked
for its parents' turns once more, and the skin multiplied it all by the binds.

`src/render/flatBones.ts` keeps one body's bones in one array: one pass from the hips out places each, swings the loose ones on the way and
writes the skin's matrices in the body's own space. Monsters, neighbours and pets are drawn this way; the hero's hands hold things, so the
hero still hangs on three's walk.

- Measured on a server's processor, 40 bodies: 0.79 ms a frame before, 0.34 after. In the running game, 24 monsters with the drawing off:
  2.3 ms of a frame before, 0.9 after (a development build, 2.3 GHz; an M1 is faster).
- A bone's `matrixWorld` is stale between asks. `getWorldPosition` and its like still tell the truth, since they work it out from the turns; a
  loose bone is then where its clip has it. What rides on a bone asks `worldOf`.
- A skin hung on such a skeleton is bound detached (`FlatBones.wear`): its matrices are in its own space, so a body that only moves costs nothing.
- A body that neither the picture nor a shadow has shown for four frames takes every third frame's step, as one far away does.
- `flatBones.test.js` holds it to what three and `springBones.ts` give, bone by bone.

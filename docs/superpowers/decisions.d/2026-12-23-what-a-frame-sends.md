# What a frame sends to the graphics card

A profile of the game with its draw submission stubbed out shows what a frame costs in JavaScript on any machine, a cloud one
included. On a crowded night (20 hostiles, high) it was 25 ms there, most of it three's renderer.

**One upload a pass** (`render/uniformArena.js`). three r188 gives every drawn object its own uniform buffer and its own
`writeBuffer`: 1,180 calls a frame. They are slices of shared pages now, and each changed page goes up once before a submit.
Every draw reads what it read before, because a write always lands before the next submit.

**No `DynamicDrawUsage`** (a lint rule says so). To WebGL it is a hint. WebGPURenderer uploads such an attribute whole, every
frame, changed or not: 2.4 MB a frame of tree matrices and landmark boxes.

**The sun's cascades take turns** (`shadowSchedule.js cascadesDue`). All three drew in one frame, so a caster near the player
was drawn three times in it: 530 of 740 draws. Now a frame draws one, the nearest at 30 Hz, the others at 15 and 10. Given up:
a far mob's shadow moves in steps of up to a tenth of a second.

After: 14 to 18 ms, 340 draws, 0.7 MB.

Later the same day:

- **Characters share one skeleton.** A cloned character gave each of its meshes a skeleton of its own over the same bones, so
  the same joints were worked out and sent once a mesh. `render/cloneSkinned.js` joins them, and a tree of bones is
  `visible = false`: three walks what is visible looking for something to draw, and a bone never is.
- **Everything's place is worked out once a frame**, before the world's first render, not at the start of each (its opaque
  half, its transparent half, every shadow map).
- **The sky a weapon mirrors** is repainted eight rows a frame and a third as often: three filters each new one in a hundred
  small passes.
- **Sounds are synthesised in a worker** (`audio/voiceMaker.js`). A long bell held the page for a third of a second.
- **What is seen for the first time joins over a few frames** (`render/stagedDraws.ts`). three writes, compiles and links an
  object's shader inside its first draw, 40 to 90 ms for a new kind of thing. A frame spends 4 ms on such work, pipelines
  compile off the page, and the rest of the new things wait their turn, so one may appear a tenth of a second late. What has
  been drawn once is never held back.
- **The far land's rings get 1.5 ms a frame**, not ten rows whatever they cost.
- **Tried and left out: `useDeferredValue` round a mission's site.** Every other update of the scene starts a deferred mount
  again from nothing, geometry included, and in play there is always one: a site took seconds of work and never came.

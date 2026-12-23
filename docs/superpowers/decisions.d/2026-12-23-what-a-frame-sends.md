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

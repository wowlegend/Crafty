# One way of drawing (2026-12-24)

The game drew the world twice over: in three's WebGPURenderer for whoever has WebGPU, and in three's WebGLRenderer, with shaders, a post chain,
a sea, a far land and a meadow of its own, for the rest. Every look was written twice and most were seen by nobody: the browsers the game is
made for (Chrome and Edge 140, Safari 26, Firefox 147) draw the first, and the play tests, on machines with no graphics card, drew the second. So a
test could pass on a picture no player gets.

Kevin, that day: "Why do we still need to cater to old browser versions / old devices ? It's almost 2027".

- `WebGPURenderer` draws for everyone. Where there is no card for WebGPU it draws through three's own WebGL 2 backend, which needs no code of
  ours: Linux browsers, a machine with its graphics off, and the test machines. It is kept because it is free, and nothing is done for it.
- A material is imported where it is used. The two dozen slots by which the renderer's code put the node materials in the place of the plain ones
  are gone, and with them the plain ones, `postprocessing`, the old sea, the old far land and the old meadow.
- On that backend trees and what stands on the land draw as plain models (`render/quickDraws.ts` `drawsPieces`): the card-side culling they
  are drawn with elsewhere needs WebGPU, and a tree that stops you must be seen.
- What went with the old way and is not missed: `?renderer=webgpu` (it is always so); `?renderer=webgl` still asks for the WebGL 2 backend.

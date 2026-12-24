# One way of drawing (2026-12-24)

The game drew the world twice over: in three's WebGPURenderer for whoever has WebGPU, and in three's WebGLRenderer, with shaders, a post chain,
a sea, a far land and a meadow of its own, for the rest. Every look was written twice and most were seen by nobody: the browsers the game is
made for (Chrome and Edge 140, Safari 26, Firefox 147) draw the first, and the play tests, on machines with no graphics card, drew the second. So a
test could pass on a picture no player gets.

Kevin, that day: "Why do we still need to cater to old browser versions / old devices ? It's almost 2027".

- `WebGPURenderer` on a real card draws for everyone. Where a browser gives none, nothing of the world is mounted, and the page says what would
  help (`ui/NoCard.tsx`).
- three's own WebGL 2 backend was tried as the stand-in, since it asks no code of ours. It drew a broken world: shaders that do not link, buffers
  too small, then a page that hangs for minutes. Fixing it would be the second way of drawing again, so it is switched off
  (`webgpuRenderer.ts` `_getFallback`).
- A material is imported where it is used. The two dozen slots by which the renderer's code put the node materials in the place of the plain ones
  are gone, and with them the plain ones, `postprocessing`, the old sea, the old far land and the old meadow. `?renderer=` is gone too.
- The browser tests and the robot play on a card made of the processor (`tests/_support/softCard.js`): Chromium's own SwiftShader, through WebGPU.
  It draws a frame in seconds, and with its draws muted the game runs at fifty frames a second on a rented Linux machine, everything up to the draw
  the player's own: three's frame, every shader's text, every buffer's numbers. What is handed over waits in the page until something is really
  drawn (`tests/_support/noPicture.js`), or three robots on one machine spend their time waiting for one another's cards. An iPhone's Safari in a simulator has no WebGPU, so it is lent a card
  that draws nothing (`tests/_support/fakeCard.js`). Pictures are judged on a Mac's real card, and by `npm run draw`.
- three writes its shader functions' layouts as `{ x: 'float', y: 'float', return: 'float' }`, and V8 then keeps every `{ x, y, z }` in the game as
  one whose numbers are objects: 31 bytes for the collector at each write. The build puts `return` first (`vite.config.js` `plainPoints`).

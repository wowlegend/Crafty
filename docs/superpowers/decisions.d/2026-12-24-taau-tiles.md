# The picture is put together a tile at a time

The temporal filter (`render/steadyTaau.ts`) took 8 of a 44 ms frame at a laptop's full size, and 6 of 22 at medium. For each point
of the canvas it read nine colours and nine depths of the smaller shaded picture, nearly all of them what the points beside it had
just read. `render/taauTiles.ts` does the same arithmetic in a compute step, 16 by 16 points to a tile: a tile reads what lies under
it once. Drawn both ways from one input, the two agree to a few parts in a million.

- The drawn way stays: it stands in until the step is built (behind the title), and on three's WebGL backend, which has no compute.
- three draws a picture's inputs as that picture is drawn. A compute step is no picture, so it asks for them
  (`frame.updateBeforeNode`); without that it reads the last frame's.
- three gives a render target no storage use, so its pictures are made with the flag on (`writable`), again after a lost card.

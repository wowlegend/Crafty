# A draw is worked out once

On the Mac runner nine tenths of a frame is the page's own script, and in a crowded night over half of that was three
deciding, for each of some 400 draws, what it had decided the frame before. `render/quickDraws.ts` keeps what three found
for a draw on a card and draws from it until something it counted on changes; then that draw goes through three again. The
nodes' own update functions still run for each object, so materials need no change. Side by side in one page (software
renderer, crowded night, high): 12.8 ms of script in a frame's rendering became 9.1.

Things of one material that come in many shapes belong in one pool (`render/pieces.ts`): one mesh, one list of places, a
drawIndexed for each shape. The trees went first: some 130 draws and as many small uploads became 3 and 1, and rendering
7.7 ms. A material with `castsOnly` is skipped in the view: a mesh that is there for its shadow alone cost a draw that
folded every vertex to nothing.

Not taken: three's own render bundles. A bundle skips the calls that record a draw, which cost a tenth of what deciding it
did, and three still looks at every object in it.

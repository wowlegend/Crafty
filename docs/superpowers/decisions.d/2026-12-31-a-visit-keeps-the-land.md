# A visit keeps the land as its host has it (2026-12-31)

Since mountains are carved (24 December), a page that loads an old world gives it new mountains where nothing is in their way (`savedSeed` in
`world/worldMint.ts`). The page of somebody who comes into another's world loaded it by the same way. A server that led a world open to strangers drew
old seeds, so a page there made itself new mountains and the server did not: a third of the land up to 1500 m out was not the same, by up to 80 m.
Nobody had been let in yet.

- **`joinedSave` says `landKept`:** what an old world's land becomes is for its own page to decide, never a visitor's. That holds for friends' worlds as well.
- **A server draws its seeds as a page does** (`mintWorldSeed`): carved, and with a way to every mission. Some 50 ms, once in a world's life.

No check saw it, for two reasons. The players without a screen (`src/open/guest.ts`) took the seed from the server's word and never loaded the world, and
the real page in `see-open.mjs` stayed by the fire, where the land is the same under both. Now those players load as a page does (`open-ground.test.js`,
`crowd.mjs --check`), and the real page has to say what it cuts its ground from and comes back to stand on a mountain.

A fresh reader of that mend then held the server's own ground (`open/land.ts`) to what a page's worker makes, chunk by chunk, and found it half a metre low
and half a cell aside everywhere, the village's houses open to monsters, and the tall tower and the Rift's island missing. All four are mended, and
`tests/net/open-land.test.js` does the same comparison for a hundred odd chunks of two worlds. Left as it is: the deep rock's own caves and the dungeons' halls,
which only a pick opens, are rock to the server. Whoever digs into one there meets no monster in it.

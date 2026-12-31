# A visit keeps the land as its host has it (2026-12-31)

Since mountains are carved (24 December), a page that loads an old world gives it new mountains where nothing is in their way (`savedSeed` in
`world/worldMint.ts`). The page of somebody who comes into another's world loaded it by the same way. A server that led a world open to strangers drew
old seeds, so a page there made itself new mountains and the server did not: a third of the land up to 1500 m out was not the same, by up to 80 m.
Nobody had been let in yet.

- **`joinedSave` says `landKept`:** what an old world's land becomes is for its own page to decide, never a visitor's. That holds for friends' worlds as well.
- **A server draws its seeds as a page does** (`mintWorldSeed`): carved, and with a way to every mission. Some 50 ms, once in a world's life.

No check saw it, for two reasons. The players without a screen (`src/open/guest.ts`) took the seed from the server's word and never loaded the world, and
the real page in `see-open.mjs` stayed by the fire, where the land is the same under both. Now those players load as a page does, `crowd.mjs --check` compares the
ground out to 1500 m, and the real page has to say what it cuts its ground from and comes back to stand on a mountain.

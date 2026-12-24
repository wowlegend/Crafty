# A rush of visitors must not take the game offline (2026-12-24)

Vercel's free plan holds 100 GB and a million files asked for in a month, what its cache answers counted too, and past either the
whole site can be paused and stays so until somebody asks for it back (vercel.com/docs/limits/fair-use-guidelines, read today). A
visit asks for hundreds of files and some twenty megabytes, so a few thousand newcomers are a month.

**The game can be served from Cloudflare as well** (`wrangler.jsonc`, `frontend/cloud/`): requests for files are free there and not
counted, on the free plan too (developers.cloudflare.com/workers/static-assets/billing-and-limitations). What is counted is what runs:
a private world's door, the relay for two friends whose networks shut each other out, and the music.

- **Two addresses, one build.** Cloudflare's is crafty.neondrop.gg, which Kevin chose. Vercel's stays, and with it the saves, which a browser keeps by address. Whoever comes new can be sent
  to the other, where there is nothing to lose. A world is carried from one to the other by the link that carries it anywhere
  (2026-12-24-the-whole-screen-and-your-worlds-along.md).
- **Cloudflare builds it itself** from the branch `live`, which the train moves once an hour at most, to a game that Vercel has too, and
  after the last landing of a day it stays awake until that hour is over. The guard moves it at once when it takes a broken landing
  back. Nobody else writes that branch, so it is pushed by force: main's history may be written anew. No key is kept in this
  repository or its settings.
- **A door is one object** (`cloud/door.ts`), with the very rules Vercel runs (`api/_coop/rooms.js`). There a write shows late and
  every read is made again; here nothing is late.
- **The relay is one object for each pair** (`cloud/pair.ts`): both always find each other, and no server's time runs out under them.
  It carries twelve hours of pairs a day at most, under half of what the free plan's objects may run, and that plan stops and sends no bill.
- **Safari plays sound only from a server that hands it over in parts,** and Cloudflare answers with the whole file. The music goes
  through the worker, which cuts it.
- **The offline copy is made from the second visit on** (`src/pwa/registerServiceWorker.ts`): it asked every newcomer for some four
  hundred files more, and most who open a game once do not come back.

`cloudflare.yml` runs Cloudflare's own server on a GitHub machine and plays the game from it, and with the label `there` at its own
address. `scripts/perf/visit-cost.mjs` counts a visit: a newcomer on a phone who plays a minute takes 329 files and 26.6 MB, so Vercel's
free month is about 3,000 of them (2026-12-24, after the offline copy waits for the second visit).

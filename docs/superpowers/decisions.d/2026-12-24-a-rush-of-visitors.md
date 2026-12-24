# Two addresses, and why the main one moves to Cloudflare

- **Why:** Vercel's free plan holds 100 GB and a million files asked for in a month, what its cache answers counted too, and past either the whole
  site can be paused. A newcomer takes 329 files and 26.6 MB (`scripts/perf/visit-cost.mjs`), so that is about 3,000 of them. It also keeps every
  version for 30 days in 10 GB. On Cloudflare requests for files are free and not counted; what runs (doors, relay, music) is.
- **Where it stands:** `HOME` in `scripts/ci/live.mjs` says which address "live" means. Set it to `cloudflare` once the old one hands its worlds over;
  Vercel then gets only what a PR asks for (`land.mjs go --now`). The move was its owner's choice, 24 December 2026.
- **How Cloudflare gets it:** it builds the branch `live` itself, which the train and the guard move, by force, and nobody else writes. No key is kept.
- **A browser keeps saves by address.** A world crosses by a link that holds it (`game/worldCode.ts`). An iPhone's icon has a storage of its
  own besides, and never changes its picture or its address (iOS 26.5): never tell a player to remove one before its worlds are out of it.
- **Safari plays sound only from a server that hands it over in parts,** and Cloudflare answers with the whole file, so music goes through the worker.
- `cloudflare.yml` plays the game from Cloudflare's own server software on a pull request, and with the label `there` at its own address.

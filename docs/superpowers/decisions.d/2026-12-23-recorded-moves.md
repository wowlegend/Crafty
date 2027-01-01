# Where each body's motion comes from (2026-12-24)

- **On two legs** (heroes, villagers, Husk, Bonepicker, Ember Husk, Moss Brute, Silt Warden, the golem): people's recordings from Mixamo, cut by
  a line in `scripts/art/motion/moves/<body>.py`; `fetch.py`, then `make.py`.
- **On four** (Duskhound, boar, ox, storm hounds, Gloam, the bull, eleven wild creatures): nobody shares recordings of a fighting dog that a public
  repository may hold, so `dog.py` works them out from how a hound is built and how its feet fall. Blows a dog never strikes are keyed over it.
- **On six or eight** (Spider, Skitterling): no clip at all; `src/motion/crawl.ts` places the feet.
- **What floats, hops, coils or flies** (the other seventeen wild creatures, the comet, the hawk): no recording exists, so they play the old
  clips in their `.glb`. These look least alive today.
- `made/*.npz` cannot be fetched or made again as they are: keep them.
- A change to a wind-up's length needs no new clip: `render/recorded.ts` times it backwards from the moment the blow lands.

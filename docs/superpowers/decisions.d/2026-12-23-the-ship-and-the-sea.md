# The player's ship, and a sea to sail her on (2026-12-23)

- **She is steered, not simulated.** W goes, A and D turn, Shift catches a gust, Space leaps a wave, a click fires the bow gun where
  the view looks. `src/ship/sail.ts` is pure and pinned by its tests: she answers within a third of a second, is the same ship at 30
  frames a second and 120, and no shore, dock or rock can hold her.
- **The deck is walked in the ship's own space** (`src/ship/deck.ts`), not swept through Rapier: a body carried at 20 m/s by a moving
  collider slides, sinks and falls through. The Player loop hands the ship the walk's step and is given back a place.
- **The camera is borrowed.** The player's own camera stays at the wheel and does the aiming; the view over the stern is drawn from a
  copy and given back before the next frame (`film`, `begin`), so nothing that reads the camera had to learn about ships.
- **The sea is lit by its depth.** `src/world/seaDepth.ts` keeps a table of the water's depth round the eye. From it come the pale
  shallows, the surf, waves that lie down at a beach, and water nothing is seen through where it is deep, which hides the edge of
  the loaded seabed. The sheet reaches 430 m, its cells widening outward, so a ship never sees where it ends.
- **What floats asks `seaFaceAt`**, the same waves as the shader's, on the clock and in the calm the shader last drew with.
- **A mission placed after the sea keeps off it** (`missions/sites.js` BEFORE_THE_SEA), so neither moves in a world already begun; a
  new world is one whose cove can be walked to (`world/worldMint.ts`).
- **Only the world's leader steers** for now. A friend may stand on her; carrying a friend's body with her deck is still to do.
- A beach takes sand's own tint in every biome (`biomeTable.js` groundBiomeId): under a jungle's green it was olive.

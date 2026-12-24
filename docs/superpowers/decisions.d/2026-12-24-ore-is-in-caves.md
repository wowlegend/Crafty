# Ore is in caves, and the best of it is guarded (2026-12-24)

Kevin asked what mining was still for. It was for a chore: ore lay scattered in the ground with nothing to show it, the caves
under the land had no way in and were lit like a field, and a quest asked for thirty blocks to be broken. He said yes to fewer, glowing
veins to be spotted in caves, something guarding the best ones, and no such chores. Digging and building stay.

- **A cave is a place** (`world/caves/`): a mouth in a hillside propped with timbers, a lantern, a bend, a gallery, a hall. Three
  stand round home, 85 to 440 m off, and past 340 m most squares of 256 m have one. Pure functions of the seed, so the worker, the page
  and every friend's browser find the same ones. They keep off the missions, the landmarks, the sea and the pup's trail, and never
  the other way round.
- **Ore stands out of a wall** in veins, a thing to see, to aim at and to strike: 2 to 4 blows, one ore each. Nothing is scattered any more;
  the caves shut in under the land keep a small vein here and there for who digs.
- **It is dark in there.** Each chunk's light is worked out from how far the sky's reaches (`light.ts`, bit by bit, only where a way in or a
  dug cell is near), and the ore's own glow is baked with it, so a glowing wall costs a phone nothing. A lamp goes with the hero.
- **The best vein has a guard** (`missions/caves/`): a giant round a heart of that ore, the golem's body with the Silt Warden's moves. It sleeps
  until somebody runs up, touches it, strikes it or its vein, keeps to its hall, and pays everyone there once. Won caves are the
  world's (`missions.caves`), what they pay is each player's.
- **The quest "Break 30 blocks" is "Beat the giant that guards a cave"**; the mark for a hundred blocks is for three caves. A save that had finished
  the old quest unclaimed is paid.
- **Old worlds.** A cave that would run through something built or dug gives way: the list is made the first time such a save opens and is kept in it
  (`cavesShut`), so what is dug later shuts none. Ore still in the ground of an old world is gone from there and stands in the caves; what
  was mined or built is untouched.

**What ore is made of** (same day). The first ore was flat-coloured facets that glowed evenly, and beside photographed rock it read as folded paper.
A crystal's light now comes from inside it: a cloud read as deep as the eye looks in, growth lines and worn edges worked into its faces, dark and
red where it goes into the wall; the rock at its foot is lit by the crystals. `render/ore/oreLook.ts` holds the numbers, both renderers read them.

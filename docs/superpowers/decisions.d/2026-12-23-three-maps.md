# The Pirate's Three Maps, the mission on the pirate sea

- **Three pieces in any order**, each won another way: a shot (the powder by the wreck), an aim (the skull's two eyes), a duel
  (the ghost ship). Joined, they lift the fog from Sleeper's Isle, where the X is.
- **Never a dead end.** A blow landed on the ghost ship stays landed after a fall. The eyes answer to spells as well as to the
  gun, the powder to a blade. A player cut off from the ship whistles for her from an island's landing; the captain hauls her
  home. The fog turns the ship about and never holds her.
- **The ghost ship is sailed by the leader** with the same rules as the player's own ship (`ship/sail.ts`), by a helmsman who
  only presses keys (`helm.ts`). A volley is shared as whole numbers, and each browser judges it on its own player: the rings
  a player sees are the ones that hurt.
- **She aims at where a ship is, not where it will be**, so whoever keeps moving is missed. That is the whole lesson of the duel.
- **A strongbox is barred only by guards near it.** Bonepickers stand off; behind the wreck's planks one could be neither
  reached nor waited out, so the wreck's crew are the kind that come to the player.
- **Skull Rock's cave is carved from the island as its chunk is made** (`cave.ts`, through `missions/stamp.js`), so its walls
  are the rock's own, and the face over it is one skinned shape (`skull.ts`): from the sea the bare rock did not read as a skull.
- **The map is drawn from this world's own coast** (`chart.ts`), a slice a frame, and opens with M or its button on touch.
- **What Talk would do is said on screen** (`offer` in `missions/types.ts`): on a phone nothing else told a player that the
  captain could be spoken to. Any mission may answer it.
- **For the giant**: where it is in the game, the last spadeful ends this story (`dig` with `giant`) in place of the chest.

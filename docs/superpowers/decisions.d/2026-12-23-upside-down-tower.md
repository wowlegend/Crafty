# The Upside-Down Tower, the fourth mission

- **What it is.** A tower standing on its head over a crater, a piece of its own hill still on it. Striking a sand glass turns
  it the other way up, and what was the ceiling is the floor. Attic, library, works, great hall: each asks for one more turn
  in the right place. Its keeper, the Slabback, is a tortoise no blow gets through; turn the hall and it lies on its back,
  heart up. The prize is the hook, and the front door, forty metres up, is the way out.
- **The tower is stamped twice** (`missions/tower/plan.ts`), on its head above the crater and right way up in the rock under
  it, one the other turned half round a line. A turn carries the player to the same place in the other copy with their view
  turned the same half, so nothing they see has moved; then the view rolls upright while they fall. Gravity, mobs, spells,
  the pick and friends need to know nothing of it. Given up: a world whose gravity really turns, which every one of those
  would have had to learn, and a room that visibly swings round a standing player, which no voxel world can do.
- **Which way up a player is lives only in where they stand**, so no save can disagree with it.
- **With reduced motion on**, the picture dims, and clears with the player standing on the new floor. Nothing rolls.
- **A hatch once free stays free**, and the thorns under a turn in the wrong place stand beside a glass: no dead end.
- **Flying cannot skip it**: the front door and the hatches are barred until their part is done, and the way in is at the
  ground. The glider only makes the fall slower.
- **Its models are drawn in code from photographed CC0 surfaces**; every colour is in `missions/tower/surfaces.ts`. They are
  built one piece a frame while the player walks up, so no frame stops for the whole tower.
- The Slabback is a moss brute to the rest of the game, drawn by the mission (`missionBody`), and holds off as far as its
  shell is wide (`missionStandoff`).
- **For the giant at the end**: the tower gives the hook, and teaches that what is armoured above is soft below.

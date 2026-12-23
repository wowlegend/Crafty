# The world was broken, and each mission mends its place

By each mission's way in stands a great round stone in pieces, beside a bare tree. Once the mission is done and someone is
there to see it, the pieces rise and join, gold runs up the cracks, and the tree comes into coral leaf. The picked look keeps
gold for magic; this is where it is earned.

- **It counts in play.** A mended place is a haven: no monster comes up within 36 m, and a fall rises there.
- **It waits to be seen.** The pup's mission ends at the Hearth and older worlds have missions already done, so the record
  (`missions.mend`) is apart from `done` and is written only when a player is within 48 m.
- **One mesh, one draw for the gold.** The gold's beads are sorted lowest first, so how much has run is its draw range.
- A site plan's `seal` says where its stone stands, on a level round of bare earth no tree grows near (`missions/sites.ts`).
  The next mission gives its own `seal` and needs nothing else.

## The great ring at the Hearth

Straight ahead of where a player starts lies a great ring in six pieces, one for each part of the story. A finished part's
piece rises and joins the next time the player is home to see it; the giant's treasure (`missions.giant.done`) closes it.

- **It counts in play too.** Five stones before it carry the same signs: Talk on one goes to that mended place, and Talk by a
  mended stone comes home. No menu: the signs are the map.
- **Going somewhere is a load's own landing** (`resumeSpawn`): the player is held there under a gold light until its ground
  has come, so nobody falls through land that is not in yet.

## Colour goes where the world is broken

Within 17 m of a broken stone the picture loses up to half its colour (`colourLossRef` in `render/mood.js`, read by the grade
both renderers already have, so it costs nothing). In the film it comes back with the gold.

## The ring keeps clear of what a player built

A save from before the great ring may hold a house where it stands. Such a world gets the ring on the nearest clear, level
ground round the Hearth instead (`world/ringSpot.ts`), turned to face it, and the land ahead of the pad stays as it was under
the house. The place is kept in the save (`game_state.ringAt`), so building beside the ring later never moves it, and a
friend's browser is told it with the rest of the world.

# One road, and the bosses called back

- **One order to everything:** `missions/story.ts` STORY is the missions, then the Shadow Dragon, then the giant. The giant
  waits for every mission built and for the dragon, in whichever order they fall; a dragon slain in any older save counts.
  The objective line follows the same road and goes quiet once nothing is left.
- **The dragon ends the game until the giant can be fought.** THE_END says which; a test ties it to the missions list, so
  adding the giant moves the ending in the same change, and nobody is ever sent to a fight that is not there.
- **Rematches stand where the bosses fell** (`missions/rematch.ts`): a stone, Talk, and it comes back stronger each time.
  Why not a menu: the fights are made of their rooms (the bell's hall, the court's one shaft of light).
- **The leader keeps its copy of a mission's creature however far away it is** (`net/mobSync.ts`), as it does a siege's.
  Dropped past 112 m, a boss a friend called could not be opened, counted or paid for.

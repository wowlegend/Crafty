# A server's monsters go by the rules a page's do (31 Dec 2026)

A world that a server leads has a `damageMob` and a `killMob` of its own (`src/open/wild.ts`), since the page's are full of what is seen and heard. Whatever
the page's learned later was missing there: a sleeper struck by day never woke, a broken shield stood again for everybody else, one that splits only died, a
creature somebody wanted died of the last blow.

- What a trait or a mark does to the fight is in `src/systems/traitRules.ts`, with no picture and no sound. The page (`traitFight.ts`) shows it, the server
  runs it. A new trait goes there.
- The page that struck has judged the blow, and says whether it broke a shield (`h`) and whether its player would have the creature (`n`). The server takes both at
  a page's word: each works once in a monster's life.
- That a monster reels is the striking page's to say, as with friends. The server counted poise a second time; it no longer does.
- A storm among strangers answers whoever struck it, and nobody who only stands near.
- The server's ground knows a tree by the worker's own rules: whole, stump or gone; a sapling and a crown stop nobody. Boulders are left out: none is higher than a step or two.
- A mission's stone is refused to every hand (`land.stone`), and stands on the server's ground whatever a world has kept.
- `gameMark` reads the trees, the cacti, the Rift's island and Skull Rock too, without what a loaded world changes (its old places, its shut caves).

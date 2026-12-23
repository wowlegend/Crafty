# 2026-12-23: monsters take turns, and every blow is one the player could read

Every monster but the archer walked straight up and swung on a timer, so a crowd was a pile, being hit was a matter of
standing near it, and more monsters only meant more damage.

- **Turns** (`src/game/mobBrain.ts`). Two may attack a player at once, three from night 3 and under a blood moon; the
  others spread round them and wait where their kind waits. The one that has waited longest goes next, and two tells never
  start together. So a night can hold twice the monsters without hurting twice as much.
- **Moves** (`src/game/mobMoves.ts`), a table: how far off it begins, its tell, its blow, how long the monster is open after.
  A husk lunges, a hound runs through and out the other side, a spider leaps and springs back, skitterlings nip from every
  side, an archer hops off when chased, an ember husk throws fire, a brute slams the ground and charges down a lane.
- **The aim settles before the blow.** It follows the player for the first two thirds of a tell and then holds, so a step
  aside in the last third is what works. A dodge as a rush arrives is a perfect one too.
- **The way** to a player comes from a field every monster shares (`src/game/chaseField.ts`), so they come round a wall or out
  of a pit; tried against navcat, it arrived 10 times of 10 in dug ground against 0, for a tenth of the time.
- What a monster is in the middle of travels with it (`act` in `src/game/mobStateSync.ts`): the worker holds no memory.

- **What stops a monster is how heavy a blow is for whoever strikes it** (`src/game/poise.ts`), not its damage: by level four every
  tap had stopped every monster, and of 17 lunges one arrived. Three light blows make a husk reel, at any level. A blow stops a tell
  early; in its last part, and in a rush, only a heavy one does, so early is for the blade and late is for the feet.

Played by the test player (`scripts/play/playtest.mjs night`, four runs each, at the level and in the gear of that night): night 1 has
24 monsters for 16 and a foe near for two thirds of it instead of two fifths. Lowest health of a player who dodges half the tells: 80 % on
night 1, 50 % on nights 2 and 3, 40 % on night 5 with a death in four, 50 % on night 8. One who hardly dodges: 75 %, 30 % with a death in
four, a death in two on night 3, and a death or more a night from night 4. Given up: monsters no longer run for cover when hurt; it took them out of the fight.

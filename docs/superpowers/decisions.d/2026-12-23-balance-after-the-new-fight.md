# What the balance of the fights aims at

The robot played these on 23 December 2026 (`scripts/play/playtest.mjs`, one to six runs each: a direction, not a law). After a change to
weapons, powers or monsters play them again and set the two side by side.

- **Night 1,** a new player who never guards: falls in one of four. Night 2: in one of three.
- **The dragon,** level 6 with an iron sword: a steady player wins three of four, in 52 to 120 s; one who never guards two of six. Level 9
  with a diamond sword 53 to 86 s; level 12 with Everfrost, skilled, 39 s. Never twenty seconds: `bossHide` meets the player's strength.
- **The Rift,** level 3: who never guards falls at wave 10 to 15, a steady one at 17. The strongest builds fall at 28 or 29.

Tried and dropped: waves on a clock, walking past the player to the fire (22 s of fighting in a night of 218); a night as strong as its number
alone (most players are level four by the first dusk, and it took 10% of their health); a monster stopped by how much a blow hurts (by level
four every tap stopped every monster, and of 17 lunges one arrived: now by its weight, `game/poise.ts`); monsters that run for cover when
hurt (it took them out of the fight).

## No family of runes more than a third off the others

Measured with `node scripts/play/playtest.mjs duel --family <f> --as-night 8`, level 10, Iron Sword, six monsters, no awakening, seconds until all are down:

| none | steel | weave | pull | wild | many |
|---|---|---|---|---|---|
| 24 | 16 | 14 | 15 | 18 | 16 |

Two brutes take each family 10 to 12. Measure again after a rune's change, and move a rune by what it does before by what it hurts.

- Gravity's strength is that it gathers everyone under one blade, so its holes and stones hurt less on purpose.
- The beast's bite, every fourth blow, sets off its seeds too: a player who only cuts never breaks anything, and never saw them go off.

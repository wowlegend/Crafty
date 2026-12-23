# 2026-12-23: the night follows the fight, and each night is one idea

Waves came at fixed times and every marcher walked past the player to the brazier: a careful player fought 22 s of a 218 s
night, one foe at a time, with 49 s of nothing between. Now the next wave comes a few seconds after the last is thinned to
half, or after a longest wait, and most of it hunts the players from two sides at once; some still go for the fire. The
captain comes with the last wave and ends the night, so fighting well is what brings the dawn. Nights are a table of ideas
(`NIGHTS` in `night/siegeDirector.ts`): husks, hounds, walls, the blood moon, then four that come round and grow by who joins.

A night's monsters have 2 times their type's health and 1.35 times its blow on night 1, and more each night
(`TOUGH`, `FIERCE`), and past that they meet the players' own strength (`night/might.ts`): most players are level four by the first dusk,
and at that level a night made for level one took 10 % of their health. Growing stronger still pays, only less than all of it.

Each wave answers what the last one cost (`nextPress`): what is left of the players' health is shared out over the waves to come, and a wave
that took more than its share is followed by a gentler one. No table can hold for every skill, and the sword, the powers and the new fight each
change what a night is worth: with the new fight on, a night made for the old one killed a careful player in one of two. A player nearly
down has one monster fewer come at them at a time (`game/mobBrain.ts`), so the last sliver of health is a fight and not a verdict.

The day's ambient refill now waits for dawn, since the night's pressure is the director's. Given up: that a test or a tool can jump the clock to a wave (the DEV hook `hurryWave` calls one).

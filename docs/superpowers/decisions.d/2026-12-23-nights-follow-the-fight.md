# 2026-12-23: the night follows the fight, and each night is one idea

Waves came at fixed times and every marcher walked past the player to the brazier: a careful player fought 22 s of a 218 s
night, one foe at a time, with 49 s of nothing between. Now the next wave comes a few seconds after the last is thinned to
half, or after a longest wait, and most of it hunts the players from two sides at once; some still go for the fire. The
captain comes with the last wave and ends the night, so fighting well is what brings the dawn. Nights are a table of ideas
(`NIGHTS` in `night/siegeDirector.ts`): husks, hounds, walls, the blood moon, then four that come round and grow by who joins.

A night's monsters have 2 times their type's health on night 1 and more each night, and from night 2 their blows grow too
(`TOUGH`, `FIERCE`): a player's blow grows with level and monsters' health does not, so they died before doing anything. The day's ambient refill now waits for dawn, since the night's
pressure is the director's. Given up: that a test or a tool can jump the clock to a wave (the DEV hook `hurryWave` calls one).

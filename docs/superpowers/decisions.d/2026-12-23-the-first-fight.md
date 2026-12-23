# The first minute is a fight that builds

2026-12-23. A new player used to stand by a cold brazier, press G, and meet two husks. Now (`src/night/firstFight.js`):

1. They open facing the brazier with one husk coming over it. When it falls its fire leaps to the brazier and lights the
   Hearth. G beside the brazier still lights it.
2. The Hearth gives the roar and the ember to use it, and a pack of eight comes over the ridge: the beast is met in the
   crowd it is made for.
3. A Moss Brute follows, and drops a weapon crate, which opens by itself once it is picked up and nothing is near.
4. Old Pike thanks them for the kill instead of asking for one. A story errand that is already done is handed in at once.

The playtester's three skills reach the first kill in about 2 s, the beast in 7, the brute in 15 to 19, the crate in 24.
`film.mjs --opening new --at 1000,3000,8000` shows it.

**Weight, in the same change.** Every monster has a poise (`src/game/poise.js`): blows wear it down, and when it breaks the
monster reels and drops its swing. A blow into a raised arm counts 1.7 times, so hitting first is an answer as dodging is;
it says COUNTER. The blade stops in what it hits for as long as the hit freezes the world. How hard a hit feels goes by
what share of the monster it took, so a scratch on a brute no longer freezes the game like a kill. Damage numbers stay
one size to the eye and no longer cover a close fight. Everything a player owns is on the crates' scale of rarity, and what
every fight drops is common or uncommon, with no light over it: a purple or gold beam now means something.

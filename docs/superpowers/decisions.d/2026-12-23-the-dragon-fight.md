# The dragon is a fight (2026-12-23)

**What was wrong.** Played by the playtester (`playtest.mjs dragon`), the last boss of the game died in ten seconds to eight
fire spells, thirteen metres overhead, before it had made one bite. A sword never touched it.

**What it is now.** It fights from two stances. In the sky it circles, throws fire and swoops down a marked lane; then it lands
and hunts: jaws ahead, tail behind, a sweeping breath of fire, a charge at a player who keeps away. It turns slower than a
player runs round it. Hurt, it will not fly and bites in chains; near its end it takes off again and fire rains on marked
ground. `src/game/dragonMoves.js` is the machine, `dragonFlight.js` the body, both pure and tested together.

**Its balance** (`strainBoss`): blows wear it, a blow into a move winding up counts 1.7 times, and full, it comes down for
4.6 s, out of the sky if that is where it is. A perfect dodge of the swoop does the same, and a charge led into rock stuns
it. That is how a sword reaches a dragon. The thin bar under its health shows it.

**Its length.** Its health stays 700, so every save keeps its share; a blow is worth its damage over `BOSS_HIDE` (17 since the powers grew, 7.7 before). The bots,
level 6 with an iron sword and nothing to drink: new players fall with a third of it left, steady ones win half the time,
skilled ones win in about 65 s. A person takes longer.

**Kept.** The shrines still take its fire, lava and skeletons; a returning dragon still dive-bombs. The tail is now every dragon's.

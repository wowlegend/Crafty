# A blow in a fight never digs

2026-12-24. The robot's first fight once took eleven minutes instead of half a minute: 1,818 blows, 93 blocks of meadow dug up, and hardly
anyone hurt on either side. About one first fight in four left a hole somewhere.

- A press digs where the build ray meets the ground, unless a monster is in reach. One at four metres is not in reach, so the press at it
  dug the ground in front of it. A hole deep enough hides a monster from every blade (`combat/blowPath.ts`), so the next press dug too, and
  the two stood in their pits and could not strike each other.
- **Now a press is a blow with anyone who means harm in plain sight within seven metres before the eye** (`PlayerFight.fights`), whether
  the blade gets there or not. The crosshair says the same (`ClickAim.fighting`). To dig in a fight, look at your feet or turn away.
- So is one just after the last of them fell (1.2 s), one at the floor with someone close by round a corner, and any press of a beast's
  claws. A wall with a monster behind it can still be dug through.
- The robot stops when six blows of one fight dig, or eighty in a row hurt nobody.

The same sixty fights found the first crate inside the healer's cottage, twice: thrown out of a brute that fell against the wall, it went
through, and a new player was told to walk over what no one can walk to. The land runs on under a house, so nothing told the crate of the
walls. It stops at them now, and what fell in one is laid beside it (`night/spoils.ts`).

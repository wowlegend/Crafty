# What stands before the lens opens (2026-12-24)

The lens behind the hero kept clear of everything solid by coming nearer, and with no room left it went into the hero's own eyes. In a village and a
wood something is always behind the hero. Turning on the spot by the west houses, a third of the pictures were lost on a computer and half on an
upright phone, nearly all of them to the hero's own head; beside a trunk the lens went out and in 78 times in 26 seconds. What is not solid,
villagers, monsters, the player's own dragon, simply filled the picture. A player who had never seen the game said that this is what would make
them stop.

Now the lens keeps its place and the world makes room:

- **Goes through:** what is built in the village, the old stones, trunks, boulders and logs. `player/probe.ts` `lensStops` says what still stops it:
  the land, what players build, a mission's rooms. Those have nothing behind them to show.
- **Opens:** all of these, and every body, throw away what stands between the lens and the hero, and what is within an arm of the lens
  (`render/seeThroughNode.ts` `gone`). A wall or a roof on the way opens a cutaway, wide enough to see whom one fights in a house; it opens in a
  tenth of a second and closes slowly (`fightView.ts` `cut`). A foe there stays a ghost, so that its blow is still seen coming. Shadows stay whole.
- **Not in the hero's own eyes:** nothing opens there (`sightline.w` is 0).

- **What does not open stops it** (added the same evening): of a place, what lies under the hero's shins stays whole, so there the lens goes through
  nothing built (`player/probe.ts` `lensFloor`, `sweepLens`). It went through the floor of the watchtower as soon as they looked up, and the picture was
  the underside of its planks. On the land nothing changed by a centimetre: there the ground itself stops the lens.

- **A beast's lens too** (the same evening): it stands on a boom of its own (`player/view.ts`), and nothing opened before that. It goes by the same two
  rules now (`fightView.ts` `seePast`).

So whatever new thing is solid and can stand behind a hero does two things: its material opens, and `lensStops` lets the lens through. Do only the
second and the lens is inside it; do only the first and the hero's head fills the picture.

Given up: companions that thinned as a whole, and bodies that vanished when the lens touched them. Both were a second way of doing this, both popped,
and the first kept the player's own out of the crowd's one draw.

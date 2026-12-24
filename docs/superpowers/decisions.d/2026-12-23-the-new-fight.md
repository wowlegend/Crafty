# Why the fight is as it is (2026-12-23)

`frontend/src/fight/` is the only fight there is, on foot. Its files say what they do; what they do not say:

- **A blow of the blade stops only the two who meet** (`holds.ts`), never the world, because a friend's world cannot stop with it. It comes as `player-blade`, which
  `combat/damageSource.ts` keeps out of the world's own hitstop: do not give it back.
- **A move is a recording.** Bodies posed by hand-made keyframes were built first and looked like puppets beside a performance. A new move is a clip in `src/motion/packs/` and a line in `moves/shapes.ts`.
- **The player aims from the hero's eye in both views,** and the step back is laid on the picture afterwards (`fightView.ts`). The other way round, a camera that stands back and an aim worked
  out from it, needed a change in every system that aims, digs or shoots.
- **After one stagger the hero only flinches for 2.4 s** (`theirBlows.ts`): two foes taking turns could hold the hero until they died.
- **A guard gives way to a blow asked for behind it, and a parry counts from the press,** so that the answer to a parry works with the guard's button still down.

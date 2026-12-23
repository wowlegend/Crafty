# The new fight: recorded moves, the blade's own contact, two views

2026-12-23. In the game behind `?fight` until it is better than the old one in every weapon, then the old one goes.

- **A move is its recording.** `src/fight/recorded.ts` samples where the grip and the shaft go in each clip of `src/motion/packs/`; that path is
  what a blow hits, what is drawn and what trails. `moves/shapes.ts` says only what a move does to whom it meets. The first version drew the body
  from hand-made keyframes: beside a performance it looked like a puppet, and it is gone.
- **A blow is an edge that meets a body** (`contact.ts`), not a cone. It bites half way in before it stops, and it holds only the two who meet:
  the world's clock never stops, so a friend's screen does not either. Holds are overdone where it counts (35 to 240 ms by force) after the player
  picked the "too far" sounds; the sound's second landing is timed by the same table (`holds.ts`).
- **Both views** (the player's pick): behind the hero to start, V to the hero's eyes. The camera IS the eye while the game thinks: every ray,
  dig and shot leaves from there. The step back is laid on it at the end of the Player's frame and taken off before any event
  (`fightView.ts`); what runs in between and means the player asks `eyeOf(camera)`. The other way round, a camera that stands back and an aim worked
  out from it, needed a change in every system that aims.
- **In the eyes the arms are not the body's.** The same recorded hands are lifted into the view on arms that hang from under it (`ownArms.ts`):
  the body's own shoulders and hair filled the lens.
- **Every blow at the player asks the fight** (`fight/hurts.ts`, called by the store's `damagePlayer`), whoever threw it: a monster here, one a friend's browser runs, an
  arrow, a slam on the ground, the dragon. A guard keeps most of a light one out, on time it turns it away whole; what seeps (fire, lava, thorns) has no say in it.
- **Only on the hero's own feet.** In the saddle, the water, the kite or a beast's body the old strikes and hands hold until the new ones reach there.
- **Rock is read at the body's own point** (`stuckInRock.js`). It read the middle of the cell, which on a slope is under the ground: whoever stood
  there was "rescued" three times a second and lost their speed each time.

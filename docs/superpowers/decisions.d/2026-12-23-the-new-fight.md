# The new fight: recorded moves, the blade's own contact, two views

2026-12-23. In the game behind `?fight` until it is better than the old one in every weapon, then the old one goes.

- **A move is its recording.** `src/fight/recorded.ts` samples where the grip and the shaft go in each clip of `src/motion/packs/`; that path is
  what a blow hits, what is drawn and what trails. `moves/shapes.ts` says only what a move does to whom it meets. The first version drew the body
  from hand-made keyframes: beside a performance it looked like a puppet, and it is gone.
- **A blow is an edge that meets a body** (`contact.ts`), not a cone. It bites half way in before it stops, and it holds only the two who meet:
  the world's clock never stops, so a friend's screen does not either. Holds are overdone where it counts (35 to 240 ms by force) after the player
  picked the "too far" sounds; the sound's second landing is timed by the same table (`holds.ts`).
- **Both views** (the player's pick): behind the hero to start, V or K to the hero's eyes. The camera IS the eye while the game thinks: every ray,
  dig and shot leaves from there. The step back is laid on it at the end of the Player's frame and taken off before any event
  (`fightView.ts`); what runs in between and means the player asks `eyeOf(camera)`. The other way round, a camera that stands back and an aim worked
  out from it, needed a change in every system that aims.
- **In the eyes the arms are not the body's.** The same recorded hands are lifted into the view on arms that hang from under it (`ownArms.ts`):
  the body's own shoulders and hair filled the lens.
- **A monster's wind-up lasts what its next clip's does** (`entity.windupMs`), not a flat 380 ms: a quick claw 570 ms, a slam 905. Monsters stop 1.7 m
  off, not 1.2, so that both bodies are seen.
- **Rock is read at the body's own point** (`stuckInRock.js`). It read the middle of the cell, which on a slope is under the ground: whoever stood
  there was "rescued" three times a second and lost their speed each time.

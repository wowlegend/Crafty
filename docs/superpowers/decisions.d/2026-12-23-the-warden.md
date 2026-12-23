# The hero is the Warden

The player is seen from behind in every fight, so the body on screen most is the hero's. Kevin picked the Warden of three drawn
(the Wayfinder and the Spellblade follow, and players will choose).

- One skeleton for every hero (`human.py` `PEOPLE['hero']`): a real person's proportions, 1.72 m, eyes at 1.61 m, `spine2`, collarbones and
  fingers on both hands. The recorded moves are fitted once and fit all three. `hero-a` to `hero-d` are gone.
- The recordings' shoulders and fingers are used now (`wear.py`). A fist is turned as the recording's was, thumb ahead: a hand sculpted at ease
  carries its own twist, and without taking that out every blade leaned 35 degrees to the outside and missed.
- The cloak is nine joints on threads (`render/cloak.ts`), not springs: it drags in the air, stays off the legs, and comes to the same rest at 6
  frames a second as at 120. The joints are placed in the cloth by the bench (`_wear.py` `Cloak`), so another cloak needs no code.
- Hair and fur are drawn as both faces of each card with their own normals, in place of a double-sided material, which lit the backs grey.
- A player's colour dyes one piece, the cloak. The player's own is red; it was teal sleeves.

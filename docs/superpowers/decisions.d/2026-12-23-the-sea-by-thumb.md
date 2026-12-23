# The pirate's sea by thumb (2026-12-23)

Played from the old captain to the giant's treasure in the running game, once with keys and a mouse, once on an 844 x 390
screen with fingers. What was wrong and what was chosen:

- **Whoever is thrown is held over land still on its way** (`travel/travel.ts` `fling`). The kite and the hook had that guard
  and a throw did not: on a phone drawing six frames a second the giant's first throw went through ground that had no
  collider yet, out of the world, and home, 1.2 km from the fight.
- **On touch the bow gun keeps what it picked** (`ship/gun.ts`). The view turns with her, and the thumb that aims has to come
  off the glass to fire. It picks a target a little wider too. A mouse aims as before.
- **At the wheel the attack button shows a cannon**, because that is what it does there.
- **The compass leads up the path at Skull Rock, corner by corner**, and the words say to take it: straight at the open jaw is
  a cliff.
- **The Map button has a place of its own at every size**: beside the view's button on an upright phone and a tablet, between
  the vitals and the compass on a phone held sideways, where it had covered the rune to choose. The upright phone's stick
  stands 110 px up at the least, so that two lines of what Talk would do fit under it (`hud-at-rest.spec.js` looks at it).
- **The build ray meets nothing on a thing that moves** (a ship's deck, the giant's shell). It framed a block there, and one
  could be set, which hung in the air when the deck moved on.
- **The treasure is filmed from in front as it rises, and it is a cut jewel** (`missions/giant/treasure.tsx`). From behind
  whoever took it, it rose between them and the camera, and its two cones had been built the wrong way round.

# The rod is in the hero's fist, and the Tidewyrm is sculpted (2026-12-24)

- Fishing used to put the eye back in the hero's head, because the rod was drawn only in the first-person hands. The rod is now
  one thing (`src/fishing/rod.ts`), held in both of the hero's hands wherever the body is drawn, and in the first-person hands
  where it isn't. So the view the player picked stays while a line is out.
- With a cliff at the angler's back the camera climbs less than it does on foot (`fightLook.angling`): what matters is out on the
  water, and looking down at the hero's feet left the float and the monster out of the picture.
- The Tidewyrm is a baked head (`scripts/art/sculpt/cast/tidewyrm.py`) on a body the game still draws along its path, in a hide
  that repeats (`hide.py`). A skeleton for thirty metres of swimming coils would cost more and bend worse.
- The line and the rod are stepped by the hero's body once it is posed (`fishPose.stepAir`), not in an order that depends on which of
  the two happened to mount first. A catch is held up in the left hand; in the hero's own eyes it turns in the air as before.

**Friends.** Two spare bits beside the guard (`net/codec.ts`) say that a line is out and whether a fish is on it. The friend is drawn with the same
rod and arms (`fishing/friendRod.ts`); where their float lies is made up, nine metres ahead of them.

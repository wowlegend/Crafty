# 2026-12-23: real hands, real swords, and a swing that cuts

The first-person hands were orange blocks holding a grey stick, in front of the camera all the time. They are now carved,
rigged gloves (`scripts/art/sculpt/cast/_hand.py`) with fingers that close on what they hold; the three swords and the wand
are carved models. `render/heldItems.js` is the one table a weapon joins: its file, where its blade starts and ends, and the
colour its swing leaves. The same files are at hand size with the grip at the origin, so a body seen from outside can hold them.

**The swing.** The old sweep turned the fist against its own travel, so the blade trailed behind the hand and ended pointing
back where it came from. `render/handPose.js` now gives each cut keys for the fist and for where the blade points, and works
out the hand's turn from the blade's travel, so the edge leads. The three steps of the string are three cuts: across, back,
and a finisher from over the shoulder. The forearm is aimed at an elbow after the clip, so the wrist gives. A gesture takes
45 ms to take the hand and a quarter second to give it back.

**Between gestures** the hands trail a turn of the head, bob with the stride, lift in a fall and breathe
(`render/handSway.js`); a player with motion turned down gets none of it.

The hands are a lazy chunk: they arrive while the world builds, so the boot does not wait for them.

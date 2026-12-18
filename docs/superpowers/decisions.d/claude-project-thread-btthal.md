## 2026-12-18 (AUDIT:critic:camera-in-solid-class: the review of item 832) — [LOOP]

D+1. **The camera sweep starts inside the body, sees fresh blocks, and lies level under a low roof**
   (`Components.jsx` held and reveal branches, `game/transformCam.js` `sweepStart`). An independent review of item 832
   found: the comet's short capsule (top 0.72 m) left the swept ball poking out of the body under a ceiling it fits
   beneath; looking down tips the boom up, so under a low roof it folded into the body where the old ray at a level view
   had room; a block placed since the last step was not swept; and no test reached the reveal's sweep or the held
   view's 0.25 m clearance (shrinking the ball, or spending the gap twice, stayed green). The sweep now starts at most
   the ball's radius under the capsule's top; it also casts against the unindexed colliders; when a tipped boom meets
   rock, a level boom is swept and taken if it reaches further. Mounted tests now hold the held view 0.25 m off a wall,
   keep the reveal its clearance off a wall every frame, and keep the comet's boom out under a roof while looking down
   (CS1 to CS5 red). Item 832's census proves the pull-in's geometry, not the Rapier call; the mount tests prove that.
   **Reflection:** a census against the test's own model of the world proves the arithmetic, never the wiring; a camera
   clamp is proven on the mounted loop with real Rapier, and each claim in a decision names the test that holds it.

---
paths:
  - "frontend/src/Components.jsx"
  - "frontend/src/GameScene.tsx"
  - "frontend/src/game/frameStep.ts"
  - "frontend/src/game/grounding.ts"
  - "frontend/src/game/kinematicMove.ts"
  - "frontend/src/game/locomotion.ts"
  - "frontend/src/game/spawnPlacement.ts"
  - "frontend/src/game/worldClock.ts"
---
# Physics and movement

The world steps at a fixed 60 Hz, so on a faster screen some frames take no step. Test movement at 120 Hz as well as 60.

- **Move the player only through `moveKinematic`** (`game/kinematicMove.js`; lint). A bare `setNextKinematicTranslation`
  loses the move of every frame without a step: half speed at 120 Hz (`kinematic-move-rapier.test.js`).
- **Teleport the player with `placeBody`** (same file). After a bare `setTranslation` the next sweep can start from the old
  spot and push the player into rock (`player-placement-gates`).
- **"On the ground" is `supportedGround`** (`game/grounding.js`; lint). Rapier's own flag counts a wall, so a held jump
  climbs any cliff (`player-wall-ground-gates`).
- **A `useFrame` passes its delta only to `worldDelta`** (stops for pauses and hitstops) **or `realDelta`** (does not), from
  `game/worldClock.js` (lint). Both cap a long frame, so nobody outruns a mob by stalling.
- **What is seen on the player stands at `nextTranslation()`** (the view, a beast, what a hand holds): `translation()` moves on
  one frame and not on the next above 60 Hz (`player-motion-gates`).
- The player's gravity is `GRAVITY` in `game/locomotion.js`. The one on `<Physics>` moves only loose debris.

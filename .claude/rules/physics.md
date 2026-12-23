---
paths:
  - "frontend/src/Components.jsx"
  - "frontend/src/GameScene.jsx"
  - "frontend/src/game/frameStep.js"
  - "frontend/src/game/grounding.js"
  - "frontend/src/game/kinematicMove.js"
  - "frontend/src/game/locomotion.js"
  - "frontend/src/game/spawnPlacement.js"
  - "frontend/src/game/worldClock.js"
---
# Physics and movement

The world steps at a fixed 60 Hz, so on a faster screen some frames take no step. Test movement at 120 Hz as well as 60.

- **Move the player only through `moveKinematic`** (`game/kinematicMove.js`; lint). A bare `setNextKinematicTranslation`
  loses the move of every frame without a step: half speed at 120 Hz (`kinematic-move-rapier.test.js`).
- **Teleport the player with `placeBody`** (same file). After a bare `setTranslation` the next sweep can start from the old
  spot and push the player into rock (`player-placement-gates`).
- **"On the ground" is `supportedGround`** (`game/grounding.js`; lint). Rapier's own flag counts a wall, so a held jump
  climbs any cliff (`player-wall-ground-gates`).
- **A `useFrame` that takes its delta names it `frameDelta` and passes it only through `worldDelta`** (stops for pauses and
  hitstops) **or `realDelta`** (does not), from `game/worldClock.js` (lint). Both cap a long frame, so nobody outruns a mob
  by stalling.
- The player's gravity is `GRAVITY` in `game/locomotion.js`. The one on `<Physics>` moves only loose debris.

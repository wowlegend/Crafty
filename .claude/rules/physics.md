---
paths:
  - "frontend/src/player/**"
  - "frontend/src/GameScene.tsx"
  - "frontend/src/game/frameStep.ts"
  - "frontend/src/game/grounding.ts"
  - "frontend/src/game/kinematicMove.ts"
  - "frontend/src/game/locomotion.ts"
  - "frontend/src/game/spawnPlacement.ts"
  - "frontend/src/game/worldClock.ts"
---
# Physics and movement

The world steps at a fixed 60 Hz, so on a faster screen some frames take no step. Test movement at 120 Hz as well as 60. Lint sends you to
`moveKinematic`, `groundUnder`, `worldDelta` and `realDelta`, and says why. What it cannot see:

- **Teleport the player with `placeBody`** (`game/kinematicMove.ts`). After a bare `setTranslation` the next sweep can start from the old
  spot and push the player into rock.
- **What is seen on the player stands at `nextTranslation()`** (the view, a beast, what a hand holds): `translation()` moves on
  one frame and not on the next above 60 Hz. Only the view has a test.
- **Where a hero comes back** (a reload, a visit's end, a fall) was fixed six times: on a roof, a ship's deck, a stair, inside what has been built since.
  Try yours from there, and walk away from it in every direction.
- The player's gravity is `GRAVITY` in `game/locomotion.ts`, times the land's law. The one on `<Physics>` moves nothing of theirs.

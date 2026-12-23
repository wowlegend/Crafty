---
paths:
  - "frontend/src/App.jsx"
  - "frontend/src/Components.jsx"
  - "frontend/src/GameScene.tsx"
  - "frontend/src/HUD.jsx"
  - "frontend/src/InputManager.tsx"
  - "frontend/src/MenuSystem.jsx"
  - "frontend/src/game/keyMap.ts"
  - "frontend/src/input/**"
  - "frontend/src/ui/panelState.ts"
  - "frontend/src/ui/TouchControls.jsx"
---
# Input and pointer lock

Mobs keep swinging when the player's input is dead, so a player left with no input and nothing to click dies.

- **A relock right after the player's own Esc always fails** (the browser refuses it), so never rely on one or retry it.
  The way back is the resume overlay, derived from state by `shouldShowResumeOverlay` (`ui/panelState.ts`;
  `panelState.test.js` sweeps every state).
- **A new full-screen surface goes in `PANEL_FLAGS` or `coveringSurfaceUp`** (`ui/panelState.ts`) and draws its own close
  control. That pauses the world and frees the pointer. The tests sweep only what is listed: a forgotten one passes them
  all with the world running behind it.
- **Anything the player does to the world asks `isInputLive(state, getInput().active)`** (`input/inputLive.js`), never
  `active` alone: on touch, `active` stays true behind a chest (`input-live-gates`, `player-input-live-gates`).
- **On close, write your flag, then call `requestGameLock(useGameStore.getState())`:** it refuses while any surface is up,
  so a snapshot from before the write gets no lock (`close-relock-gates`).
- **`active` follows the lock through one listener,** `pointerlockchange` in `Components.jsx`; on touch, `enterPlay` and
  `TouchControls` set it. Never set it when asking for a lock: a refusal leaves clicks firing and the camera dead.
- **A new key needs a `KEY_MAP` row** (`game/keyMap.js`), or no player is told it exists. Only the `EXPRESS_VERBS` keys are
  checked against it.
- After changing mouse look, run `npm run test:look`: CI does not. Exit 2 means the lock was faked, not granted.

---
paths:
  - "frontend/src/App.tsx"
  - "frontend/src/player/keys.ts"
  - "frontend/src/GameScene.tsx"
  - "frontend/src/ui/HUD.tsx"
  - "frontend/src/input/InputManager.tsx"
  - "frontend/src/ui/MenuSystem.tsx"
  - "frontend/src/game/keyMap.ts"
  - "frontend/src/input/**"
  - "frontend/src/ui/panelState.ts"
  - "frontend/src/ui/TouchControls.tsx"
---
# Input and pointer lock

Mobs keep swinging when the player's input is dead, so a player left with no input and nothing to click dies.

- **A relock right after the player's own Esc always fails** (the browser refuses it), so never rely on one or retry it.
  The way back is the resume overlay, derived from state by `shouldShowResumeOverlay` (`ui/panelState.ts`).
- **A new full-screen surface goes in `PANEL_FLAGS` or `coveringSurfaceUp`** (`ui/panelState.ts`) and draws its own close
  control. That pauses the world and frees the pointer. The tests sweep only what is listed: a forgotten one passes them
  all with the world running behind it.
- **Anything the player does to the world asks `isInputLive(state, getInput().active)`** (`input/inputLive.ts`), never
  `active` alone: on touch, `active` stays true behind a chest (`keys-and-pages.test.jsx`, `powers-keys.test.jsx`).
- **On close, write your flag, then call `requestGameLock(useGameStore.getState())`:** it refuses while any surface is up,
  so a snapshot from before the write gets no lock (`ways-back.test.jsx` closes every panel by its own button).
- **`active` follows the lock through one listener,** `pointerlockchange` in `player/keys.ts`; on touch, `enterPlay` and
  `TouchControls` set it. Never set it when asking for a lock: a refusal leaves clicks firing and the camera dead. A lock
  granted once a surface is up is given back there.
- **The player's frame reads `frameIntents()`,** once, not `getInput()`: it holds the taps that began and ended between two
  frames. Whatever else takes a verb for itself takes its press too (`takePress`: the kite, the hook, the ship's wheel),
  and a press that only ends something (a film) stops there, or the game acts on it as well.
- **A finger is granted no lock,** so a way back on touch raises `active` itself: `leavePanel` and `enterPlay` in
  `MenuSystem.tsx` do, and Respawn (`ways-back.test.jsx`).
- **A new key needs a `KEY_MAP` row** (`game/keyMap.ts`), or no player is told it exists, and none can move it. Nothing checks that.
- **The player may have laid any key elsewhere** (`input/bindings.ts`): a listener asks `keyOf(event)`, never `event.code`, and compares it with
  the code the key has from the first; a line names a key `{E}`, markup `<Key>E</Key>`, other code `keyName('E')`. Only Esc, F3, a digit on a
  numbered tile and what works an open page (`PAGES`) are the key itself.
- Mouse look: `render/PointerLook.test.jsx`, and the robots turn by the same mouse moves after every landing (`tests/robot/page/hands.js`). Only a person's
  own browser grants a real lock.

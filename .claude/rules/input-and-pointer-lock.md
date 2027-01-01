---
paths:
  - "frontend/src/App.tsx"
  - "frontend/src/player/keys.ts"
  - "frontend/src/GameScene.tsx"
  - "frontend/src/ui/HUD.tsx"
  - "frontend/src/ui/MenuSystem.tsx"
  - "frontend/src/game/keyMap.ts"
  - "frontend/src/input/**"
  - "frontend/src/ui/panelState.ts"
  - "frontend/src/ui/TouchControls.tsx"
---
# Input and pointer lock

Mobs keep swinging when the player's input is dead, so a player left with no input and nothing to click dies.
`tests/integration/ways-back.test.jsx` opens and closes every panel by its own button, by mouse and by finger; run it after any change here.

- **A new full-screen surface is a store flag named `show...`** (the types then ask for it in `PANEL_FLAGS`, `ui/panelState.ts`) and draws its own close
  control. One that is anything else goes in `coveringSurfaceUp` there, and nothing tells you if you forget.
- **Anything the player does to the world asks `isInputLive(state, getInput().active)`** (`input/inputLive.ts`), never
  `active` alone: on touch, `active` stays true behind a chest.
- **On close, write your flag, then call `requestGameLock(useGameStore.getState())`:** a snapshot from before the write gets no lock. A relock
  right after the player's own Esc always fails, so the way back is the resume overlay, never a retry.
- **Never set `active` when asking for a mouse lock:** a refusal leaves clicks firing and the camera dead. It follows `pointerlockchange`. A finger is
  granted no lock, so on touch the way back raises it itself (`enterPlay` in `ui/MenuSystem.tsx`).
- **The player's frame reads `frameIntents()`,** once, not `getInput()`: it holds the taps that began and ended between two
  frames. Whatever else takes a verb for itself takes its press too (`takePress`), or the game acts on it as well.
- **A new key needs a `KEY_MAP` row** (`game/keyMap.ts`), or no player is told it exists, and none can move it. Nothing checks that.
- **The player may have laid any key elsewhere** (`input/bindings.ts`): a listener asks `keyOf(event)`, never `event.code`; a line names a key `{E}`,
  markup `<Key>E</Key>`, other code `keyName('E')`. Only Esc, F3, a digit on a numbered tile and what works an open page (`PAGES`) are the key itself.
- **There are three pairs of hands:** keys, fingers, a controller. A new verb gets a button and a hint for each (`ui/touch/`, `input/pad.ts`), and is tried by each.

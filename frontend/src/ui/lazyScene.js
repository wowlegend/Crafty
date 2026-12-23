// lazyScene.js — the world's scene, off the page's entry. The title is text, buttons and the store; three, React Three
// Fiber, the post chain and Rapier are the scene's. Carried by the entry, their four megabytes had to arrive, parse and run
// before the first word of the title could draw. index.html asks for them at low priority beside the entry
// (vite.config.js preloadScene), so the world starts no later for it.
import { lazy } from 'react';
import { rendererChosen } from '../render/rendererBackend.js';
import { useGameStore } from '../store/useGameStore';
import { attemptBoot } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.js';

// Asked for as this module runs, not at the first render of <GameScene>: the title draws while it loads.
const scene = Promise.all([import('../GameScene.jsx'), rendererChosen]).then(([m]) => ({ default: m.GameScene }));
// A fetch that fails is thrown where the scene is rendered, to the error boundary; nothing else waits on it.
scene.catch(() => {});
// The bars, the compass and the notices stand over the world, so they come beside it and not before the title.
const hud = import('../HUD.jsx').then((m) => ({ default: m.HUD }));
hud.catch(() => {});
export const HUD = lazy(() => hud);

/** The game's canvas and everything in it. It mounts once its code is here and the renderer is chosen
 *  (render/rendererBackend.js), since the Canvas builds its renderer once, at mount. */
export const GameScene = lazy(() => scene.then((m) => {
  attemptBoot(sessionStore(), useGameStore.getState()._bootAttempt);
  return m;
}));

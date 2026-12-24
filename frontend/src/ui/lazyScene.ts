/* eslint-disable */
// lazyScene.js — the world's scene, off the page's entry. The title is text, buttons and the store; three, React Three
// Fiber, the post chain and Rapier are the scene's. Carried by the entry, their four megabytes had to arrive, parse and run
// before the first word of the title could draw. index.html asks for them at low priority beside the entry
// (vite.config.js preloadScene), so the world starts no later for it.
import { createElement, lazy, useEffect, useState, type ComponentProps } from 'react';
import { rendererChosen } from '../render/rendererBackend.js';
import { askDevice } from '../render/askDevice.ts';
import { loadBlockTexels } from '../world/blockTexels.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { attemptBoot } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.ts';
import { reloadPage } from '../game/pageReload.ts';
import { lineAnswers, orOpenAgain } from '../utils/openAgain.ts';

// Asked for as this module runs, not at the first render of <GameScene>: the title draws while it loads.
// The post chain waits its turn: the page fetches it beside the scene, and both import three.
const m = (n: string) => <T,>(v: T) => { ((window as any).__steps ??= []).push([n, performance.now()]); return v; };
m('scene code runs')(0);
rendererChosen.then(m('renderer chosen'));
const world = Promise.all([import('../GameScene.jsx').then(m('GameScene here')), askDevice().then(m('card tested')).then(() => rendererChosen), loadBlockTexels().then(m('texels'))]).then(async ([m, webgpu]) => {
  if (!webgpu) await import('../render/postChain.jsx');
  return m.GameScene;
});
// The bars, the compass and the notices stand over the world, so they come beside it and not before the title.
const bars = import('./HUD.tsx').then((m) => ({ default: m.HUD }));
// Neither waits for the other, and with one of them lost the page opens itself again. What is lost for good is thrown where it
// is rendered, to the error boundary; nothing else waits on it.
const both = orOpenAgain(Promise.all([world, bars]), { session: sessionStore(), reload: reloadPage, answers: lineAnswers });
const whole = <T,>(part: Promise<T>) => { const p = part.catch(() => both.then(() => part)); p.catch(() => {}); return p; };
const scene = whole(world), hud = whole(bars);
both.catch(() => {});
// oxlint-disable-next-line crafty/never -- without it there is no game: the page's own error screen says so
export const HUD = lazy(() => hud);

type Scene = Awaited<typeof scene>;

/** The game's canvas and everything in it. It mounts once its code is here and the renderer is chosen
 *  (render/rendererBackend.js), since the Canvas builds its renderer once, at mount. Kept in state rather than suspended
 *  on: React holds back what a Suspense boundary was waiting for until 300 ms after the last fallback anywhere, and the
 *  title shows one as it draws, so a page with the scene already in its cache would wait for nothing. */
export function GameScene(props: ComponentProps<Scene>) {
  const [loaded, setLoaded] = useState<{ Scene: Scene; error?: undefined } | { Scene?: undefined; error: unknown } | null>(null);
  useEffect(() => {
    let mounted = true;
    scene.then((Scene) => {
      if (!mounted) return;
      attemptBoot(sessionStore(), useGameStore.getState()._bootAttempt);
      setLoaded({ Scene });
    }, (error) => { if (mounted) setLoaded({ error }); });
    return () => { mounted = false; };
  }, []);
  if (loaded?.error) throw loaded.error;
  return loaded?.Scene ? createElement(loaded.Scene, props) : null;
}

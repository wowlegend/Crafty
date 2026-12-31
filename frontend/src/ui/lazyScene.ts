// lazyScene.js — the world's scene, off the page's entry. The title is text, buttons and the store; three, React Three
// Fiber, the post chain and Rapier are the scene's. Carried by the entry, their four megabytes had to arrive, parse and run
// before the first word of the title could draw. index.html asks for them at low priority beside the entry
// (vite.config.js preloadScene), so the world starts no later for it.
import { createElement, lazy, useEffect, useState, type ComponentProps } from 'react';
import { cardFound } from '../render/rendererBackend.ts';
import { askDevice } from '../render/askDevice.ts';
import { loadBlockTexels } from '../world/blockTexels.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { attemptInSight } from '../game/worldBoot.js';
import { sessionStore } from '../game/worldSwitch.ts';
import { reloadPage } from '../game/pageReload.ts';
import { lineAnswers, orOpenAgain } from '../utils/openAgain.ts';
import { NoCard, OrNoCard } from './NoCard.tsx';

// Asked for as this module runs, not at the first render of <GameScene>: the title draws while it loads. With no card to draw it nothing of the world is
// mounted, and in its place the page says what would help.
const world = Promise.all([import('../GameScene.jsx'), import('../render/webgpuRenderer.ts'), askDevice().then(() => cardFound), loadBlockTexels()]).then(([m, , card]) => (card ? m.GameScene : NoCard as unknown as typeof m.GameScene));
// The bars, the compass and the notices stand over the world, so they come beside it and not before the title, with who keeps count of what is played.
const bars = import('./InPlay.tsx');
// Neither waits for the other, and with one of them lost the page opens itself again. What is lost for good is thrown where it
// is rendered, to the error boundary; nothing else waits on it.
const both = orOpenAgain(Promise.all([world, bars]), { session: sessionStore(), reload: reloadPage, answers: lineAnswers });
const lost = new Set<unknown>();
const whole = <T,>(part: Promise<T>) => { const p = part.catch(() => both.then(() => part)); p.catch((error) => { lost.add(error); }); return p; };
/** Whether that is the game's own code, lost on the way, and says nothing of the world it was to show. */
export const codeLost = (error: unknown) => lost.has(error);
const scene = whole(world), inPlay = whole(bars);
both.catch(() => {});
// oxlint-disable-next-line crafty/never -- without it there is no game: the page's own error screen says so
export const InPlay = lazy(() => inPlay.then((m) => ({ default: m.InPlay }))), QuestKeeper = lazy(() => inPlay.then((m) => ({ default: m.QuestKeeper })));

type Scene = Awaited<typeof scene>;

/** The game's canvas and everything in it. It mounts once its code is here and it is known what draws
 *  (render/rendererBackend.js), since the Canvas builds its renderer once, at mount. Kept in state rather than suspended
 *  on: React holds back what a Suspense boundary was waiting for until 300 ms after the last fallback anywhere, and the
 *  title shows one as it draws, so a page with the scene already in its cache would wait for nothing. */
export function GameScene(props: ComponentProps<Scene>) {
  const [loaded, setLoaded] = useState<{ Scene: Scene; error?: undefined } | { Scene?: undefined; error: unknown } | null>(null);
  useEffect(() => {
    let mounted = true, end = () => {};
    scene.then((Scene) => {
      if (!mounted) return;
      end = attemptInSight(sessionStore(), useGameStore.getState()._bootAttempt);
      setLoaded({ Scene });
    }, (error) => { if (mounted) setLoaded({ error }); });
    return () => { mounted = false; end(); };
  }, []);
  if (loaded?.error) throw loaded.error;
  return loaded?.Scene ? createElement(OrNoCard, null, createElement(loaded.Scene, props)) : null;
}

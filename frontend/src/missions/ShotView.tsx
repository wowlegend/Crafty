// ShotView.tsx: what goes on round a filmed moment (shot.ts): the bars and the name under it (index.css), and the press that
// ends it early. render/shotView.ts moves the camera.
import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { t } from '../i18n/i18n.js';
import { keyOf } from '../input/bindings.ts';
import { worldNow } from '../game/worldClock.js';
import { cutAt, endShot, HOLD_MS, READ_MS } from './shot.ts';

const PASSES = new Set(['Space', 'Enter', 'Escape']);
/** A film that comes in the middle of a fight is met by a hand that is still striking: a click or a tap says how to end it, and the next within so
 *  long does. (A player lost the end of a boss fight to their own sword, 24 Dec 2026.) */
const AGAIN_MS = 2600;

export function Shot() {
  const shot = useGameStore((s) => s.missionShot);
  useEffect(() => {
    if (!shot) return undefined;
    const root = document.documentElement, body = document.body;
    root.dataset.shot = '1';
    const from = performance.now();
    let asked = -Infinity;
    const skip = (e: Event) => {
      const now = performance.now();
      if (now - from <= HOLD_MS) return;
      if (e.type !== 'keydown' && (now - asked < READ_MS || now - asked > AGAIN_MS)) {
        asked = now;
        body.dataset.shotSkip = t('mission.shot.skip');
        if (e.type !== 'touchstart') e.stopImmediatePropagation();
        return;
      }
      // A click or a key is the film's alone: the sword and the legs are live again as it ends, and would act on the same
      // press. A finger goes on to the stick it came down on.
      if (e.type !== 'touchstart') e.stopImmediatePropagation();
      endShot();
    };
    // The keys a player walks with are often down already: only a key that means "go on" ends it.
    const key = (e: KeyboardEvent) => { if (!e.repeat && (PASSES.has(e.code) || keyOf(e) === 'Space')) skip(e); };
    addEventListener('mousedown', skip, true);
    addEventListener('touchstart', skip, true);
    addEventListener('keydown', key, true);
    return () => {
      delete root.dataset.shot;
      delete body.dataset.shotTitle;
      delete body.dataset.shotSkip;
      removeEventListener('mousedown', skip, true);
      removeEventListener('touchstart', skip, true);
      removeEventListener('keydown', key, true);
    };
  }, [shot]);
  useEffect(() => endShot, []);
  useFrame(() => {
    if (!shot) return;
    const key = cutAt(shot, worldNow() - shot.at)?.cut.title, title = key ? t(key) : undefined;
    if (document.body.dataset.shotTitle === title) return;
    if (title) document.body.dataset.shotTitle = title; else delete document.body.dataset.shotTitle;
  });
  return null;
}

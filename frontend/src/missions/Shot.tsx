// Shot.tsx: what goes on round a filmed moment (shot.ts): the bars and the name under it (index.css), and the press that
// ends it early. render/shotView.ts moves the camera.
import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { t } from '../i18n/i18n.js';
import { worldNow } from '../game/worldClock.js';
import { cutAt, endShot, HOLD_MS } from './shotFrames.ts';

const PASSES = new Set(['Space', 'Enter', 'Escape']);

export function Shot() {
  const shot = useGameStore((s) => s.missionShot);
  useEffect(() => {
    if (!shot) return undefined;
    const root = document.documentElement, body = document.body;
    root.dataset.shot = '1';
    const from = performance.now();
    const skip = () => { if (performance.now() - from > HOLD_MS) endShot(); };
    // The keys a player walks with are often down already: only a key that means "go on" ends it.
    const key = (e: KeyboardEvent) => { if (!e.repeat && PASSES.has(e.code)) skip(); };
    addEventListener('pointerdown', skip);
    addEventListener('keydown', key);
    return () => {
      delete root.dataset.shot;
      delete body.dataset.shotTitle;
      removeEventListener('pointerdown', skip);
      removeEventListener('keydown', key);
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

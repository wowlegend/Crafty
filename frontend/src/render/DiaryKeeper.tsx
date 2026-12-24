// DiaryKeeper: tells the diary (render/runDiary.ts) of every frame the game draws in play, of what goes wrong, and of the
// page going away.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { playNow } from '../game/worldClock.ts';
import type { Tier } from './tierGovernor.ts';
import { KEEP_MS } from './runDiary.ts';
import { diary } from './thisRun.ts';

function onError(e: ErrorEvent) {
  const file = e.filename?.split(/[?#]/)[0].split('/').pop();
  diary.trouble(file ? `${e.message} (${file}:${e.lineno}:${e.colno})` : e.message);
}
function onRejection({ reason }: PromiseRejectionEvent) {
  let what = 'a promise failed';
  try { what = String(reason); } catch { /* an object with no words of its own */ }
  diary.trouble(what);
}

/** @param playing the canvas runs at its play pace: no title, no panel, a focused window (render/canvasPace.ts). */
export function DiaryKeeper({ playing }: { playing: boolean }) {
  const on = useRef(false);
  useLayoutEffect(() => { on.current = playing; diary.rest(); }, [playing]);
  useEffect(() => {
    const onVisibility = () => { diary.rest(); if (document.visibilityState === 'hidden') diary.keep(true); };
    const onHide = () => diary.keep(true);
    const timer = setInterval(() => diary.keep(document.visibilityState === 'hidden'), KEEP_MS);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      diary.keep(true); // the crash screen takes this down too, and a crash that was seen is no sudden end
      clearInterval(timer);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  useFrame(() => { if (on.current) diary.drawn(playNow(), useGameStore.getState().qualityTier as Tier); });
  return null;
}

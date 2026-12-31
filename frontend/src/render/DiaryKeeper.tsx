// DiaryKeeper: tells the diary (render/runDiary.ts) of every frame the game draws in play and of the page going
// away. What goes wrong it is told of by itself, from the page's first moment (thisRun.ts).
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { playNow } from '../game/worldClock.ts';
import type { Tier } from './tierGovernor.ts';
import { KEEP_MS } from './runDiary.ts';
import { diary } from './thisRun.ts';

/** @param playing the canvas runs at its play pace: no title, no panel, a focused window (render/canvasPace.ts). */
export function DiaryKeeper({ playing }: { playing: boolean }) {
  const on = useRef(false);
  useLayoutEffect(() => { on.current = playing; diary.rest(); }, [playing]);
  useEffect(() => {
    let going = false; // a page that goes is hidden after it has said so, and that one was ended by nobody
    const look = () => { const hidden = document.visibilityState === 'hidden'; diary.keep(hidden, hidden && !going); };
    const onVisibility = () => { diary.rest(); look(); };
    const onHide = () => { going = true; diary.keep(true); };
    const onShow = () => { going = false; };
    const timer = setInterval(look, KEEP_MS);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      diary.keep(true); // the crash screen takes this down too, and a crash that was seen is no sudden end
      clearInterval(timer);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  useFrame(() => { if (on.current) diary.drawn(playNow(), useGameStore.getState().qualityTier as Tier); });
  return null;
}

// thisRun.ts: the diary of the page that is open (render/runDiary.ts), with what it reads off the device and the renderer.
import { useGameStore } from '../store/useGameStore.jsx';
import { isTouchDevice } from '../input/touchDevice.js';
import { cardSpeed, own } from './deviceTier.ts';
import type { Tier } from './tierGovernor.ts';
import { contextLossCount, glInfo } from './glDiagnostics.js';
import { createDiary } from './runDiary.ts';
import type { Facts } from './runDiary.ts';

// Asked once: a page on its way out answers no to every media query.
const touch = isTouchDevice();

function facts(): Facts {
  const s = useGameStore.getState();
  const gl = glInfo();
  return {
    ceiling: s.qualityCeiling as Tier, speed: cardSpeed(), renderer: (gl?.renderer ?? 'unknown').slice(0, 120),
    canvas: [gl?.canvas[0] ?? 0, gl?.canvas[1] ?? 0], dpr: gl?.dpr ?? 0,
    screen: [globalThis.screen?.width ?? 0, globalThis.screen?.height ?? 0, globalThis.devicePixelRatio ?? 1],
    touch, cap: s.frameCap,
  };
}

export const diary = createDiary({ storage: own, facts, losses: contextLossCount });

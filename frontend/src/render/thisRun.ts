// thisRun.ts: the diary of the page that is open (render/runDiary.ts), with what it reads off the device and the renderer.
import { useGameStore } from '../store/useGameStore.jsx';
import { isTouchDevice } from '../input/touchDevice.js';
import { cardSpeed, own } from './deviceTier.ts';
import type { Tier } from './tierGovernor.ts';
import { cardMemory, contextLossCount, glInfo } from './glDiagnostics.js';
import { mobsQuery } from '../ecs/world.ts';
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

const NEAR_M = 30;
let was: { x: number; z: number; at: number } | null = null, most = 0;
/** What a page that is ended without a word was in the middle of. A phone ends one that holds too much, so what is on the
 *  card is told too: it is the part of the memory every browser lets the page count. */
function doing() {
  const s = useGameStore.getState(), eye = s.gameCamera?.position, now = performance.now();
  const near = eye ? mobsQuery.entities.filter((m) => !m.passive && Math.hypot(m.position.x - eye.x, m.position.z - eye.z) < NEAR_M).length : 0;
  const speed = eye && was && now > was.at ? (Math.hypot(eye.x - was.x, eye.z - was.z) * 1000) / (now - was.at) : 0;
  if (eye) was = { x: eye.x, z: eye.z, at: now };
  const card = cardMemory();
  most = Math.max(most, card);
  return [s.isDay ? 'day' : 'night', `${near} foes near`, `moving ${speed.toFixed(0)} m/s`, `${card} MB on the card (most ${most})`].join(', ');
}

export const diary = createDiary({ storage: own, facts, losses: contextLossCount, doing });

function onError(e: ErrorEvent) {
  const file = e.filename?.split(/[?#]/)[0].split('/').pop();
  diary.trouble(file ? `${e.message} (${file}:${e.lineno}:${e.colno})` : e.message);
}
function onRejection({ reason }: PromiseRejectionEvent) {
  let what = 'a promise failed';
  try { what = String(reason); } catch { /* an object with no words of its own */ }
  diary.trouble(what);
}
// From here on and not from the first frame: what breaks as the world loads is what one most wants to read.
globalThis.addEventListener?.('error', onError);
globalThis.addEventListener?.('unhandledrejection', onRejection);

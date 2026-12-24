// FriendHook.tsx: a friend's hook, as their own page tells of it (net/ways.ts): the line out of their hand, its bite, and both sounds.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { registerVoices } from '../audio/SoundManager.jsx';
import { worldDelta } from '../game/worldClock.ts';
import { soon } from '../net/ways.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { HOOK } from './hook.ts';
import { Rope, type LineOut } from './HookLine.tsx';
import { TRAVEL_VOICES } from './voices.ts';

registerVoices(TRAVEL_VOICES);

/** One that goes further than this at once was thrown anew. */
const ANEW_M = 3;
const _from = new THREE.Vector3();

/** The line of a friend whose hand is at `hand`, thrown at `hook()`. */
export default function FriendHook({ hook, hand }: { hook: () => (Point & { bitten: boolean }) | null; hand: (camera: THREE.PerspectiveCamera, out: THREE.Vector3) => THREE.Vector3 }) {
  const out = useRef<LineOut>({ line: 0, hx: 0, hy: 0, hz: 0 }).current, was = useRef({ bitten: false, mps: 0 }).current;
  useFrame(({ camera }, delta) => {
    const to = hook(), dt = worldDelta(delta);
    if (!to) { out.line = 0; was.bitten = false; return; }
    const say = (name: 'hookShot' | 'hookBite', at: readonly [number, number, number], reach: number) => useGameStore.getState().playSpatialSound?.(name, at, 1, reach);
    if (!out.line || (was.bitten && !to.bitten) || Math.hypot(to.x - out.hx, to.y - out.hy, to.z - out.hz) > ANEW_M) {
      const from = hand(camera as THREE.PerspectiveCamera, _from);
      Object.assign(out, { line: 0.001, hx: to.x, hy: to.y, hz: to.z });
      was.mps = HOOK.shot / Math.max(1, Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
      say('hookShot', [from.x, from.y, from.z], 16);
    }
    was.bitten = to.bitten;
    const flown = out.line;
    // It bites here when it has bitten there: their page says so a moment after it did, and a bite in the empty air would be no bite.
    out.line = Math.min(to.bitten ? 1 : 0.98, out.line + was.mps * dt);
    if (out.line >= 1 && flown < 1) say('hookBite', [to.x, to.y, to.z], 40);
    const k = soon(dt);
    out.hx += (to.x - out.hx) * k; out.hy += (to.y - out.hy) * k; out.hz += (to.z - out.hz) * k;
  });
  return <Rope of={out} hand={hand} />;
}

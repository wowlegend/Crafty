import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { realDelta } from '../game/worldClock.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { capsNear, type StandingCap } from '../world/capsNear.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { sunDirRef } from './mood.js';

/** How far a cap's light is seen on the ground, metres, and how far off the player it is lit at all. */
const REACH_M = 15, LIT_M = 34;
/** A second or so to come up under a cap, half of it to go out under the last. */
const EASE = 2.2;

/** The one or two of `caps` nearest to `p` that are tall and not too far, in the order of `held` where it has them already, so that no light jumps when they change places. */
export function capsToLight(caps: readonly StandingCap[], p: Readonly<{ x: number; z: number }>, held: readonly (StandingCap | null)[]): (StandingCap | null)[] {
  const away = (c: StandingCap) => Math.hypot(c.x - p.x, c.z - p.z), same = (a: StandingCap | null, b: StandingCap) => a?.x === b.x && a.z === b.z;
  const nearest = caps.filter((c) => c.kind === 'bigcap' && away(c) < LIT_M).sort((a, b) => away(a) - away(b)).slice(0, held.length);
  const kept = held.map((h) => nearest.find((c) => same(h, c)) ?? null), others = nearest.filter((c) => !kept.includes(c));
  return kept.map((c) => c ?? others.shift() ?? null);
}

/** What a great mushroom's gills throw by night on the ground, the water and whoever stands under them (trees/treeNodeMaterial.ts capLight is
 *  their own shine): the nearest two ask the pool for a light, the nearest one at the lowest quality, where the pool holds two in all. */
export function CapLights() {
  const n = useGameStore((s) => s.qualityTier) === 'low' ? 1 : 2;
  const anchors = useRef<(Group | null)[]>([]), requests = useRef([makeLightRequest(), makeLightRequest()]), held = useRef<(StandingCap | null)[]>([]);
  useEffect(() => {
    const offs = requests.current.map((r) => { r.color.set('#3fe6ff'); return registerPooledLight(r); });
    return () => { for (const off of offs) off(); };
  }, []);
  useFrame(({ camera }, delta) => {
    const dt = realDelta(delta);
    const night = Math.min(1, Math.max(0, (0.08 - sunDirRef.current.y) / 0.24)), all = requests.current;
    if (!night && !all.some((r) => r.intensity)) return;
    const p = playerPoint(camera.position);
    held.current = Array.from({ length: n }, (_, i) => held.current[i] ?? null);
    const next = night ? capsToLight(capsNear(p.x, p.z), p, held.current) : [];
    all.forEach((r, i) => {
      const c = held.current[i] ?? null, to = next[i] ?? null;
      if (to && to.x === c?.x && to.z === c.z) r.intensity += (night * 7 - r.intensity) * Math.min(1, dt * EASE);
      else if ((r.intensity *= 1 - Math.min(1, dt * EASE * 2)) < 0.05) { r.intensity = 0; if (i < n) held.current[i] = to; }
      const at = anchors.current[i];
      if (!c || !at) return;
      // Between its stem and the player, so that the side they see is the lit one.
      const out = (c.wide * 0.8) / Math.max(1, Math.hypot(c.x - p.x, c.z - p.z));
      r.anchor = at; r.distance = REACH_M; r.decay = 1.45;
      at.position.set(c.x + (p.x - c.x) * out, c.y + c.top - c.deep - 1.1, c.z + (p.z - c.z) * out);
    });
  });
  return <>{[0, 1].map((i) => <group key={i} ref={(g) => { anchors.current[i] = g; }} />)}</>;
}

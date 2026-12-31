import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, type Group } from 'three';
import { realDelta } from '../game/worldClock.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { capsNear, type StandingCap } from '../world/capsNear.ts';
import { CapSpores, SHED } from './capSpores.ts';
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

/** The second shape of the tall ones is the lilac one (trees/growTree.ts), and shines violet. */
const VIOLET = 1, SEA = new Color('#3fe6ff'), LILAC = new Color('#a86bff');

/** What a great mushroom's gills throw by night on the ground, the water and whoever stands under them (trees/treeNodeMaterial.ts capLight is
 *  their own shine): the nearest two ask the pool for a light, the nearest one at the lowest quality, where the pool holds two in all. And what sinks from
 *  the gills of the nearest few (capSpores.ts). */
export function CapLights() {
  const tier = useGameStore((s) => s.qualityTier), n = tier === 'low' ? 1 : 2;
  const anchors = useRef<(Group | null)[]>([]), requests = useRef([makeLightRequest(), makeLightRequest()]), held = useRef<(StandingCap | null)[]>([]);
  const spores = useMemo(() => new CapSpores(), []), shed = useRef<{ cap: StandingCap | null; much: number }[]>(Array.from({ length: SHED }, () => ({ cap: null, much: 0 })));
  useEffect(() => () => spores.dispose(), [spores]);
  useEffect(() => {
    const offs = requests.current.map((r) => registerPooledLight(r));
    return () => { for (const off of offs) off(); };
  }, []);
  useFrame(({ camera }, delta) => {
    const dt = realDelta(delta);
    const night = Math.min(1, Math.max(0, (0.08 - sunDirRef.current.y) / 0.24)), all = requests.current;
    if (!night && !spores.mesh.visible && !all.some((r) => r.intensity)) return;
    const p = playerPoint(camera.position), caps = night ? capsNear(p.x, p.z) : [];
    held.current = Array.from({ length: n }, (_, i) => held.current[i] ?? null);
    const next = capsToLight(caps, p, held.current);
    all.forEach((r, i) => {
      const c = held.current[i] ?? null, to = next[i] ?? null;
      if (to && to.x === c?.x && to.z === c.z) r.intensity += (night * 7 - r.intensity) * Math.min(1, dt * EASE);
      else if ((r.intensity *= 1 - Math.min(1, dt * EASE * 2)) < 0.05) { r.intensity = 0; if (i < n) held.current[i] = to; }
      const at = anchors.current[i];
      if (!c || !at) return;
      // Between its stem and the player, so that the side they see is the lit one.
      const out = (c.wide * 0.8) / Math.max(1, Math.hypot(c.x - p.x, c.z - p.z));
      r.color.copy(c.shape === VIOLET ? LILAC : SEA);
      r.anchor = at; r.distance = REACH_M; r.decay = 1.45;
      at.position.set(c.x + (p.x - c.x) * out, c.y + c.top - c.deep - 1.1, c.z + (p.z - c.z) * out);
    });
    const sheds = capsToLight(caps, p, shed.current.map((s) => s.cap));
    shed.current.forEach((s, i) => {
      const to = sheds[i] ?? null;
      if (to && to.x === s.cap?.x && to.z === s.cap.z) s.much += (night - s.much) * Math.min(1, dt * EASE);
      else if ((s.much *= 1 - Math.min(1, dt * EASE * 2)) < 0.02) { s.much = 0; s.cap = to; }
      if (s.cap) spores.set(i, s.cap.x, s.cap.y, s.cap.z, s.cap.top - s.cap.deep, s.cap.wide, s.much, s.cap.shape === VIOLET);
    });
    spores.show(shed.current.some((s) => s.much > 0), tier);
  });
  return <><primitive object={spores.mesh} />{[0, 1].map((i) => <group key={i} ref={(g) => { anchors.current[i] = g; }} />)}</>;
}

// whoWalks.ts: whose feet leave a trail (tracks.ts), and on what: natural snow and sand, not a floor somebody laid there.
import type { Camera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { alliesQuery, companionsQuery, mobsQuery } from '../ecs/world.ts';
import type { Ally, Mob } from '../ecs/entity.ts';
import { feetOf } from '../combat/blowPath.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { groundUnder } from '../motion/ground.ts';
import { players, type Player } from '../net/players.ts';
import { EYE_OVER_SOLES_M } from '../net/play.ts';
import { carries, RIDDEN } from '../pets/mounts.ts';
import { riding } from '../pets/ride.ts';
import { isBeast } from '../render/beastForms.ts';
import { skyFrameRef } from '../render/mood.ts';
import { trodden } from '../render/trodden.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { herdsLive } from '../world/HerdsView.tsx';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { SEEN_M, Tracks, type Loose, type Walker } from './tracks.ts';

export const looseUnder: Loose = (x, z, y) => {
  const { surfaceBlock, groundY } = surfaceBlockUnderfoot(x, z), kind = surfaceBlock === BLOCK_ID.snow ? 'snow' : surfaceBlock === BLOCK_ID.sand ? 'sand' : null;
  if (!kind) return null;
  const at = groundUnder(x, z, y + 0.4);
  // The land's own top is half a metre over that number, give or take; anything else was built there, or dug.
  if (at === null || at < SEA_LEVEL + 0.72 || Math.abs(at - groundY - 0.5) > 0.85) return null;
  return { y: at, kind, shore: at < SEA_LEVEL + 1.35 };
};

const HOOVED = new Set(['pig', 'cow']);
type Gait = Pick<Walker, 'foot' | 'size' | 'wide' | 'long'>;
const HERO: Gait = { foot: 'boot', size: 0.4, wide: 0.14, long: 0 }, BEAST: Gait = { foot: 'paw', size: 0.62, wide: 0.32, long: 0.7 }, SADDLE: Gait = { foot: 'paw', size: 0.32, wide: 0.24, long: 0.6 };
const gaits = new Map<string, Gait | null>();
/** How a creature of `type` walks, by the body the game sizes it by. Null for one that hovers. */
export function gaitOf(type: string): Gait | null {
  let g = gaits.get(type);
  if (g !== undefined) return g;
  const m = MOB_TYPES[type];
  if (!m) return null; // its chunk is still on its way
  const [across, tall, along] = m.bodySize, crawls = type === 'spider' || m.legMode === 'spider', four = along > tall * 0.95;
  if (m.float) g = null;
  else if (crawls) g = { foot: 'point', size: 0.11, wide: across * 0.75, long: along * 0.45 };
  else if (four) g = { foot: HOOVED.has(type) ? 'hoof' : 'paw', size: Math.min(0.7, 0.16 + across * 0.2), wide: across * 0.26, long: along * 0.32 };
  else g = { foot: m.creature ? 'paw' : 'boot', size: Math.min(0.8, 0.2 + across * 0.25), wide: across * 0.2, long: 0 };
  gaits.set(type, g);
  return g;
}

/** What a player walks on: their own feet, a beast's or their hound's. Null on a creature, which is one of the squad and leaves its own. */
export function feetUnder(p: Pick<Player, 'self' | 'ways'> & { beast?: string | null }): Gait | null {
  const mount = p.self ? riding() : RIDDEN[p.ways?.ride?.[0] ?? -1];
  if (mount) return carries(mount) ? null : SADDLE;
  return (p.self ? useGameStore.getState().beastFormActive : isBeast(p.beast)) ? BEAST : HERO;
}

/** One of a great herd, for each metre of its size. */
const HERD: Gait = { foot: 'hoof', size: 0.3, wide: 0.2, long: 0.62 };

/** Who has walked since the last frame leaves their trail, seen from `camera`. */
export function makeTrails() {
  const tracks = new Tracks(looseUnder, groundUnder, (t) => { trodden.press(t); }), one = { x: 0, y: 0, z: 0 } as Walker;
  const walk = (who: unknown, x: number, y: number, z: number, g: Gait, k = 1) => { one.x = x; one.y = y; one.z = z; one.foot = g.foot; one.size = g.size * k; one.wide = g.wide * k; one.long = g.long * k; tracks.walks(who, one); };
  return (dt: number, camera: Camera, renderer: WebGPURenderer) => {
    const e = camera.matrixWorld.elements, near = (p: { x: number; z: number }) => (p.x - e[12]) ** 2 + (p.z - e[14]) ** 2 < SEEN_M * SEEN_M, st = useGameStore.getState();
    for (const p of players()) {
      const g = p.alive && near(p) ? feetUnder(p) : null;
      if (g) walk(p.id, p.x, p.y - EYE_OVER_SOLES_M, p.z, g);
    }
    for (const all of [mobsQuery, alliesQuery, companionsQuery] as const) for (const m of all.entities as readonly (Mob | Ally)[]) {
      const g = near(m.position) ? gaitOf(m.baseType ?? m.type) : null;
      if (g) walk(m, m.position.x, feetOf(m), m.position.z, g);
    }
    for (const b of herdsLive.herd?.beasts ?? []) if (near(b)) walk(b, b.x, b.y, b.z, HERD, b.size);
    tracks.step(dt);
    trodden.update(renderer, st.qualityTier, dt, e[12], e[14], skyFrameRef.current.keyDir);
  };
}

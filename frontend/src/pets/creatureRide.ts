// creatureRide.ts: the last shape of a creature carries its player (mounts.ts), as the grown storm pup does (petBrain.ts): the talk key beside it, and the same key to come
// down; the first time it is patted first. It is one of the squad the while, so its body is the squad's own, put under the rider each frame it is drawn (render/MobModel.tsx), and friends see it there.
import type { Camera } from 'three';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import type { Ally } from '../ecs/entity.ts';
import { alliesQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Line } from '../i18n/i18n.ts';
import { bodySizeOf } from '../game/mobSlide.ts';
import { reshaped } from '../powers/form.ts';
import { eyeOf } from '../render/playerEye.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { atHand } from './atHand.ts';
import { contents, patMate, patting } from './creaturePat.ts';
import { MOUNTS, RIDDEN, carries, type MountKind } from './mounts.ts';
import { deckPet } from './petAboard.ts';
import { dismount, mount, onRide, rideNow, riding } from './ride.ts';

const REACH_M = 2.2;
let under: Ally | null = null;

/** The one that would carry them from here. */
function atTheHand(): (Ally & { type: MountKind }) | null {
  const s = useGameStore.getState();
  if (riding() || s.beastFormActive || reshaped() || deckPet.on || (s.shipState && !['near', 'call', 'sky', 'aloft'].includes(s.shipState)) || (s.fightSize ?? 0) > 0) return null;
  const first = patting();
  if (first && carries(first.type)) return first as Ally & { type: MountKind };
  for (const a of alliesQuery.entities) {
    const { x, y, z } = a.position;
    if (carries(a.type) && !a.riseFor && atHand({ x, y: y - 0.5, z }, REACH_M + bodySizeOf(a)[0] / 2)) return a as Ally & { type: MountKind };
  }
  return null;
}
/** The line for what climbOn would do from here, or null. */
export const climbOffer = (): Line | null => { const a = atTheHand(); return a && (a === patting() ? 'act.mate' : 'act.climb'); };

/** The talk verb beside it: a pat for one that waits for it, and up into the saddle. True when the press was its. */
export function climbOn(): boolean {
  const a = atTheHand(), s = useGameStore.getState();
  if (!a) return false;
  if (a === patting()) return patMate();
  contents(a);
  const m = s.gameCamera?.matrixWorld.elements;
  mount(a.type, m ? Math.atan2(m[8], m[10]) : 0);
  under = a;
  a.carries = (camera) => carry(a, camera);
  s.playSpatialSound?.('bind', [a.position.x, a.position.y, a.position.z], 1.2, 20);
  s.addNotification?.('pup.ride.down', 'info');
  return true;
}
function carry(a: Ally, camera: Camera) {
  const r = rideNow(), kind = r.on;
  if (!kind || under !== a || useGameStore.getState().isAlive === false) { dismount(); return; }
  const eye = eyeOf(camera).position, { back } = MOUNTS[kind];
  a.position.set(eye.x - Math.sin(r.heading) * back, eye.y - EYE_HEIGHT_M - 0.9 - r.eye + 0.5, eye.z - Math.cos(r.heading) * back);
  a.rotation = r.heading + Math.PI;
  a.snapSync = true;
}

/** Where a friend is, on foot or in a saddle, is told by the eye they would have on foot. */
GameMethods.underRider = ({ x, y, z, ways: { ride } }) => {
  const type = ride && RIDDEN[ride[0]!], way = (ride?.[2] ?? 0) / 100;
  return type && carries(type) ? { type, x: x - Math.sin(way) * MOUNTS[type].back, y: y - EYE_HEIGHT_M - 0.4, z: z - Math.cos(way) * MOUNTS[type].back } : null;
};

// Down again, by the key (petBrain.ts touchPet), a fall or another mount: it stands where it stopped. Fused, let go or in another world it is gone from under them.
onRide(() => { if (under && riding() !== under.type) { under.carries = null; under = null; } });
alliesQuery.onEntityRemoved.subscribe((a) => { if (a === under) dismount(); });

// fall.ts: how it comes and goes. It comes out of fire: what it ends in, the other way about. And the kill. The encounter has ended and the dragon is still drawn, falling on the world's clock, so that it goes down in the killing
// blow's slow motion. Nothing steps, flies or fires, and nothing can target it. The fire it had in it breaks out through its hide as it goes down, and once it
// lies still eats it from within (render/mobNodeMaterials.ts `burnt`), until there is nothing but sparks going up.
import { Vector3, type Object3D } from 'three';
import { DRAGON_HEARD_M } from '../audio/dragonVoice.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { DRAGON_DEATH_S, dragonFalls } from '../game/slowMo.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { fireWithin } from '../render/lightWithin.ts';
import { LANDED_Y } from './flight.ts';
import { clearShots } from './shots.tsx';
import { FELT_M } from './deeds.ts';
import { showMark } from './GroundMarks.tsx';
import { finite, type Self } from './self.ts';

/** When it starts to burn away, and by when it has, ms after the kill. Who takes the body off waits for the end of it (encounter.ts DYING_MS). */
const BURNS_MS = DRAGON_DEATH_S * 1000 - 350, GONE_MS = DRAGON_DEATH_S * 1000 + 850;
/** How far down it is when the ground feels it: it is still sinking then, slower and slower. */
const MEETS = 0.94;
const _bone = new Vector3();

/** It is whole this long after it came, ms. */
const COMES_MS = 1500;
const boneOf = (d: Self) => { d.felled.bones = []; d.group?.traverse((o: Object3D) => { if ((o as Object3D & { isBone?: boolean }).isBone) d.felled.bones.push(o); }); };
/** Its first moments in the world, after it was stepped: a body of fire over the lair, that closes into a dragon. */
export function stepArrival(d: Self, now: number) {
  const { felled, group } = d;
  if (!group || felled.whole) return;
  if (!felled.bones.length) boneOf(d);
  if (!felled.bones.length) return; // its body is not here yet
  felled.cameAt ||= felled.at = now;
  const k = Math.max(0, 1 - (now - felled.cameAt) / COMES_MS);
  group.traverse((o) => { o.userData.burnt = k * k * (3 - 2 * k); });
  bleeds(d, group.position, Math.min(0.1, (now - felled.at) / 1000), k);
  felled.at = now;
  if (k === 0) felled.whole = true;
}

/** The fire in it shows where its hide is broken: with `left` of its health. */
export function stepWounds({ felled, group }: Self, left: number, now: number) { if (group && felled.whole) fireWithin(group, left, bossCombat.hitAt, now, felled.within); }

/** The fire that leaves it, `k` of the way through: out of its back and its flanks, then up off all of it, with what is left of it in sparks. */
function bleeds({ fire, felled }: Self, { x, y, z }: Vector3, dt: number, k: number) {
  const { bones } = felled;
  for (let n = Math.random() + dt * (60 + 130 * k); bones.length && n >= 1; n--) {
    bones[Math.floor(Math.random() * bones.length)]!.getWorldPosition(_bone);
    const ax = _bone.x - x, ay = _bone.y - y + 0.8, az = _bone.z - z, far = Math.hypot(ax, ay, az) || 1, v = 3 + 4 * (1 - k);
    fire.spark(_bone.x, _bone.y, _bone.z, ax / far * v, Math.abs(ay / far) * v + 1.5, az / far * v, 1.3 + k, 0.55, Math.random() < 0.35 ? 'violet' : 'flame', 3);
    if (Math.random() < 0.5 + k) fire.spark(_bone.x, _bone.y, _bone.z, ax / far * 2, 2 + Math.random() * 4, az / far * 2, 0.12, 1.5, 'ember', 1.2);
    if (k > 0.3 && Math.random() < 0.25) fire.spark(_bone.x, _bone.y + 0.6, _bone.z, 0, 1.6, 0, 2.6, 1.8, 'smoke', 0.8);
  }
}

export function stepFall(d: Self) {
  const at = d.at.current, { group } = d;
  if (!at || !group) return;
  clearShots(d);
  bossCombat.active = false;
  bossCombat.move = null;
  showMark(d, null); // the blow it warned of will not come
  if (!bossCombat.dyingAt) {
    bossCombat.dyingAt = d.felled.at = worldNow();
    d.felled.down = false; boneOf(d);
    d.fire.burst(at[0], at[1] + 1, at[2], 30, 11, 2.6, 0.7);
    d.fire.burst(at[0], at[1] + 1, at[2], 40, 13, 0.16, 1.6, 'ember', -5);
    useGameStore.getState().playSpatialSound?.('death:dragon', at, 1, DRAGON_HEARD_M);
  }
  const now = worldNow(), since = now - bossCombat.dyingAt, fall = dragonFalls(since), [x, y, z] = at;
  const ground = useGameStore.getState().getMobGroundLevel?.(x, z);
  const floor = finite(ground) ? ground + LANDED_Y : y;
  // It dies by its own clip (pose.ts), level and on the ground: it falls toward what is below it, never up into the air.
  group.position.set(x, y - Math.max(0, y - floor) * fall, z);
  group.rotation.x = d.lean.pitch * (1 - fall);
  group.rotation.z = d.lean.roll * (1 - fall);
  if (fall > MEETS && !d.felled.down) {
    d.felled.down = true;
    const s = useGameStore.getState(), p = s.playerPosition;
    d.fire.burst(x, floor - LANDED_Y + 1.1, z, 60, 15, 3.6, 1.3, 'dust', -3);
    if (Math.hypot(p.x - x, p.z - z) < FELT_M) s.triggerCameraShake?.(1.6);
    s.playSpatialSound?.('slam', [x, floor, z], 0.5, DRAGON_HEARD_M);
  }
  const k = Math.min(1, Math.max(0, (since - BURNS_MS) / (GONE_MS - BURNS_MS)));
  if (k > 0) group.traverse((o) => { o.userData.burnt = k; delete o.userData.ash; });
  else fireWithin(group, 0, bossCombat.hitAt, now, d.felled.within);
  group.visible = k < 1;
  if (k < 1) bleeds(d, group.position, Math.min(0.1, (now - d.felled.at) / 1000), k);
  d.felled.at = now;
}

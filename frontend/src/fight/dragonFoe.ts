// dragonFoe.ts: the Shadow Dragon as one who can be fought blade to body: its limbs as rods, where its bones have them now, and the give a
// blow puts on it. A hero reaches its legs, its belly and, when it bites, its jaws; the limb nearest to them is the one they face.
import type { Object3D } from 'three';
import { BOSS_TARGET_ID, bossCombat } from '../game/bossCombat.ts';
import { worldNow } from '../game/worldClock.ts';
import { Bend } from './bend.ts';
import type { Capsule } from './contact.ts';
import { makeFighter, wrap, type Fighter } from './fighter.ts';
import type { Blow, Move, Vec3 } from './types.ts';

/** One who is no monster of the field and is fought all the same. */
export interface Great {
  readonly f: Fighter;
  readonly bend: Bend;
  /** Puts it where it is now, as `me`, who looks along `look`, meets it: false while no blade could. `keeps`: the limb it is about to be struck on stays the one. */
  stands(me: Vec3, look: number, keeps: boolean): boolean;
  /** `share` of the weapon's own damage. Says whether that killed it or broke its footing. */
  hurt: ((share: number, blow: Blow, move: Move) => 'killed' | 'broke' | null) | null;
  /** How far an eye gets from `from` along `dir` (world) before this body is in its way: `far` where it is not. */
  clear(from: Vec3, dir: Vec3, far: number): number;
  /** The blow it was turned away from throws it open. */
  parried(): void;
  /** Until then (performance.now) its body stands still, in the blade. */
  heldUntil: number;
  /** Whether a blow that says it is from `source` is its own, and what a guard can do about it. */
  answersFor(source: string): 'yes' | 'heavy' | 'throws' | null;
}

type Rod = readonly [from: string, to: string, r: number, part: Capsule['part'], past?: number];
const RODS: readonly Rod[] = [
  ['neck2', 'head', 0.42, 'head', 0.85],
  ['neck', 'neck2', 0.4, 'body'],
  ['hips', 'chest', 0.95, 'body'],
  ['arm_L', 'fore_L', 0.34, 'legs'], ['fore_L', 'hand_L', 0.27, 'legs', 0.25], ['arm_R', 'fore_R', 0.34, 'legs'], ['fore_R', 'hand_R', 0.27, 'legs', 0.25],
  ['thigh_L', 'shin_L', 0.46, 'legs'], ['shin_L', 'foot_L', 0.28, 'legs', 0.2], ['thigh_R', 'shin_R', 0.46, 'legs'], ['shin_R', 'foot_R', 0.28, 'legs', 0.2],
  ['tail0', 'tail2', 0.42, 'body'], ['tail2', 'tail5', 0.3, 'body'],
];
/** No arm of a hero's is as high up as this, metres over the soles. */
const HIGHEST_M = 2.7;
const TURNS: Readonly<Record<string, 'yes' | 'heavy' | 'throws'>> = {
  'Shadow Dragon Bite': 'yes', 'Shadow Dragon Fire': 'yes', 'Shadow Dragon Tail': 'throws', 'Shadow Dragon Shockwave': 'heavy',
  'Shadow Dragon Dive': 'throws', 'Shadow Dragon Dive-Bomb': 'throws', 'Shadow Dragon Charge': 'throws',
};

type Loose = { a: [number, number, number]; b: [number, number, number]; r: number; part: Capsule['part'] };
const loose = (r: number, part: Capsule['part']): Loose => ({ a: [0, 0, 0], b: [0, 0, 0], r, part });

class DragonFoe implements Great {
  readonly bend = new Bend(3.4);
  readonly f = makeFighter(BOSS_TARGET_ID, 1, { mass: 7, material: 'chitin' });
  heldUntil = 0;
  hurt: Great['hurt'] = null;
  private bones: Map<string, Object3D> | null = null;
  private readonly rods = RODS.map(([, , r, part]) => loose(r, part));
  /** Its shape as a blow meets it: the limb faced first, then the head, then the rest. */
  private readonly shape: Loose[] = [];
  private faced = 0;
  private from = new Map<Object3D, { x: number; y: number; z: number; w: number }>();

  /** The drawn body's bones, or null when it goes: until there are any it is the three points its record has. */
  wear(root: Object3D | null) {
    this.bones = root && new Map([...new Set(RODS.flatMap(([a, b]) => [a, b])), 'spine'].map((n) => [n, root.getObjectByName(n)] as const).filter((x): x is [string, Object3D] => !!x[1]));
  }

  stands(me: Vec3, look: number, keeps: boolean) {
    const rec = bossCombat, { f, rods, shape } = this;
    f.dead = !(rec.health > 0);
    if (!rec.active || f.dead || rec.airborne || Math.hypot(rec.position.x - me.x, rec.position.z - me.z) > 11) return false;
    let n = 0;
    if (this.bones) for (const [i, [a, b, , , past = 0]] of RODS.entries()) {
      const p = this.bones.get(a)?.matrixWorld.elements, q = this.bones.get(b)?.matrixWorld.elements, rod = rods[i];
      if (!p || !q || !rod) continue;
      const long = Math.hypot(q[12] - p[12], q[13] - p[13], q[14] - p[14]) || 1, k = 1 + past / long;
      for (let j = 0; j < 3; j++) { rod.a[j] = p[12 + j]; rod.b[j] = p[12 + j] + (q[12 + j] - p[12 + j]) * k; }
      n = i + 1;
    } else {
      const [head, chest, hips] = rec.hitPoints;
      for (const [i, [p, q]] of ([[chest, head], [chest, chest], [hips, chest]] as const).entries()) {
        const rod = rods[i];
        rod.a[0] = p.x; rod.a[1] = p.y; rod.a[2] = p.z; rod.b[0] = q.x; rod.b[1] = q.y; rod.b[2] = q.z;
        n = 3;
      }
    }
    // The limb a hero there has before them: the nearest their arm gets to, and rather one they look at.
    let least = Infinity, on = { x: rec.position.x, y: me.y + 1.2, z: rec.position.z };
    for (let i = 0; i < n; i++) {
      const { a, b, r } = rods[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = dx * dx + dy * dy + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((me.x - a[0]) * dx + (me.y + 1.2 - a[1]) * dy + (me.z - a[2]) * dz) / len));
      const x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t, far = Math.max(0, Math.hypot(x - me.x, z - me.z) - r);
      if (y - r > me.y + HIGHEST_M || y + r < me.y - 0.6) continue;
      // A leg before the belly over it: what is at the height of an arm is what an arm strikes.
      const cost = keeps && i === this.faced ? -1 : far + Math.abs(wrap(Math.atan2(x - me.x, z - me.z) - look)) * 1.3 + Math.max(0, y - r - me.y - 1.3) * 2.5;
      if (cost < least) { least = cost; this.faced = i; on = { x, y, z }; }
    }
    if (least === Infinity) return false;
    // Its body space: about that point, on the hero's own ground, and turned as it is.
    const c = Math.cos(rec.yaw), s = Math.sin(rec.yaw), own = (p: [number, number, number]) => {
      const x = p[0] - on.x, z = p[2] - on.z;
      p[0] = x * c - z * s; p[1] -= me.y; p[2] = x * s + z * c;
    };
    for (let i = 0; i < n; i++) { own(rods[i].a); own(rods[i].b); }
    shape.length = 0;
    shape.push(rods[this.faced], rods[0]);
    for (let i = 1; i < n; i++) if (i !== this.faced) shape.push(rods[i]);
    f.shape = shape;
    f.x = on.x; f.z = on.z; f.y = me.y; f.yaw = rec.yaw; f.aim = on.y - me.y;
    // It answers to its own machine: nothing of a blow stays on it here but the bend.
    f.reaction = null; f.move = null; f.slide.x = f.slide.z = 0; f.poise = 0; f.up = 0;
    return true;
  }

  clear(from: Vec3, dir: Vec3, far: number) {
    const { f, shape } = this;
    if (!bossCombat.active || f.dead || bossCombat.airborne || Math.hypot(bossCombat.position.x - from.x, bossCombat.position.z - from.z) > 11) return far;
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    for (const { a, b, r } of shape) for (let i = 0; i < 4; i++) {
      // Balls along the limb are near enough to a rod for an eye.
      const u = i / 3, lx = a[0] + (b[0] - a[0]) * u, ly = a[1] + (b[1] - a[1]) * u, lz = a[2] + (b[2] - a[2]) * u;
      const x = f.x + lx * c + lz * s - from.x, y = f.y + ly - from.y, z = f.z - lx * s + lz * c - from.z;
      const along = x * dir.x + y * dir.y + z * dir.z, off = x * x + y * y + z * z - along * along, wide = r + 0.35;
      if (along > 0 && off < wide * wide) far = Math.min(far, Math.max(0, along - Math.sqrt(wide * wide - off)));
    }
    return far;
  }

  parried() {
    const rec = bossCombat, now = worldNow();
    rec.windupUntil = 0;
    if (now >= rec.immuneUntil) rec.staggerUntil = Math.max(rec.staggerUntil, now + 1700);
  }

  answersFor(source: string) { return bossCombat.active ? TURNS[source] ?? null : null; }

  /** After its clip has posed it: the bend goes on top, and comes off again before the next pose. */
  lay(bones: Parameters<Bend['lay']>[0], dt: number, real: number) {
    const { bend, from } = this;
    if (bend.still) return;
    bend.step(dt, real);
    for (const b of [bones.hips, bones.spine, bones.chest, bones.neck, bones.head, bones.arm_L, bones.arm_R]) if (b) from.set(b, { x: b.quaternion.x, y: b.quaternion.y, z: b.quaternion.z, w: b.quaternion.w });
    bend.lay(bones, 1, false);
  }
  lift() {
    for (const [b, q] of this.from) b.quaternion.set(q.x, q.y, q.z, q.w);
    this.from.clear();
  }
}

export const dragonFoe = new DragonFoe();

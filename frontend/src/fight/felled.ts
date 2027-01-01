// felled.ts: a monster the player's blow killed goes down as that blow threw it: its bones are let go (rag.ts) from the pose it was struck
// in, bent round the edge for as long as the blow holds, and then flung. Its fade is the game's own (game/deathFx.js), once it lies there.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { thud } from './thuds.ts';
import { fightLine } from '../audio/fightLine.ts';
import type { Bend, Bones } from './bend.ts';
import { POINTS, Rag, pointsOfBones, throwOf } from './rag.ts';
import { Rig } from './rig.ts';

const _m = new THREE.Matrix4();
/** No body burns in the air: it takes light (game/deathFx.ts) as it lies, this long before it is gone, ms, and none is waited for longer than that. */
const LIES_MS = 800, WAITS_MS = 2600;

export class Felled {
  private rag: Rag | null = null;
  private thrown = false;
  private since = 0;
  private readonly rig: Rig;
  private readonly root: THREE.Object3D;
  private readonly here: Record<string, THREE.Vector3> = Object.fromEntries(POINTS.map((n) => [n, new THREE.Vector3()]));
  // The ground about it as a plane, read again now and then.
  private ground = { y: 0, dx: 0, dz: 0, x: 0, z: 0, at: -1 };

  private constructor(root: THREE.Object3D) { this.root = root; this.rig = new Rig(root); }

  /** For a body with two legs that stands at rest now; null for any other. */
  static for(root: THREE.Object3D): Felled | null { return Rig.fits(root) ? new Felled(root) : null; }

  /** One frame of the fall: `dt` of the world's seconds. False while there is nothing to fall from. */
  step(e: Partial<Omit<Mob, 'id'>>, dt: number, bend: Bend | undefined, bones: Bones): boolean {
    const { felled } = e;
    if (!felled) { this.rag = null; this.thrown = false; return false; }
    if (!this.rag) {
      // The instant of the blow is its picture: bent as far round the edge as it goes.
      if (bend) { for (let i = 0; i < bend.off.length; i++) bend.off[i] *= 1.4; bend.lay(bones); }
      this.rag = new Rag(pointsOfBones(this.root));
      this.thrown = false;
    }
    const { rag } = this;
    if ((e.heldUntil ?? 0) > performance.now()) return true;
    if (!this.thrown) {
      this.thrown = true;
      this.since = performance.now();
      e.slide = null;
      const t = throwOf(felled.dir, felled.away, felled.force);
      rag.push(t.dir, felled.at, t.speed, t.lift);
    }
    const hips = rag.p[0];
    this.look(hips);
    const g = this.ground;
    rag.step(Math.min(dt, 0.05), (x, z) => g.y + (x - g.x) * g.dx + (z - g.z) * g.dz, (speed, at) => { fightLine.hear?.fall(speed > 4.5 ? 4 : 2, [at.x, at.y, at.z]); thud({ at: { x: at.x, y: at.y, z: at.z }, weight: Math.min(2, speed * 0.24) }); });
    // Where it lies is where it is: what it leaves behind drops there.
    if (e.position) { e.position.x = hips.x; e.position.z = hips.z; }
    felled.y = hips.y;
    const now = performance.now();
    if (e.dyingUntil && now - this.since < WAITS_MS && hips.y - g.y - (hips.x - g.x) * g.dx - (hips.z - g.z) * g.dz > 0.5) e.dyingUntil = Math.max(e.dyingUntil, now + LIES_MS);
    e.snapSync = true;
    const root = this.rig.boneOf('root');
    root.updateWorldMatrix(true, false);
    _m.copy(root.matrixWorld).invert();
    POINTS.forEach((n, i) => { this.here[n].copy(rag.p[i]).applyMatrix4(_m); });
    this.rig.lay((n) => this.here[n]);
    return true;
  }

  private look(at: THREE.Vector3) {
    const g = this.ground, now = performance.now();
    if (now - g.at < 80) return;
    const floor = useGameStore.getState().getMobFloor, from = at.y + 0.6;
    const read = (x: number, z: number) => { const y = floor?.(x, z, from); return y !== null && y !== undefined && Number.isFinite(y) ? y : null; };
    const y = read(at.x, at.z);
    if (y === null) { if (g.at < 0) g.y = at.y - 0.9; return; }
    const ex = read(at.x + 0.8, at.z), ez = read(at.x, at.z + 0.8), slope = (v: number | null) => (v === null ? 0 : Math.max(-1, Math.min(1, (v - y) / 0.8)));
    Object.assign(g, { y, x: at.x, z: at.z, dx: slope(ex), dz: slope(ez), at: now });
  }
}

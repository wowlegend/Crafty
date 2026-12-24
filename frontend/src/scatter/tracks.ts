// tracks.ts: the trail that whoever walks leaves in snow and sand: the hero, friends, allies and beasts, each with their own feet. It fills up
// again by itself. One draw of small flat squares; a print asks the ground once, when it is made.
import * as THREE from 'three';
import { FEET, tracksMaterial, tracksNow, type Foot } from './tracksLook.ts';

/** The most prints there are, and how long one lasts, seconds; by the water's edge the sea takes it. */
export const MOST = 640;
const LASTS = { snow: 100, sand: 70 } as const, SHORE = 9;
/** Whoever is further from the eye than this leaves none. */
export const SEEN_M = 42;

/** The ground right under a foot: how high, what it is, and whether waves reach it. Null where a foot leaves no print. */
export type Loose = (x: number, z: number, y: number) => { y: number; kind: 'snow' | 'sand'; shore: boolean } | null;
export type Height = (x: number, z: number, y: number) => number | null;
export interface Walker { x: number; /** Its soles. */ y: number; z: number; foot: Foot; /** A foot's length, metres. */ size: number; /** From its middle to a foot, across; and to its fore feet, along: 0 on two legs. */ wide: number; long: number }
interface Went { x: number; z: number; /** Metres since its last print. */ since: number; side: 1 | -1; seen: number }

function squares() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const name of ['stamp', 'lie', 'made']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.StreamDrawUsage));
  g.instanceCount = 0;
  return g;
}

export class Tracks {
  readonly mesh = Object.assign(new THREE.Mesh(squares(), tracksMaterial()), { name: 'tracks', frustumCulled: false, visible: false, receiveShadow: true, renderOrder: 1 });
  private readonly went = new Map<unknown, Went>();
  private next = 0;
  private time = 0;
  private dt = 1 / 60;
  private lastsTo = 0;
  private readonly loose: Loose;
  private readonly height: Height;
  constructor(loose: Loose, height: Height) { this.loose = loose; this.height = height; }
  /** How many there have been, up to the most there can be. */
  get made() { return this.mesh.geometry.instanceCount; }

  /** `who` stands here now. The way it went since it was last seen is the way its feet point. */
  walks(who: unknown, w: Walker) {
    const was = this.went.get(who);
    if (!was) { this.went.set(who, { x: w.x, z: w.z, since: 0, side: 1, seen: this.time }); return; }
    was.seen = this.time;
    const dx = w.x - was.x, dz = w.z - was.z, d = Math.hypot(dx, dz);
    if (d < 0.02) return; // it stands, and sways
    was.x = w.x; was.z = w.z;
    if (d > 3) { was.since = 0; return; } // set down somewhere else
    was.since += d;
    // A faster walk is a longer one.
    const stride = w.size * 1.4 + Math.min(0.6, (d / Math.max(0.004, this.dt)) * 0.07) + w.long * 0.4;
    if (was.since < stride) return;
    was.since = 0;
    was.side = was.side === 1 ? -1 : 1;
    const fx = dx / d, fz = dz / d;
    this.press(w, fx, fz, w.long, was.side);
    if (w.long) this.press(w, fx, fz, -w.long, was.side === 1 ? -1 : 1);
  }

  private press(w: Walker, fx: number, fz: number, along: number, side: number) {
    const x = w.x + fx * along - fz * w.wide * side, z = w.z + fz * along + fx * w.wide * side, on = this.loose(x, z, w.y);
    if (!on || Math.abs(on.y - w.y) > 0.45) return; // in the air, or on something that stands on the ground
    const e = Math.max(0.12, w.size * 0.5), h = (a: number, b: number) => this.height(x + a, z + b, on.y + 0.3) ?? on.y;
    const sx = (h(-e, 0) - h(e, 0)) / (2 * e), sz = (h(0, -e) - h(0, e)) / (2 * e);
    if (Math.hypot(sx, sz) > 1.1) return; // a wall or an edge
    const { geometry: g } = this.mesh, i = this.next, stays = on.shore ? SHORE : LASTS[on.kind], out = 0.12 * side; // feet turn a little outward
    this.next = (i + 1) % MOST;
    const put = (name: string, a: number, b: number, c: number, d: number) => { const t = g.getAttribute(name) as THREE.InstancedBufferAttribute; t.setXYZW(i, a, b, c, d); if (t.updateRanges.length > 24) { t.clearUpdateRanges(); t.addUpdateRange(0, MOST * 4); } else t.addUpdateRange(i * 4, 4); t.needsUpdate = true; };
    put('stamp', x, on.y + 0.05, z, this.time);
    put('lie', fx - fz * out, fz + fx * out, sx, sz);
    put('made', w.size / 2, FEET.indexOf(w.foot), on.kind === 'snow' ? 1 : 0, stays);
    g.instanceCount = Math.max(g.instanceCount, i + 1);
    this.lastsTo = Math.max(this.lastsTo, this.time + stays);
  }

  step(dt: number) {
    this.time += dt;
    this.dt = dt || this.dt;
    tracksNow.value = this.time;
    this.mesh.visible = this.time < this.lastsTo;
    if (!this.mesh.visible) { this.mesh.geometry.instanceCount = 0; this.next = 0; }
    for (const [who, w] of this.went) if (this.time - w.seen > 2) this.went.delete(who);
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// chips.ts: the pieces of what broke. One rough stone, instanced, stretched into a crumb, a splinter or a leaf. Each flies on its own arc and
// asks for the ground only when it comes to it, so eight broken blocks cost less than one did when every piece was a body in the physics.
import * as THREE from 'three';
import { heldSky } from '../render/heldLook.ts';
import { installValueFloor } from '../render/valueFloor.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import type { Stuff } from './stuff.ts';
import type { Floor } from './scatter.ts';

const MOST = 200;
const GONE_S = 0.3, FLOOR = 0.3;
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; sx: number; sy: number; sz: number; half: number; q: THREE.Quaternion; ax: number; ay: number; az: number; spin: number; floor: number; bounce: number; fall: number; drag: number; seed: number }
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _t = new THREE.Quaternion(), _axis = new THREE.Vector3(), _c = new THREE.Color(), _eye = new THREE.Vector3();

/** A lump of about one metre with a dozen uneven faces. */
function stone() {
  const g = new THREE.IcosahedronGeometry(0.58, 0), p = g.getAttribute('position'), seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    let k = seen.get(key);
    if (k === undefined) seen.set(key, k = 0.72 + 0.5 * Math.abs(Math.sin(seen.size * 2.7 + 1)));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export class Chips {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly chips: Chip[] = [];
  private readonly colours = new Float32Array(MOST * 3);
  live = 0;
  private turn = 0;
  private readonly random: () => number;
  private readonly floor: Floor;
  constructor(floor: Floor, random: () => number) {
    this.floor = floor;
    this.random = random;
    this.mesh = new THREE.InstancedMesh(stone(), installValueFloor(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMap: heldSky().texture }), FLOOR), MOST);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3); // there from the start: one added at the first burst would be another program
    this.mesh.name = 'scatter-chips';
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** `n` pieces of `s` out of the metre about (x, y, z). */
  burst(s: Stuff, x: number, y: number, z: number, n: number) {
    // Until the land is made again without it the block is solid ground: its own bed is what its pieces fall on.
    const R = this.random, bed = this.floor(x, z, y) ?? y - 0.5;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, v = 0.7 + R() * 2.1, r = 0.36 * R() ** 0.5;
      this.lay(s, x + Math.cos(a) * r, y + (R() - 0.5) * 0.7, z + Math.sin(a) * r, Math.cos(a) * v, 1.1 + R() * 2.9, Math.sin(a) * v, 4 + R() * 12, bed);
    }
  }
  /** Up to `n` crumbs of `s` that jump out from under the four edges of the block over (x, y, z), where there is room for them. */
  crumbs(s: Stuff, x: number, y: number, z: number, n: number) {
    const R = this.random;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), r = 0.56 / Math.max(Math.abs(cx), Math.abs(cz)), v = 0.5 + R() * 1.1;
      const bed = this.floor(x + cx * r, z + cz * r, y + 0.2);
      if (bed !== null) this.lay(s, x + cx * r, Math.max(y, bed + 0.05), z + cz * r, cx * v, 0.6 + R() * 1.2, cz * v, 3 + R() * 6, bed);
    }
  }
  private lay(s: Stuff, x: number, y: number, z: number, vx: number, vy: number, vz: number, spin: number, floor: number) {
    const R = this.random, size = s.size[0] + (s.size[1] - s.size[0]) * R() ** 1.7;
    let at = this.live;
    if (at < MOST) this.live++; else at = this.turn = (this.turn + 1) % MOST;
    const c = this.chips[at] ??= { q: new THREE.Quaternion() } as Chip;
    c.x = x; c.y = y; c.z = z; c.vx = vx; c.vy = vy; c.vz = vz;
    c.age = 0; c.life = s.life * (0.75 + R() * 0.5);
    c.sx = size * s.shape[0] * (0.8 + R() * 0.4); c.sy = size * s.shape[1] * (0.8 + R() * 0.4); c.sz = size * s.shape[2] * (0.8 + R() * 0.4);
    c.half = Math.min(c.sx, c.sy, c.sz) * 0.45;
    c.q.set(R() - 0.5, R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    _axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    c.ax = _axis.x; c.ay = _axis.y; c.az = _axis.z; c.spin = spin;
    c.floor = floor; c.bounce = s.bounce; c.fall = s.fall; c.drag = s.drag; c.seed = R() * 10;
    const colour = s.colours[Math.floor(R() * s.colours.length)];
    _c.set(colour).multiplyScalar((s.clear ? 1.3 : 0.78) + R() * 0.4 + (colour === s.gleam ? 1.6 : 0)); // ore has light of its own
    this.colours[at * 3] = _c.r; this.colours[at * 3 + 1] = _c.g; this.colours[at * 3 + 2] = _c.b;
  }

  step(dt: number, camera: THREE.Camera) {
    const { mesh, chips, colours } = this;
    if (!this.live) { mesh.count = 0; mesh.visible = false; return; }
    _eye.setFromMatrixPosition(camera.matrixWorld);
    mesh.material.userData.valueFloor.value = FLOOR + 0.3 * inTheDark(); // the walls of a cave light them, and no lamp does
    for (let i = this.live - 1; i >= 0; i--) {
      const c = chips[i];
      c.age += dt;
      if (c.age >= c.life) {
        const last = --this.live;
        chips[i] = chips[last]; chips[last] = c;
        colours.copyWithin(i * 3, last * 3, last * 3 + 3);
        (mesh.instanceMatrix.array as Float32Array).copyWithin(i * 16, last * 16, last * 16 + 16); // laid out already this frame
        continue;
      }
      if (c.spin || c.vy) {
        const slow = Math.exp(-c.drag * dt), x = c.x, y = c.y, z = c.z;
        c.vx *= slow; c.vz *= slow; c.vy = c.vy * slow - c.fall * dt;
        if (c.drag > 2) { c.x += Math.sin(c.age * 5 + c.seed) * dt * 0.5; c.z += Math.cos(c.age * 4 + c.seed) * dt * 0.5; } // a leaf sways down
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        c.q.premultiply(_t.setFromAxisAngle(_axis.set(c.ax, c.ay, c.az), c.spin * dt));
        if (Math.floor(c.x) !== Math.floor(x) || Math.floor(c.z) !== Math.floor(z)) {
          // Over another column: a wall of it turns the piece back.
          const under = this.floor(c.x, c.z, Math.max(y, c.y) + 0.05);
          if (under === null) { c.x = x; c.z = z; c.vx *= -0.35; c.vz *= -0.35; } else c.floor = under;
        }
        if (c.vy < 0 && c.y < c.floor + c.half) {
          // The land slopes within its columns, and may have been dug since.
          const under = this.floor(c.x, c.z, y + 0.05);
          if (under !== null) c.floor = under;
          if (c.y < c.floor + c.half) {
            c.y = c.floor + c.half;
            if (-c.vy * c.bounce > 0.5) { c.vy *= -c.bounce; c.vx *= 0.6; c.vz *= 0.6; c.spin *= 0.6; } else {
              c.vx = c.vy = c.vz = c.spin = 0;
              c.fall = 0;
              // It lies on its flat side.
              if (c.sy < c.sx * 0.5 || c.sy < c.sz * 0.5) c.q.setFromAxisAngle(_axis.set(0, 1, 0), c.seed);
            }
          }
        }
      }
      const k = Math.min(1, (c.life - c.age) / GONE_S) * Math.min(1, Math.max(0, _p.set(c.x, c.y, c.z).distanceTo(_eye) * 2 - 0.7));
      mesh.setMatrixAt(i, _m.compose(_p, c.q, _s.set(c.sx * k, c.sy * k, c.sz * k)));
    }
    const n = this.live, tint = mesh.instanceColor as THREE.InstancedBufferAttribute;
    (tint.array as Float32Array).set(colours.subarray(0, n * 3));
    tint.clearUpdateRanges(); tint.addUpdateRange(0, n * 3); tint.needsUpdate = true;
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
    mesh.count = n;
    mesh.visible = n > 0;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}

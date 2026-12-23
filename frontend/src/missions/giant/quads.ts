// quads.ts — a heap of quads written anew each frame and drawn at once: billboards, strips that lie along a line and turn to
// the eye, and pieces that lie on the ground, each a cell of one sheet of pictures (fxArt.ts).
import * as THREE from 'three';
import { CELL_U, CELL_V, cellAt, type Cell } from './fxArt.ts';

export interface Rgb { r: number; g: number; b: number }
export interface Xyz { x: number; y: number; z: number }
const _side = new THREE.Vector3(), _along = new THREE.Vector3(), _eye = new THREE.Vector3(), _n = new THREE.Vector3();

export class Quads {
  readonly geometry = new THREE.BufferGeometry();
  n = 0;
  private readonly pos: Float32Array; private readonly uv: Float32Array; private readonly col: Float32Array;
  private readonly eye = new THREE.Vector3(); private readonly right = new THREE.Vector3(1, 0, 0); private readonly up = new THREE.Vector3(0, 1, 0);
  /** The light each corner of a billboard takes, so a cloud has a sunny side: bottom left, bottom right, top right, top left. */
  private readonly lit = new Float32Array(12).fill(1);
  readonly room: number;
  constructor(room: number) {
    this.room = room;
    const idx = new Uint32Array(room * 6);
    for (let i = 0; i < room; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.pos = new Float32Array(room * 12); this.uv = new Float32Array(room * 8); this.col = new Float32Array(room * 16);
    this.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
  }
  begin(camera: THREE.Camera, sun?: { dir: readonly number[]; key: Rgb; shade: Rgb }): void {
    this.n = 0;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0); this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    if (!sun) return;
    const back = _eye.setFromMatrixColumn(camera.matrixWorld, 2), [dx = 0, dy = 1, dz = 0] = sun.dir;
    for (let v = 0; v < 4; v++) {
      const ax = v === 0 || v === 3 ? -0.8 : 0.8, ay = v < 2 ? -0.8 : 0.8;
      _n.copy(back).multiplyScalar(0.5).addScaledVector(this.right, ax).addScaledVector(this.up, ay).normalize();
      // Light goes some way through dust: its far side is dimmer, never dark.
      const k = Math.max(0, 0.5 + 0.5 * (_n.x * dx + _n.y * dy + _n.z * dz));
      this.lit[v * 3] = sun.shade.r + sun.key.r * k; this.lit[v * 3 + 1] = sun.shade.g + sun.key.g * k; this.lit[v * 3 + 2] = sun.shade.b + sun.key.b * k;
    }
  }
  private corner(v: number, x: number, y: number, z: number, u: number, w: number, c: Rgb, a: number, lit: boolean): void {
    const o = this.n * 4 + v, l = v * 3;
    this.pos[o * 3] = x; this.pos[o * 3 + 1] = y; this.pos[o * 3 + 2] = z;
    this.uv[o * 2] = u; this.uv[o * 2 + 1] = w;
    this.col[o * 4] = c.r * (lit ? this.lit[l]! : 1); this.col[o * 4 + 1] = c.g * (lit ? this.lit[l + 1]! : 1); this.col[o * 4 + 2] = c.b * (lit ? this.lit[l + 2]! : 1); this.col[o * 4 + 3] = a;
  }
  /** One that faces the eye, `size` half its width, turned by `spin`. It thins away right before the eye. */
  ball(cell: Cell, x: number, y: number, z: number, size: number, spin: number, c: Rgb, a: number, lit = true): void {
    if (this.n >= this.room || a <= 0.004) return;
    const near = Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z), fade = Math.min(1, Math.max(0, (near - 0.8) / (size * 0.9 + 1.4)));
    if (fade <= 0) return;
    const [u, w] = cellAt(cell), cs = Math.cos(spin) * size, sn = Math.sin(spin) * size, r = this.right, p = this.up;
    for (let v = 0; v < 4; v++) {
      const i = v === 0 || v === 3 ? 0 : 1, j = v < 2 ? 0 : 1, ax = i * 2 - 1, ay = j * 2 - 1, bx = ax * cs - ay * sn, by = ax * sn + ay * cs;
      this.corner(v, x + r.x * bx + p.x * by, y + r.y * bx + p.y * by, z + r.z * bx + p.z * by, u + i * CELL_U, w + j * CELL_V, c, a * fade, lit);
    }
    this.n++;
  }
  /** One from `a` to `b`, half as wide as `wa` and `wb` say at each end, turned to the eye about that line; `v0` to `v1` of its cell. */
  strip(cell: Cell, a: Xyz, b: Xyz, wa: number, wb: number, c: Rgb, alphaA: number, alphaB: number, lit = false, v0 = 0, v1 = 1): void {
    if (this.n >= this.room || (alphaA <= 0.004 && alphaB <= 0.004)) return;
    _along.set(b.x - a.x, b.y - a.y, b.z - a.z);
    _side.crossVectors(_along, _eye.set(this.eye.x - (a.x + b.x) / 2, this.eye.y - (a.y + b.y) / 2, this.eye.z - (a.z + b.z) / 2));
    if (_side.lengthSq() < 1e-8) return;
    _side.normalize();
    const [u, w] = cellAt(cell), lo = w + v0 * CELL_V, hi = w + v1 * CELL_V;
    this.corner(0, a.x - _side.x * wa, a.y - _side.y * wa, a.z - _side.z * wa, u, lo, c, alphaA, lit);
    this.corner(1, a.x + _side.x * wa, a.y + _side.y * wa, a.z + _side.z * wa, u + CELL_U, lo, c, alphaA, lit);
    this.corner(2, b.x + _side.x * wb, b.y + _side.y * wb, b.z + _side.z * wb, u + CELL_U, hi, c, alphaB, lit);
    this.corner(3, b.x - _side.x * wb, b.y - _side.y * wb, b.z - _side.z * wb, u, hi, c, alphaB, lit);
    this.n++;
  }
  /** One on the ground at `y`, `r` half its width. */
  flat(cell: Cell, x: number, y: number, z: number, r: number, turn: number, c: Rgb, a: number): void {
    if (this.n >= this.room || a <= 0.004) return;
    const [u, w] = cellAt(cell), cs = Math.cos(turn) * r, sn = Math.sin(turn) * r;
    for (let v = 0; v < 4; v++) {
      const i = v === 0 || v === 3 ? 0 : 1, j = v < 2 ? 0 : 1, ax = i * 2 - 1, ay = j * 2 - 1;
      this.corner(v, x + ax * cs - ay * sn, y, z - (ax * sn + ay * cs), u + i * CELL_U, w + j * CELL_V, c, a, false);
    }
    this.n++;
  }
  /** One on the ground along a line, `wide` half its width; `v0` to `v1` of its cell. */
  lane(cell: Cell, ax: number, az: number, bx: number, bz: number, y: number, wide: number, c: Rgb, a: number, v0 = 0, v1 = 1): void {
    const l = Math.hypot(bx - ax, bz - az);
    if (this.n >= this.room || l < 1e-3 || a <= 0.004) return;
    const nx = ((bz - az) / l) * wide, nz = (-(bx - ax) / l) * wide, [u, w] = cellAt(cell), lo = w + v0 * CELL_V, hi = w + v1 * CELL_V;
    this.corner(0, ax - nx, y, az - nz, u, lo, c, a, false); this.corner(1, ax + nx, y, az + nz, u + CELL_U, lo, c, a, false);
    this.corner(2, bx + nx, y, bz + nz, u + CELL_U, hi, c, a, false); this.corner(3, bx - nx, y, bz - nz, u, hi, c, a, false);
    this.n++;
  }
  /** One that stands on the ground from one point of a rim to the next, `h` high. */
  fence(cell: Cell, ax: number, az: number, bx: number, bz: number, y: number, h: number, foot: Rgb, top: Rgb, a: number, u0: number, u1: number): void {
    if (this.n >= this.room || a <= 0.004) return;
    const [u, w] = cellAt(cell), lo = u + u0 * CELL_U, hi = u + u1 * CELL_U;
    this.corner(0, ax, y, az, lo, w, foot, a, false); this.corner(1, bx, y, bz, hi, w, foot, a, false);
    this.corner(2, bx, y + h, bz, hi, w + CELL_V, top, a, false); this.corner(3, ax, y + h, az, lo, w + CELL_V, top, a, false);
    this.n++;
  }
  end(mesh: THREE.Mesh): void {
    mesh.visible = this.n > 0;
    this.geometry.setDrawRange(0, this.n * 6);
    if (this.n) for (const k of ['position', 'uv', 'color']) { const a = this.geometry.getAttribute(k) as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4 * a.itemSize); a.needsUpdate = true; }
  }
}

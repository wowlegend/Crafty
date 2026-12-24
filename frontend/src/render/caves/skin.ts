// skin.ts: smooth shapes out of rings of points, with a colour a corner: what everything that grows in a cave is drawn as. Plain arrays,
// so a worker can make them.
import type { Triple } from '../../types/place.ts';

/** Up to three numbers of its own a corner has beside its place and the way it looks. */
export type Paint = (ring: number, k: number) => Triple;

export class Skin {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly c: number[] = [];
  readonly i: number[] = [];
  /** Where each piece begins, in corners. */
  readonly pieces: number[] = [];
  begin() { this.pieces.push(this.p.length / 3); }

  /** A skin over rings that are each as long as the last and go round. `middle` is a place inside it at each ring. */
  loft(rings: readonly (readonly Triple[])[], paint: Paint, middle: (ring: number) => Triple) {
    const count = rings[0].length, base = this.p.length / 3, last = rings.length - 1;
    rings.forEach((ring, r) => {
      const m = middle(r), up = rings[Math.min(last, r + 1)], down = rings[Math.max(0, r - 1)];
      for (let k = 0; k < count; k++) {
        const q = ring[k], a = ring[(k + count - 1) % count], b = ring[(k + 1) % count];
        const ux = up[k][0] - down[k][0], uy = up[k][1] - down[k][1], uz = up[k][2] - down[k][2], ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2];
        let nx = uy * az - uz * ay, ny = uz * ax - ux * az, nz = ux * ay - uy * ax;
        const l = Math.hypot(nx, ny, nz) || 1, turned = nx * (q[0] - m[0]) + ny * (q[1] - m[1]) + nz * (q[2] - m[2]) < 0 ? -1 : 1;
        nx *= turned / l; ny *= turned / l; nz *= turned / l;
        this.p.push(q[0], q[1], q[2]);
        this.n.push(nx, ny, nz);
        this.c.push(...paint(r, k));
      }
    });
    // Which way round a face goes is asked once, of one in the middle: a shape does not turn inside out on the way.
    const r = Math.max(1, last >> 1), at = (ring: number, k: number) => rings[ring][k], [a, b, d] = [at(r - 1, 0), at(r - 1, 1), at(r, 0)];
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], v = (base + (r - 1) * count) * 3;
    const flip = (e[1] * f[2] - e[2] * f[1]) * this.n[v] + (e[2] * f[0] - e[0] * f[2]) * this.n[v + 1] + (e[0] * f[1] - e[1] * f[0]) * this.n[v + 2] < 0;
    for (let ring = 1; ring <= last; ring++) for (let k = 0; k < count; k++) {
      const j = (k + 1) % count, w = base + (ring - 1) * count + k, x = base + (ring - 1) * count + j, y = base + ring * count + j, z = base + ring * count + k;
      if (flip) this.i.push(w, y, x, w, z, y); else this.i.push(w, x, y, w, y, z);
    }
  }

  /** A lump round a place: `out` tells how far its skin is that way, and the way it looks there; `flat` presses it down. */
  lump(at: Triple, round: number, high: number, out: (x: number, y: number, z: number) => readonly [r: number, n: Triple], flat: number, tone: Triple) {
    const base = this.p.length / 3;
    for (let j = 0; j <= high; j++) for (let k = 0; k <= round; k++) {
      const b = (j / high) * Math.PI, a = ((k % round) / round) * Math.PI * 2, y = Math.cos(b), w = Math.sin(b), [r, n] = out(Math.cos(a) * w, y, Math.sin(a) * w), l = Math.hypot(n[0], n[1] / flat, n[2]);
      this.p.push(at[0] + Math.cos(a) * w * r, at[1] + y * r * flat, at[2] + Math.sin(a) * w * r);
      this.n.push(n[0] / l, n[1] / flat / l, n[2] / l);
      this.c.push(...tone);
      if (j < high && k < round) { const q = base + j * (round + 1) + k; this.i.push(q, q + 1, q + round + 1, q + 1, q + round + 2, q + round + 1); }
    }
  }
}

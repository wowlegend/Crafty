// fishModel.ts: a fish's body from its numbers (fish.ts `body`): one closed skin of rings along the back, a tail and fins
// thin enough to be seen from both sides, eyes, and its colours in the vertices. A metre long, its nose toward -z.
import * as THREE from 'three';
import type { Triple } from '../types/place.ts';
import type { FishBody } from './fish.ts';
import { smooth } from '../utils/maths.ts';
import { shapeOf } from '../utils/shapes.ts';

const RINGS = 18, ROUND = 14;

/** How full the body is at `u` along it (0 nose, 1 the root of the tail), 0 to 1. */
export function fullness(u: number, thick: number) {
  return u < thick ? Math.pow(Math.sin((u / thick) * Math.PI * 0.5), 0.62) : 1 - 0.84 * smooth((u - thick) / (1 - thick));
}

export function fishGeometry(body: Readonly<FishBody>) {
  const pos: number[] = [], col: number[] = [], sway: number[] = [], index: number[] = [];
  const paint = { back: new THREE.Color(body.back), side: new THREE.Color(body.side), belly: new THREE.Color(body.belly), mark: new THREE.Color(body.mark) };
  const c = new THREE.Color();
  const BODY = 0.8; // of the length; the tail has the rest
  const put = (x: number, y: number, z: number, colour: THREE.Color) => { pos.push(x, y, z); col.push(colour.r, colour.g, colour.b); sway.push(smooth((z + 0.5 - 0.25) / 0.75)); return pos.length / 3 - 1; };

  const skin = (u: number, a: number) => {
    const up = Math.sin(a);
    if (up > 0) c.copy(paint.side).lerp(paint.back, smooth((up - 0.1) / 0.55)); else c.copy(paint.side).lerp(paint.belly, smooth((-up - 0.05) / 0.5));
    if (body.marks === 'bars' && up > -0.35 && u > 0.2 && u < 0.92 && Math.sin(u * 34) > 0.35) c.lerp(paint.mark, 0.85);
    if (body.marks === 'spots' && up > -0.3 && u > 0.18 && Math.sin(u * 41 + Math.round(a * 3) * 2.1) * Math.cos(a * 5 + u * 13) > 0.5) c.lerp(paint.mark, 0.8);
    return c;
  };
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS, r = Math.max(0.02, fullness(u, body.thick));
    for (let j = 0; j < ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2;
      put(Math.cos(a) * r * body.wide * 0.5, Math.sin(a) * r * body.high * 0.5 - 0.02 * body.high * (1 - u), -0.5 + u * BODY, skin(u, a));
    }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < ROUND; j++) {
    const a = i * ROUND + j, b = i * ROUND + ((j + 1) % ROUND);
    index.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
  }
  const nose = put(0, 0, -0.52, paint.side);
  for (let j = 0; j < ROUND; j++) index.push(nose, (j + 1) % ROUND, j);

  // Fins: flat fans, drawn from both sides by the material.
  const fan = (points: Triple[], root: number) => {
    const ids = points.map(([x, y, z], i) => put(x, y, z, i < root ? paint.back : c.copy(paint.side).lerp(paint.mark, 0.35)));
    for (let i = 1; i + 1 < ids.length; i++) index.push(ids[0], ids[i], ids[i + 1]);
  };
  const tr = -0.5 + BODY - 0.04, h = body.tail * 0.5;
  fan([[0, 0.015, tr], [0, h * 0.55, tr + 0.1], [0, h, tr + 0.24], [0, h * 0.45, tr + 0.17], [0, 0, tr + 0.13]], 1);
  fan([[0, -0.015, tr], [0, 0, tr + 0.13], [0, -h * 0.45, tr + 0.17], [0, -h, tr + 0.24], [0, -h * 0.55, tr + 0.1]], 1);
  const top = body.high * 0.46;
  fan([[0, top * 0.6, 0.12], [0, top * 0.92, -0.16], [0, top + body.fin * 0.8, -0.06], [0, top + body.fin, 0.03], [0, top * 0.8 + body.fin * 0.45, 0.13]], 2);
  for (const s of [-1, 1]) {
    const w = body.wide * 0.46;
    fan([[s * w, -body.high * 0.1, -0.2], [s * (w + 0.12), -body.high * 0.28, -0.1], [s * (w + 0.09), -body.high * 0.34, 0], [s * w * 0.9, -body.high * 0.2, -0.1]], 1);
  }
  // Eyes: a pale ball with a dark one in it, set where the head is still narrow.
  const eye = (s: number) => {
    const u = 0.13, r = fullness(u, body.thick), x = s * r * body.wide * 0.44, y = body.high * 0.09, z = -0.5 + u * BODY, size = Math.min(0.036, 0.09 * body.high + 0.01);
    for (const [k, hex, out] of [[1, '#FFFFFF', 0], [0.62, '#14161C', 0.55]] as const) {
      const g = new THREE.IcosahedronGeometry(size * k, 1), p = g.getAttribute('position'), shade = new THREE.Color(hex);
      for (let i = 0; i < p.count; i += 3) {
        const ids = [0, 1, 2].map((q) => put(x + s * out * size + p.getX(i + q), y + p.getY(i + q), z + p.getZ(i + q), shade));
        index.push(...ids);
      }
      g.dispose();
    }
  };
  eye(-1); eye(1);

  const g = shapeOf({ position: pos, color: col }, index);
  g.computeVertexNormals();
  g.userData.rest = Float32Array.from(pos);
  g.userData.sway = Float32Array.from(sway);
  return g;
}

/** The body's own beat: a bend that grows toward the tail. */
export function wriggle(g: THREE.BufferGeometry, time: number, amount: number) {
  const p = g.getAttribute('position').array, r = g.userData.rest, s = g.userData.sway;
  for (let i = 0; i < s.length; i++) p[i * 3] = r[i * 3] + s[i] * amount * Math.sin(time - r[i * 3 + 2] * 4);
  g.getAttribute('position').needsUpdate = true;
}

/** Several shapes as one, each in its own colour. */
export function painted(parts: readonly (readonly [THREE.BufferGeometry, color: THREE.ColorRepresentation])[]): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], color: number[] = [];
  for (const [of, hex] of parts) {
    const g = of.index ? of.toNonIndexed() : of, c = new THREE.Color(hex);
    for (const v of g.getAttribute('position').array) position.push(v);
    for (const v of g.getAttribute('normal').array) normal.push(v);
    for (let i = g.getAttribute('position').count; i > 0; i--) color.push(c.r, c.g, c.b);
    of.dispose(); g.dispose();
  }
  return shapeOf({ position, normal, color });
}

// The great mountain in the north is broken, as the world is: its crown hangs over it in pieces, held apart in the air, and gold runs
// through its cracks. With each piece of the ring at the Hearth that is mended (missions/mend) the gold climbs higher and a piece of the
// crown comes home, until the mountain is whole. It is part of the picture on the horizon (world/farRange.ts): a piece is cut out of that
// picture along the lines in crown.json, which scripts/art/bake-range.py draws the gold along too.
import * as THREE from 'three';
import { RANGE_HIGH, RANGE_LOW } from '../render/rangeLook.ts';
import broke from './crown.json';

/** How much of the ring is mended, 0 to 1: missions/mend says so. */
export const crownLive = { mended: 0 };
export const CROWN = broke;

/** The same numbers every time, 0 to 1. */
const dice = (n: number) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };

type P2 = readonly number[];
/** The great mountain stands this much taller and wider than it was painted, from its middle out to `REACH` degrees off. */
const MIDDLE = 343.5, REACH = 29, TALLER = 0.27, WIDER = 0.2;
/** Where a bearing and a height over the horizon, degrees, are drawn `away` metres off. */
export const toward = ([east, high]: P2, away: number) => {
  const off = ((east! - MIDDLE + 540) % 360) - 180, near = Math.abs(off) < REACH ? (1 + Math.cos((off / REACH) * Math.PI)) / 2 : 0;
  const a = THREE.MathUtils.degToRad(MIDDLE + off * (1 + WIDER * near)), e = THREE.MathUtils.degToRad(high! * (1 + TALLER * near));
  return [Math.sin(a) * Math.cos(e) * away, Math.sin(e) * away, -Math.cos(a) * Math.cos(e) * away] as const;
};
const mid = (line: readonly P2[]): P2 => [0, 1].map((k) => line.reduce((s, p) => s + p[k]!, 0) / line.length);

/** Where each piece hangs: how far off its place, degrees east and up, how far it leans, radians, and the share mended at which it is home. */
const HANGS = [{ east: -1.1, up: 0.55, lean: 0.11, home: 0.5 }, { east: 0.2, up: 1.45, lean: -0.04, home: 1 }, { east: 1.2, up: 0.8, lean: -0.14, home: 0.75 }] as const;
const SKY = 20.8, SPLINTERS = 26;

/** The pieces as one shape on a sphere `away` round the eye. `apart` is where a point is while the world is broken; `piece` x when its piece is
 *  home, y its own time, z how deep in the broken stone the point lies, 0 on the face; `at` its place in the horizon's picture. */
export function crownShape(away: number): THREE.BufferGeometry {
  const place: number[] = [], apart: number[] = [], piece: number[] = [], at: number[] = [], index: number[] = [], random = dice(90210);
  const put = (home: P2, hangs: P2, when: number, time: number, deep: number, of: P2 = home) => {
    place.push(...toward(home, away)); apart.push(...toward(hangs, away)); piece.push(when, time, deep);
    at.push(of[0]! / 360, 1 - (of[1]! - RANGE_LOW) / (RANGE_HIGH - RANGE_LOW));
    return place.length / 3 - 1;
  };
  const { cut, splits } = CROWN, [one, two] = splits as unknown as [P2[], P2[]], back = (l: P2[]) => [...l].reverse(), last = cut.at(-1)!;
  const outlines = [
    { under: cut.slice(0, 4), over: [...one.slice(1), [cut[0]![0]!, SKY]] },
    { under: cut.slice(3, 7), over: [...two.slice(1), ...back(one.slice(1))] },
    { under: cut.slice(6), over: [[last[0]!, SKY], ...back(two.slice(1))] },
  ];
  outlines.forEach(({ under, over }, k) => {
    const { east, up, lean, home } = HANGS[k]!, line = [...under, ...over], m = mid(under), c = Math.cos(lean), s = Math.sin(lean), time = k * 2.1;
    const hang = ([b, e]: P2): P2 => { const x = b! - m[0]!, y = e! - m[1]!; return [m[0]! + x * c - y * s + east, m[1]! + x * s + y * c + up]; };
    // Its broken underside, seen from below: a ragged skirt of dark stone.
    const rim = under.slice(1).flatMap((q, i) => [0, 1, 2].map((t) => under[i]!.map((v, j) => v + (q[j]! - v) * (t / 3)))).concat([[...under.at(-1)!]]);
    const deep = rim.map((p, i) => {
      const mid = 1 - Math.abs((i / (rim.length - 1)) * 2 - 1), low = Math.sqrt(mid) * (0.35 + random() * 0.75);
      return [put(p, hang(p), home, time, 0.12), put(p, hang([p[0]! + (m[0]! - p[0]!) * 0.12, p[1]! - low]), home, time, 1, [p[0]!, p[1]! - low])] as const;
    });
    for (let i = 0; i + 1 < deep.length; i++) { const [a, b] = deep[i]!, [d, e] = deep[i + 1]!; index.push(a, b, d, d, b, e); }
    const ids = line.map((p) => put(p, hang(p), home, time, 0));
    for (const t of THREE.ShapeUtils.triangulateShape(line.map(([x, y]) => new THREE.Vector2(x, y)), [])) index.push(...t.map((i) => ids[i]!));
  });
  // Splinters round the break: small lumps of the stone under it, gone into the crack once it closes.
  for (let i = 0; i < SPLINTERS; i++) {
    const t = random(), b = cut[1]![0]! + (cut.at(-2)![0]! - cut[1]![0]!) * t, foot = 13.6, r = 0.07 + random() ** 3 * 0.36;
    const c = [b + (t - 0.5) * 5 + (random() - 0.5) * 1.6, foot + 0.2 + random() ** 1.4 * 4.2 * (1 - Math.abs(t - 0.5) * 0.9)], home = 0.2 + random() * 0.75, time = random() * 6.3, of = [b, foot - 1.4 - random() * 1.5];
    const n = 5 + Math.floor(random() * 3), turn = random() * 6.3, ids = Array.from({ length: n }, (_, k) => {
      const a = turn + (k / n) * Math.PI * 2 + (random() - 0.5) * 0.5, o = r * (0.65 + random() * 0.5), x = Math.cos(a) * o, y = Math.sin(a) * o * 0.85;
      return put([b, foot], [c[0]! + x, c[1]! + y], home, time, y < 0 ? 0.75 : 0.1, [of[0]! + x, of[1]! + y]);
    });
    for (let k = 2; k < n; k++) index.push(ids[0]!, ids[k - 1]!, ids[k]!);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a, size] of [['position', place, 3], ['apart', apart, 3], ['piece', piece, 3], ['uv', at, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  g.setIndex(index);
  return g;
}

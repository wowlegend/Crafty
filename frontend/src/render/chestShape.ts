// chestShape.ts: the oak chest's model as a box and a lid that opens, and its three looks: plain oak, iron on blue, gold on red (drops/chestFind.ts says which one a chest is).
import { BufferAttribute, type BufferGeometry } from 'three';

/** Oak holds supplies, iron something worth having, gold something to run home with. */
export type ChestKind = 'oak' | 'iron' | 'gold';

/** What the lid turns about, in the model's own metres: along the top of its back. */
export const HINGE = { y: 0.47, z: -0.35 } as const;
/** From this height up it is lid; and the lock goes with the lid. */
const RIM = 0.478, LOCK_Z = 0.372;
/** A surface's layer that is its bands and nails (placeNodeMaterial.ts). */
const BANDS = 6, INSIDE = 9;
type Paint = readonly [wood: readonly [number, number, number], bands: readonly [number, number, number]];
/** The paint of each, as the vertex colours hold it; oak keeps its own. */
const PAINTS: Readonly<Record<Exclude<ChestKind, 'oak'>, Paint>> = { iron: [[0.2, 0.42, 0.52], [0.9, 0.95, 1]], gold: [[0.46, 0.115, 0.075], [1, 0.76, 0.27]] };

export interface ChestShape { /** Shut, in one piece. */ shut: BufferGeometry; box: BufferGeometry; lid: BufferGeometry }

/** The corners of `g` in `paint`, each as light or dark beside its neighbours as the model has it. */
function painted(g: BufferGeometry, [wood, bands]: Paint): BufferGeometry {
  const from = g.getAttribute('color'), fx = g.getAttribute('fx'), out = new Float32Array(from.count * from.itemSize), mean = [0, 0], n = [0, 0];
  const at = (i: number) => (Math.round(fx.getX(i) * 255) % 16 === BANDS ? 1 : 0), light = (i: number) => (from.getX(i) + from.getY(i) + from.getZ(i)) / 3;
  for (let i = 0; i < from.count; i++) { mean[at(i)] += light(i); n[at(i)]++; }
  for (let i = 0; i < from.count; i++) {
    const k = at(i), c = k ? bands : wood, shade = light(i) / Math.max(0.01, mean[k] / Math.max(1, n[k]));
    for (let a = 0; a < 3; a++) out[i * from.itemSize + a] = Math.min(1, c[a] * shade);
    if (from.itemSize > 3) out[i * from.itemSize + 3] = from.getW(i);
  }
  return g.clone().setAttribute('color', new BufferAttribute(out, from.itemSize));
}

/** The bands over the lid are laid with their backs to whoever looks: they are turned about, once. */
function bandsOut(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), fx = g.getAttribute('fx'), index = g.getIndex()!, list = Array.from(index.array), normals = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) normals.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3);
  const inward = (i: number) => p.getY(i) > HINGE.y + 0.01 && Math.round(fx.getX(i) * 255) % 16 === BANDS && n.getY(i) * (p.getY(i) - 0.46) + n.getZ(i) * p.getZ(i) < -0.05;
  for (let i = 0; i < list.length; i += 3) if (inward(list[i]) && inward(list[i + 1]) && inward(list[i + 2])) [list[i], list[i + 1]] = [list[i + 1], list[i]];
  for (let i = 0; i < n.count; i++) if (inward(i)) for (let a = 0; a < 3; a++) normals[i * 3 + a] *= -1;
  const out = g.clone().setAttribute('normal', new BufferAttribute(normals, 3));
  out.setIndex(list);
  return out;
}

/** The two ends of the lid are painted as the dark inside of it, and looked like holes: they are boards, like the rest. */
function endsOf(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), from = g.getAttribute('color'), was = g.getAttribute('fx'), size = from.itemSize;
  const colour = new Float32Array(from.count * size), fx = new Float32Array(was.count * was.itemSize), sort = (i: number) => Math.round(was.getX(i) * 255) % 16, mean = [0, 0, 0];
  let boards = 0;
  for (let i = 0; i < from.count; i++) if (sort(i) === 0) { boards++; for (let a = 0; a < 3; a++) mean[a] += from.getComponent(i, a); }
  for (let i = 0; i < from.count; i++) {
    const end = sort(i) === INSIDE && p.getY(i) > HINGE.y && Math.abs(p.getX(i)) > 0.465 && n.getX(i) * p.getX(i) > 0.3;
    for (let a = 0; a < size; a++) colour[i * size + a] = end && a < 3 ? (mean[a] / Math.max(1, boards)) * 0.82 : from.getComponent(i, a);
    for (let a = 0; a < was.itemSize; a++) fx[i * was.itemSize + a] = was.getComponent(i, a) - (end && a === 0 ? INSIDE / 255 : 0);
  }
  return g.clone().setAttribute('color', new BufferAttribute(colour, size)).setAttribute('fx', new BufferAttribute(fx, was.itemSize));
}

/** `whole` in two: which of its triangles are the lid's. They share their corners. */
function parted(whole: BufferGeometry): ChestShape {
  const p = whole.getAttribute('position'), index = whole.getIndex()!, box: number[] = [], lid: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)], y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    (y > RIM || (z > LOCK_Z && y > 0.33 && Math.abs(p.getX(a)) < 0.13 && z > 0.376) ? lid : box).push(a, b, c);
  }
  const of = (list: number[]) => { const g = whole.clone(); g.setIndex(list); g.computeBoundingSphere(); return g; };
  return { shut: whole, box: of(box), lid: of(lid) };
}

/** The three of them. */
export function chestShapes(model: BufferGeometry): Record<ChestKind, ChestShape> {
  const whole = endsOf(bandsOut(model));
  return { oak: parted(whole), iron: parted(painted(whole, PAINTS.iron)), gold: parted(painted(whole, PAINTS.gold)) };
}

/** How far the lid has swung `t` seconds after the press, radians: thrown open, past where it rests, and back. */
export function lidAt(t: number): number {
  const REST = 1.95, k = Math.min(1, Math.max(0, t / 0.34));
  if (k < 1) return -REST * 1.12 * (1 - (1 - k) ** 3);
  return -REST * (1 + 0.12 * Math.exp(-(t - 0.34) * 7) * Math.cos((t - 0.34) * 17));
}

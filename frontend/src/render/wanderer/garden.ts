// garden.ts: what grows on the Wanderer (world/wanderer.ts): on its back a red tree and a small wood, on its brow a tuft and from its chin a beard, and what hangs over the edges of
// the land it carries. Grown as the forest's trees are (render/trees/growTree.ts), and stood on the turf of its own body (sculpt.ts). PURE and seeded: a helper runs it.
import { BARK, LEAF, Tree, grown, growTree, hang, hex, type Leaf, type TreeKind } from '../trees/growTree.ts';
import { LAYER } from '../trees/leafLayers.ts';
import type { Grown } from '../trees/treeGeometry.ts';
import type { Bone, sculpt } from './sculpt.ts';
import { lie } from './turf.ts';

/** Kind, which of it, where on its bone (to its left, before it), how tall beside others of its kind, how far it is turned. */
type Stands = readonly [kind: TreeKind, variant: number, x: number, z: number, size: number, yaw: number];
const WOOD: Readonly<Partial<Record<Bone, readonly Stands[]>>> = {
  chest: [
    ['maple', 2, 9, 2.5, 2.5, 0.4], ['pine', 1, -7.5, -5, 1.05, 1.2], ['pine', 0, -3, -8.5, 0.95, 2.6], ['pine', 3, -10.5, -9.5, 1.1, 4], ['oak', 1, 1.5, -6, 1, 5.1], ['birch', 1, -12, 1, 1.05, 0.9], ['pine', 2, 6, -12.5, 0.9, 3.3],
    ['pine', 1, -13.5, -4.5, 0.8, 5.2], ['oak', 0, 12.5, -6, 0.85, 2.2], ['maple', 0, -5.5, 2, 0.8, 3], ['pine', 0, 0.5, -14, 0.85, 1.9], ['birch', 2, 4.5, 2, 0.75, 4.4],
    ['oak', 2, 13.5, 6, 0.4, 1.5], ['oak', 3, -9, 6.5, 0.38, 0.5], ['oak', 0, -15.5, -9, 0.42, 3.5], ['oak', 1, 9.5, -14.5, 0.4, 2.7], ['oak', 2, 0, 5.5, 0.36, 4.7], ['oak', 3, -4.5, -13.5, 0.4, 5.5], ['maple', 0, 15.5, -1, 0.42, 1.1], ['oak', 1, -15, 4, 0.4, 0.2], ['oak', 0, 5.5, -2.5, 0.38, 3.9],
  ],
  pelvis: [['pine', 3, -3.5, -1, 0.85, 0.7], ['pine', 0, 3.5, -4, 0.7, 3], ['birch', 2, 5, 2.5, 0.75, 5], ['oak', 2, -6, 3.5, 0.4, 1], ['oak', 1, 0.5, -6.5, 0.4, 2], ['oak', 3, 7, -1.5, 0.36, 4]],
  head: [['oak', 2, 2.5, -2, 0.3, 1], ['oak', 0, -2.8, -3.4, 0.34, 3], ['sapling', 1, 0.5, 0.5, 0.9, 2]],
};
const BLOOM: Leaf = { deep: hex('#7A3E8C'), body: hex('#C77BD6'), tip: hex('#F6C9EE') };
const VINE: Leaf = { deep: hex('#2F5220'), body: hex('#66923A'), tip: hex('#B4C95A') }, BEARD: Leaf = { deep: hex('#33521F'), body: hex('#5F8A2C'), tip: hex('#9DBB45') };

type Land = ReturnType<typeof lie>;
/** What hangs from a bone, all in its own space. */
function hangs(bone: Bone, level: number, topOf: Land) {
  return grown(() => {
    const t = new Tree(level, 911 + bone.length, BARK.oak), { r } = t, few = [1, 0.7, 0.45][level]!, wide = [1, 1.3, 1.8][level]!;
    t.H = 1e6;
    const round = (n: number, rx: number, rz: number, cx: number, cz: number, lo: number, hi: number, skips: (a: number) => boolean) => {
      for (let i = 0; i < n * few; i++) {
        const a = ((i + r()) / (n * few)) * Math.PI * 2; if (skips(a)) continue;
        const k = 0.9 + 0.08 * r(), x = cx + Math.cos(a) * rx * k, z = cz + Math.sin(a) * rz * k, y = topOf(x, z);
        if (y !== null) hang(t, [x, y - 0.1, z], a, lo + (hi - lo) * r() ** 2, (1.7 + 1.2 * r()) * wide, r() < 0.7 ? LAYER.vine : LAYER.willow, VINE, 1.5);
      }
    };
    // Brush over the turf, some of it in flower.
    const brush = (n: number, rx: number, rz: number, cz: number, big: number) => {
      for (const [share, leaf, layer] of [[0.8, LEAF.great, LAYER.broad], [0.2, BLOOM, LAYER.broad2]] as const) {
        for (let i = 0; i < Math.ceil(n * share); i++) { const a = r() * Math.PI * 2, q = Math.sqrt(r()) * 0.95, x = Math.cos(a) * rx * q, z = cz + Math.sin(a) * rz * q, y = topOf(x, z), w = big * (0.7 + 0.8 * r()); if (y !== null) t.mass([x, y + 0.15, z], [w, w * 0.62, w]); }
        t.crown({ layers: [layer], ...leaf, per: 1.5, size: 1.05, inner: 0.4, wood: 0, bendTo: 0.2, flat: 0.5, vary: 0.5 });
        t.masses = [];
      }
    };
    if (bone === 'chest') brush(46, 17, 15, -3, 1.5);
    if (bone === 'pelvis') brush(15, 9.6, 9.6, 1, 1.3);
    if (bone === 'head') brush(9, 6.4, 5.6, -2.4, 1);
    if (bone === 'chest') round(64, 18.4, 16.4, 0, -3, 2.5, 9, (a) => Math.sin(a) > 0.86);
    if (bone === 'pelvis') round(26, 10.6, 10.6, 0, 1, 2, 6, () => false);
    if (bone === 'head') {
      round(16, 7.6, 6.8, 0, -2.4, 1, 2.6, (a) => Math.sin(a) > 0.6);
      for (let i = 0; i < 44 * few; i++) { const u = (i + r()) / (44 * few) * 2 - 1, row = i % 3; hang(t, [u * 5.2, -7.9 - (1 - u * u) * 0.7 - row * 0.4, 6.6 - Math.abs(u) * 2.4 - row * 1.6], Math.PI / 2 + u * 0.7, (3.2 + 4.4 * (1 - u * u)) * (0.75 + 0.35 * r()), 1.7 * wide, LAYER.willow, BEARD, 0.15); }
    }
    return t;
  });
}

/** All that grows on `bone`, as one tree's arrays, on its land as that is `drawn`: what the stones are run together from lies up to a metre under or over it. */
export function garden(bone: Bone, level: number, drawn: ReturnType<typeof sculpt>): Grown {
  const topOf = lie(drawn, bone);
  const parts: { g: Grown; at: readonly [number, number, number]; size: number; yaw: number }[] = [{ g: hangs(bone, level, topOf), at: [0, 0, 0], size: 1, yaw: 0 }];
  for (const [kind, variant, x, z, size, yaw] of WOOD[bone] ?? []) { const y = topOf(x, z); if (y !== null) parts.push({ g: growTree(kind, variant, level), at: [x, y - 0.3, z], size, yaw }); }
  const points = parts.reduce((n, { g }) => n + g.place.length / 5, 0), place = new Float32Array(points * 5), look = new Uint8Array(points * 16), index = new Uint32Array(parts.reduce((n, { g }) => n + g.index.length, 0));
  let p = 0, i = 0;
  for (const { g, at, size, yaw } of parts) {
    const c = Math.cos(yaw), s = Math.sin(yaw), n = g.place.length / 5;
    look.set(g.look, p * 16);
    for (let v = 0; v < n; v++) {
      const [x, y, z] = [g.place[v * 5]! * size, g.place[v * 5 + 1]! * size, g.place[v * 5 + 2]! * size], o = (p + v) * 5, f = (p + v) * 16, nx = g.look[v * 16]! - 127.5, nz = g.look[v * 16 + 2]! - 127.5;
      place[o] = x * c + z * s + at[0]; place[o + 1] = y + at[1]; place[o + 2] = z * c - x * s + at[2]; place[o + 3] = g.place[v * 5 + 3]!; place[o + 4] = g.place[v * 5 + 4]!;
      look[f] = nx * c + nz * s + 127.5; look[f + 2] = nz * c - nx * s + 127.5;
    }
    for (let k = 0; k < g.index.length; k++) index[i + k] = g.index[k]! + p;
    p += n; i += g.index.length;
  }
  return { place, look, index } as unknown as Grown;
}

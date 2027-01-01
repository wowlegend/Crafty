// The village's small things, its walls and its lights, as data (its buildings and people are hubLayout.ts). Apart from
// those because the page needs them only once the village is drawn or walked round: this loads with
// render/HubModels.tsx, the night and the terrain worker, not at boot.

import { seeded } from '../utils/maths.ts';
import type { BuildingKind } from './hubLayout.ts';

type P2 = readonly [x: number, z: number];
type P3 = readonly [x: number, y: number, z: number];
/** What stands about the village: each but the bunting a mesh of building-props.glb. */
export type PropKind = 'lamp' | 'gate' | 'sign' | 'banner' | 'bench' | 'well' | 'cart' | 'flowers' | 'woodpile' | 'barrel' | 'crate' | 'washing' | 'fence' | 'step' | 'step2';
export interface StandingProp { kind: PropKind; at: P2; yaw?: number }
/** A string of flags from one post to another: [x, z, metres up] at each end. */
interface Bunting { kind: 'bunting'; from: P3; to: P3 }

/** The trodden ways, earth and gravel between the stones: { way: [x, z] from point to point, wide }, metres. The first is the road out. */
export const HUB_LANES: readonly { way: readonly P2[]; wide: number }[] = [
  { way: [[0.5, 7.6], [0.35, 10.2], [0.55, 13.2], [1.1, 16.6], [2.0, 20.4], [2.7, 25], [2.2, 30]], wide: 1.9 },
  { way: [[0.5, -6.6], [0.4, -8.4], [0.1, -11]], wide: 3 },
  { way: [[7.2, -4.7], [8.4, -5.6], [9.8, -6.6]], wide: 2.6 }, { way: [[-6.4, -4.2], [-7.6, -4.9], [-9.0, -5.7]], wide: 2.6 },
  { way: [[7.6, 1.5], [8.6, 1.5], [9.6, 1.5]], wide: 2.4 }, { way: [[-6.8, 2.2], [-7.8, 2.4], [-8.8, 2.4]], wide: 3.2 },
  { way: [[6.6, 6.6], [7.6, 7.9], [8.9, 9.3]], wide: 2.2 }, { way: [[-5.6, 6.6], [-6.7, 7.9], [-7.8, 9.2]], wide: 2.4 },
];

/** The old road from the square through the gate and down to the first step: flat stones two abreast, each row half a stone on from the last, and more of them gone the farther from the fire. */
function oldRoad(): StandingProp[] {
  const out: StandingProp[] = [], r01 = seeded(77), { way } = HUB_LANES[0]!;
  let left = 1.2;
  for (let s = 1; s < way.length; s++) {
    const [ax, az] = way[s - 1]!, [bx, bz] = way[s]!, long = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / long, dz = (bz - az) / long;
    for (; left < long; left += 0.63) {
      const side = out.length % 2 ? 1 : -1, off = side * (0.52 + 0.1 * r01()), along = left + 0.14 * (r01() - 0.5), x = ax + dx * along - dz * off, z = az + dz * along + dx * off, turn = (r01() - 0.5) * 0.36, gone = r01() < Math.max(0, (z - 13) / 17) * 0.6;
      out.push({ kind: gone ? 'step2' : 'step', at: [x, z], yaw: Math.atan2(-dz, dx) + turn });
    }
    left -= long;
  }
  return out.filter((it) => it.kind === 'step');
}

/**
 * The small things: { kind (a mesh of building-props.glb), at: [x, z], yaw? }, or a string of flags { kind, from, to }. They stand
 * on the drawn ground wherever it is.
 */
export const HUB_PROPS: readonly (StandingProp | Bunting)[] = [
  // lanterns: the square's corners, the fire's sides, the road out
  { kind: 'lamp', at: [-6.3, -6.2], yaw: 0.9 }, { kind: 'lamp', at: [7.2, -6.2], yaw: 2.4 },
  { kind: 'lamp', at: [-6.3, 7.1], yaw: -0.8 }, { kind: 'lamp', at: [7.2, 7.1], yaw: -2.4 },
  { kind: 'lamp', at: [-2.6, 14.8], yaw: 0.2 }, { kind: 'lamp', at: [4.4, 18.8], yaw: 3.3 },
  // the gate, the sign, the banners either side of the way to the ring
  { kind: 'gate', at: [0.5, 11.1], yaw: 0 }, { kind: 'sign', at: [3.9, 12.5], yaw: 0.5 },
  { kind: 'banner', at: [-3.9, -7.5], yaw: 0.25 }, { kind: 'banner', at: [4.9, -7.5], yaw: -0.25 },
  // bunting, strung from one post to another: [x, z, metres up] at each end
  { kind: 'bunting', from: [-6.3, -6.2, 3.0], to: [-3.9, -7.4, 4.5] }, 
  { kind: 'bunting', from: [4.9, -7.4, 4.5], to: [7.2, -6.2, 3.0] }, { kind: 'bunting', from: [-6.3, 7.1, 3.0], to: [-2.2, 11.1, 3.5] },
  { kind: 'bunting', from: [3.2, 11.1, 3.5], to: [7.2, 7.1, 3.0] },
  // seats about the fire, its south side left open
  { kind: 'bench', at: [-2.9, -4.6], yaw: 1.4 }, { kind: 'bench', at: [3.9, -4.6], yaw: -1.4 },
  // the square's working corners
  { kind: 'well', at: [-4.4, 4.4], yaw: 0.5 }, { kind: 'cart', at: [5.2, 4.9], yaw: 2.5 },
  { kind: 'flowers', at: [-2.3, 6.9], yaw: 0.2 }, { kind: 'flowers', at: [3.2, 7], yaw: -0.3 },
  { kind: 'flowers', at: [-3.6, -8.6], yaw: 0.1 }, { kind: 'flowers', at: [4.6, -8.6], yaw: -0.2 },
  { kind: 'woodpile', at: [15.6, -11.2], yaw: 1.2 },
  { kind: 'barrel', at: [7.1, -9.8] }, { kind: 'barrel', at: [-7.7, -9.7] }, { kind: 'barrel', at: [-7.1, -10.4] },
  { kind: 'crate', at: [-8.9, -3.2], yaw: 0.4 }, { kind: 'crate', at: [-8, -3.5], yaw: 1.1 }, { kind: 'barrel', at: [10.1, -3.2] },
  { kind: 'crate', at: [-6.6, 13.8], yaw: 0.3 }, { kind: 'washing', at: [15.4, 6.2], yaw: 1.1 },
  // fences: the cottages' gardens
  { kind: 'fence', at: [8.2, 13.4], yaw: 1.2 }, { kind: 'fence', at: [9.3, 15.3], yaw: 0.75 }, { kind: 'fence', at: [11.2, 16.4], yaw: 0.15 }, { kind: 'fence', at: [13.4, 16.3], yaw: -0.2 },
  { kind: 'fence', at: [16.4, -1], yaw: 1.55 }, { kind: 'fence', at: [16.4, 1.2], yaw: 1.6 }, { kind: 'fence', at: [16.2, 3.4], yaw: 1.7 },
  // the old road, and stepping stones from the square to each door
  ...oldRoad(),
  ...[[8.6, 2], [-7.9, 1.9], [-7.8, 3], [8.7, 0.9], [7.9, 8.1], [8.7, 9.7], [-6.4, 8.3], [-6.9, 9.5], [9, -5.5]]
    .map(([x, z], i): StandingProp => ({ kind: i % 3 ? 'step' : 'step2', at: [x, z], yaw: i * 1.7 })),
];

export interface Box { at: P3; half: P3 }
const COTTAGE: readonly Box[] = [{ at: [0, 1.2, 0], half: [2.7, 1.7, 2.15] }, { at: [0, 3.9, 0], half: [2.75, 0.6, 1.0] }, { at: [0.95, -0.05, 2.6], half: [0.95, 0.36, 0.4] },
  { at: [-1.4, 5.35, -0.85], half: [0.46, 0.95, 0.45] }]; // the last is the chimney
/**
 * What stops a body, in each building's own frame: boxes { at: [x, y, z] (their middle), half: [x, y, z] }, y from
 * the terrace's top. Open sheds and awnings have only their posts, hearth and counter: a roof you can walk under is air.
 */
export const HUB_WALLS: Readonly<Record<BuildingKind, readonly Box[]>> = {
  cabin: COTTAGE,
  house: [...COTTAGE, { at: [-1.35, 0.35, 2.62], half: [0.8, 0.55, 0.42] }, { at: [2.2, 0.3, 2.45], half: [0.34, 0.5, 0.34] }],
  lodge: [{ at: [0, 1.4, 0], half: [4.4, 1.9, 2.85] }, { at: [0, 4.9, 0], half: [4.6, 0.65, 1.6] }, { at: [0, 0.0, 3.6], half: [4.4, 0.44, 0.95] },
    { at: [-4.2, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [-1.75, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [1.75, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [4.2, 1.4, 4.25], half: [0.2, 1.1, 0.2] }, { at: [2.7, 7.1, -1.2], half: [0.6, 1.0, 0.6] }],
  forge: [{ at: [0, 1.0, -2.3], half: [3.1, 1.3, 0.28] }, { at: [-2.9, 0.9, -1.1], half: [0.26, 1.6, 1.3] }, { at: [2.9, 0.4, -1.5], half: [0.26, 0.7, 0.9] },
    { at: [0, 0.4, -1.1], half: [1.55, 0.6, 0.95] }, { at: [0, 2.9, -1.6], half: [0.75, 1.1, 0.6] }, { at: [0, 5.55, -1.75], half: [0.68, 1.55, 0.72] }, { at: [-2.05, 0.2, 0.9], half: [0.4, 0.42, 0.78] }, { at: [0.9, 0.35, 1.15], half: [0.3, 0.5, 0.2] },
    { at: [-2.9, 1.2, 2.3], half: [0.22, 1.5, 0.22] }, { at: [2.9, 1.2, 2.3], half: [0.22, 1.5, 0.22] }],
  stall: [{ at: [0, 0.4, 1.0], half: [2.4, 0.64, 0.42] }, { at: [-2.1, 0.4, 0], half: [0.4, 0.64, 1.0] }, { at: [2.1, 0.4, -0.45], half: [0.4, 0.64, 0.5] },
    { at: [-0.9, 0.5, -1.2], half: [0.9, 0.75, 0.42] }, { at: [0.8, 0.3, -1.25], half: [0.5, 0.45, 0.45] }], // its baskets stop nobody: one pinned a hero between itself and the lodge
  watchtower: [{ at: [0, 1.6, 0], half: [1.5, 1.6, 1.5] }], // for whoever walks round it: a body meets its own shape (HubModels)
};

/** The same for the small things that are more than a step high, or that a body would show it had walked through. */
export const HUB_PROP_WALLS: Readonly<Partial<Record<PropKind, readonly Box[]>>> = {
  lamp: [{ at: [0, 1.2, 0], half: [0.16, 1.5, 0.16] }], banner: [{ at: [0, 1.5, 0], half: [0.16, 1.8, 0.16] }],
  gate: [{ at: [-2.1, 1.6, 0], half: [0.42, 1.9, 0.4] }, { at: [2.1, 1.6, 0], half: [0.42, 1.9, 0.4] }],
  sign: [{ at: [0, 0.9, 0], half: [0.12, 1.2, 0.12] }], bench: [{ at: [0, 0.2, 0], half: [0.95, 0.33, 0.26] }],
  well: [{ at: [0, 0.35, 0], half: [0.98, 0.5, 0.7] }, { at: [0, 0.35, 0], half: [0.7, 0.5, 0.98] }],
  cart: [{ at: [0, 0.55, 0], half: [1.2, 0.72, 0.72] }], woodpile: [{ at: [0, 0.45, 0], half: [1.1, 0.7, 0.42] }],
  barrel: [{ at: [0, 0.4, 0], half: [0.34, 0.55, 0.34] }], crate: [{ at: [0, 0.3, 0], half: [0.38, 0.45, 0.38] }],
  fence: [{ at: [0, 0.4, -0.04], half: [1.08, 0.6, 0.1] }], flowers: [{ at: [0, 0.05, 0], half: [0.72, 0.16, 0.5] }],
};

/** The lights that fall on the village after dark, in each thing's own frame: { at, reach (metres), power }. A window's
 *  is the warm patch it throws. render/villageGeometry.ts paints them onto the walls and the paving. */
interface Light { at: P3; reach: number; power: number }
const COTTAGE_LIGHTS: readonly Light[] = [{ at: [2.05, 2.0, 2.6], reach: 5.5, power: 1.2 }, { at: [-1.05, 1.6, 2.7], reach: 4.5, power: 0.8 }];
export const HUB_LIGHTS: Readonly<Partial<Record<BuildingKind | PropKind, readonly Light[]>>> = {
  lodge: [{ at: [-1.6, 2.2, 3.3], reach: 6, power: 1.2 }, { at: [1.6, 2.2, 3.3], reach: 6, power: 1.2 }, { at: [-2.7, 1.9, 3.3], reach: 5, power: 0.7 }, { at: [2.7, 1.9, 3.3], reach: 5, power: 0.7 }, { at: [0, 4.0, 5.2], reach: 5, power: 0.6 }],
  forge: [{ at: [0, 1.6, -0.6], reach: 7, power: 2.0 }, { at: [0, 2.2, 2.3], reach: 5.5, power: 1.0 }],
  stall: [{ at: [-1.2, 2.2, 1.5], reach: 6, power: 1.2 }, { at: [1.2, 2.2, 1.5], reach: 6, power: 1.2 }],
  watchtower: [{ at: [0, 8.4, 0], reach: 8, power: 2.0 }, { at: [1.66, 5.15, -1.66], reach: 5.5, power: 1.0 }, { at: [1.25, 2.15, -1.7], reach: 6, power: 1.2 }],
  cabin: COTTAGE_LIGHTS, house: COTTAGE_LIGHTS,
  lamp: [{ at: [0.78, 2.4, 0], reach: 7.5, power: 1.5 }],
  gate: [{ at: [-1.55, 2.3, 0], reach: 6, power: 1.1 }, { at: [1.55, 2.3, 0], reach: 6, power: 1.1 }],
};

/** Where smoke leaves a roof, in the building's frame, and how much of it (1 a cooking fire). */
export const HUB_SMOKE: Readonly<Partial<Record<BuildingKind, { at: P3; size: number }>>> = {
  lodge: { at: [2.7, 8.2, -1.2], size: 1.1 }, forge: { at: [0, 7.1, -1.75], size: 1.3 }, cabin: { at: [-1.4, 6.4, -0.85], size: 0.7 },
};

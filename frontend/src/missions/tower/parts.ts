// parts.ts: everything in the tower that moves or answers a blow: the plate, the works' stone with its rails and press,
// the hatch bars, the gate, the front door and the treasure chest; and, passed on from their own files, the hourglasses
// (glass.ts), the thorns and the wave a stomp sends out (hazards.ts).
//
// Each builder returns { group, set }: the game places the group and calls set every frame. A part's own y is the tower's n;
// the rails and the thorns are already at their places in the tower's frame. Nothing here reads a clock or allocates in set.
import * as THREE from 'three';
import { cast, shaped } from './clay.ts';
import { surface, plain } from './surfaces.ts';
import { seeded, turned, block, bar, laid, put, mesh, around, ball, emblem } from './shapes.ts';
import type { V2, V3 } from './shapes.ts';
import { PLATE, RAIL, PRESS } from './plan.ts';
import { TAU, clamp01, smooth } from '../../utils/maths.ts';

/** What a builder gives: a group to place, and what sets it for a frame from plain numbers. */
export interface Part<State> { group: THREE.Group; set: (state: State) => void }
export { buildGlasses } from './glass.ts';
export { buildThorns, buildRing } from './hazards.ts';

const iron = () => plain('iron', () => new THREE.MeshStandardMaterial({ color: '#6d727c', roughness: 0.5, metalness: 0.4 }));
/** Carvings that shine: each part has its own, since each glows by its own state. */
const shine = (color: THREE.ColorRepresentation, strength = 1, stone = '#2A1810') => new THREE.MeshStandardMaterial({ color: stone, emissive: color, emissiveIntensity: strength, roughness: 0.5 });
const EMBER = new THREE.Color('#FF5A0A'), CALM = new THREE.Color('#4FE39A'), GOLDEN = '#FFAE1C', AMBER = '#B5832A';
const lying = -Math.PI / 2; // turns a relief that faces +z to look up
const flat = { cast: false };

type Shape = THREE.BufferGeometry;
type Stroke = readonly [x1: number, y1: number, x2: number, y2: number];
/** One letter of the builders' script, `h` tall on the plane z = 0: a stem and one to three strokes. */
function rune(rand: () => number, h: number) {
  const w = h * 0.55, line = ([x1, y1, x2, y2]: Stroke) => put(block(Math.hypot(x2 - x1, y2 - y1) + h * 0.1, h * 0.17, h * 0.09, h * 0.03), (x1 + x2) / 2, (y1 + y2) / 2, 0, 0, 0, Math.atan2(y2 - y1, x2 - x1));
  const x = rand() < 0.5 ? -w / 2 : 0, t = h / 2;
  const more: Stroke[] = [[x, t, w / 2, t * 0.3], [x, 0, w / 2, t * 0.55], [x, -t * 0.2, w / 2, -t], [-w / 2, t * 0.2, w / 2, t * 0.2], [x, t * 0.1, w / 2, -t * 0.4]];
  const from = Math.floor(rand() * more.length);
  return [line([x, -t, x, t]), line(more[from]), line(more[(from + 2) % more.length])];
}

/** The pressure plate, on y = 0. set({ t, pressed }): 0..1 sinks it to 3 cm and calms its light from ember to green. */
export function buildPlate(): Part<{ t?: number; pressed?: number }> {
  const group = new THREE.Group(), top = new THREE.Group(), R = PLATE.radius, rand = seeded(7);
  const kerb = mesh([turned([[R, 0], [R, 0.018], [R - 0.02, 0.03], [R - 0.09, 0.03], [R - 0.095, 0]], 44)], surface('trim'));
  // Its top is carved within 3 cm, so that all of it still shows when it is down.
  const rim = R - 0.105, SINK = 0.126, disc = emblem(0.52, 0.08, 12);
  const stone = mesh([turned([[rim, -0.02], [rim, 0.112], [rim - 0.025, 0.131], [0.69, 0.132]], 44), turned([[0.45, 0.132], [0.44, 0.143], [0.4, 0.149], [0, 0.149]], 36)], surface('trim'));
  const gold = mesh([turned([[0.7, 0.13], [0.695, 0.142], [0.67, 0.142], [0.66, 0.132], [0.485, 0.132], [0.477, 0.142], [0.455, 0.142], [0.45, 0.13]], 44), ...disc.gold.map((g) => put(g, 0, 0.146, 0, lying))], surface('gold'), flat);
  const light = shine(EMBER);
  const runes = around(12, (k, a) => rune(rand, 0.142).map((g) => put(put(g, 0, 0, 0, lying), 0.572 * Math.cos(a), 0.134, 0.572 * Math.sin(a), 0, -a - Math.PI / 2))).flat();
  top.add(stone, gold, mesh([...runes, ...disc.sand.map((g) => put(g, 0, 0.146, 0, lying))], light, flat));
  group.add(kerb, top);
  const set = ({ t = 0, pressed = 0 }: { t?: number; pressed?: number }) => {
    const k = smooth(pressed);
    top.position.y = -SINK * k;
    light.emissive.copy(EMBER).lerp(CALM, k);
    light.emissiveIntensity = 1.05 - 0.3 * k + (1 - k) * 0.3 * Math.sin(t * 2.6);
  };
  set({});
  return { group, set };
}

// ----------------------------------------------------------------------------------------------- the works

const GAUGE = 0.5; // metres from the track's middle to each rail; the stone's rollers are grooved to it

export function stoneClay() {
  const S = [-1, 1], AX = 0.8, stone = [block(1.7, 1.7, 1.7, 0.02)], gold: Shape[] = [], light: Shape[] = [], metal: Shape[] = [];
  for (const a of S) for (const b of S) {
    stone.push(put(block(1.4, 0.3, 0.3, 0.085), 0, a * AX, b * AX), put(block(0.3, 1.4, 0.3, 0.085), a * AX, 0, b * AX), put(block(0.3, 0.3, 1.4, 0.085), a * AX, b * AX, 0));
    for (const c of S) gold.push(put(block(0.36, 0.36, 0.36, 0.09), a * 0.79, b * 0.79, c * 0.79));
  }
  const roller = () => turned([[0, -0.6], [0.17, -0.6], [0.17, -0.57], [0.09, -0.545], [0.09, -0.455], [0.17, -0.43], [0.17, 0.43], [0.09, 0.455], [0.09, 0.545], [0.17, 0.57], [0.17, 0.6], [0, 0.6]], 14);
  for (const s of S) metal.push(put(roller(), s * 0.83, -0.83, 0, Math.PI / 2), put(roller(), 0, 0.83, s * 0.83, 0, 0, Math.PI / 2));
  for (const [rx, ry] of [[0, 0], [0, Math.PI], [0, Math.PI / 2], [0, -Math.PI / 2], [lying, 0], [-lying, 0]]) {
    const face = (g: Shape) => put(g, 0, 0, 0, rx, ry), e = emblem(0.92, 0.42, 8);
    for (const s of S) gold.push(face(put(block(1.3, 0.055, 0.05, 0.015), 0, s * 0.62, 0.875)), face(put(block(0.055, 1.3, 0.05, 0.015), s * 0.62, 0, 0.875)));
    gold.push(...e.gold.map((g) => face(put(g, 0, 0, 0.85))));
    light.push(...e.sand.map((g) => face(put(g, 0, 0, 0.85))));
    for (const a of S) for (const b of S) light.push(face(put(laid(new THREE.OctahedronGeometry(1, 0)), a * 0.49, b * 0.49, 0.85, 0, 0, 0, [0.055, 0.075, 0.035])));
  }
  return cast({ stone, gold, metal, light });
}
/** The works' stone, 2 m about its origin. It rolls along x on the rollers under it and along z on those over it.
 *  set({ t, lit }): the glow of its carvings, 0..1. */
export function buildStone(made = stoneClay()): Part<{ t?: number; lit?: number }> {
  const glow = shine(GOLDEN, 1, AMBER), group = new THREE.Group();
  group.add(mesh([shaped(made.stone)], surface('trim', { color: '#F6DDB4' })), mesh([shaped(made.gold)], surface('gold')), mesh([shaped(made.metal)], iron()), mesh([shaped(made.light)], glow, flat));
  const set = ({ t = 0, lit = 0 }: { t?: number; lit?: number }) => { glow.emissiveIntensity = 0.05 + lit * (0.75 + 0.12 * Math.sin(t * 2.1)); };
  set({});
  return { group, set };
}

/** Both of the stone's tracks and the press, at their places in the tower. set({ t, pressed }): the press's light. */
export function buildRails(): Part<{ t?: number; pressed?: number }> {
  const stone: Shape[] = [], gold: Shape[] = [], metal: Shape[] = [], light: Shape[] = [];
  const reach = (RAIL.steps * RAIL.step) / 2 + 1; // the stone's own half past its last place
  const track = (place: (g: Shape) => Shape) => {
    const lay = (list: Shape[], g: Shape, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => list.push(place(put(g, x, y, z, rx, ry, rz)));
    for (let k = 0, n = 19; k < n; k++) lay(stone, block(0.2, 0.034, 1.42, 0.012), -reach + 0.14 + (k * (2 * reach - 0.28)) / (n - 1), 0.017, 0);
    for (const s of [-1, 1]) {
      lay(metal, block(2 * reach, 0.022, 0.15, 0.008), 0, 0.042, s * GAUGE);
      lay(metal, block(2 * reach, 0.04, 0.066, 0.014), 0, 0.06, s * GAUGE);
      lay(stone, block(0.2, 0.24, 1, 0.03), s * (reach + 0.1), 0.12, 0);
      lay(gold, block(0.24, 0.07, 1.06, 0.022), s * (reach + 0.1), 0.262, 0);
      for (const z of [-0.3, 0.3]) lay(gold, turned([[0.07, 0], [0.075, 0.04], [0.045, 0.07], [0, 0.078]], 10), s * reach, 0.15, z, 0, 0, s * Math.PI / 2);
    }
    for (let k = 0; k <= RAIL.steps; k++) {
      const x = -reach + 1 + k * RAIL.step;
      lay(gold, turned([[0.17, 0], [0.17, 0.03], [0.14, 0.042], [0.1, 0.042]], 20), x, 0, 0);
      lay(gold, turned([[0.1, 0.03], [0.09, 0.055], [0.05, 0.073], [0, 0.079]], 14), x, 0, 0);
    }
  };
  track((g) => put(g, 0, RAIL.floor.n, RAIL.floor.z));
  track((g) => put(g, RAIL.ceiling.x, RAIL.ceiling.n, 0, Math.PI, Math.PI / 2));

  const on = (g: Shape, x = 0, y = 0, z = 0, ry = 0) => put(put(g, x, y, z, 0, 0, 0), 0, 0, 0, 0, ry), seat = (g: Shape) => put(g, PRESS.x, PRESS.n, PRESS.z);
  stone.push(seat(put(block(1.96, 0.05, 1.96, 0.012), 0, 0.02, 0)));
  const e = emblem(0.86, 0.09, 12);
  gold.push(...e.gold.map((g) => seat(put(g, 0, 0.044, 0, lying))));
  light.push(...e.sand.map((g) => seat(put(g, 0, 0.044, 0, lying))));
  const dart = new THREE.Shape([[-0.2, 0.02], [0, -0.13], [0.2, 0.02], [0.2, 0.09], [0, -0.05], [-0.2, 0.09]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (let k = 0; k < 4; k++) {
    const ry = (k * Math.PI) / 2;
    gold.push(seat(on(block(2.1, 0.07, 0.1, 0.018), 0, 0.035, 1, ry)), seat(on(put(block(0.24, 0.076, 0.24, 0.03), 0.93, 0.038, 0.93), 0, 0, 0, ry)));
    light.push(seat(on(put(laid(new THREE.ExtrudeGeometry(dart, { depth: 0.02, bevelEnabled: false })), 0, 0.044, 0.72, lying, 0, Math.PI), 0, 0, 0, ry)));
  }
  const glow = shine(EMBER), group = new THREE.Group();
  group.add(mesh(stone, surface('trim'), flat), mesh(metal, iron(), flat), mesh(gold, surface('gold'), flat), mesh(light, glow, flat));
  const set = ({ t = 0, pressed = 0 }: { t?: number; pressed?: number }) => {
    glow.emissive.copy(EMBER).lerp(CALM, pressed);
    glow.emissiveIntensity = 1.05 - 0.2 * pressed + (1 - pressed) * 0.3 * Math.sin(t * 2.6);
  };
  set({});
  return { group, set };
}

// ------------------------------------------------------------------------------------- what bars the way

/** Two like halves, the second the first turned half round, each drawn once a material. `move(half)` places them. */
function pair(group: THREE.Group, parts: readonly (readonly [Shape[], THREE.Material])[], reach: number) {
  const all = parts.map(([list, material]) => {
    const one = mesh(list, material), two = new THREE.InstancedMesh(one.geometry, material, 2);
    two.castShadow = two.receiveShadow = true;
    two.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, reach / 2, 0), reach * 1.5); // wide enough for every pose
    group.add(two);
    return two;
  });
  return (k: number, matrix: THREE.Matrix4) => { for (const m of all) { m.setMatrixAt(k, matrix); m.instanceMatrix.needsUpdate = true; } };
}
const step = new THREE.Matrix4();
const cut = (points: readonly V2[], depth: number, bevel: number) => laid(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }), 0.35).translate(0, 0, bevel - depth / 2);
/** Points of a half circle at x <= 0, top to bottom, `star` points long in and out. */
const halfRound = (r: number, n: number, inner = r) => Array.from({ length: n + 1 }, (_, i): V2 => { const a = Math.PI / 2 + (i / n) * Math.PI, q = i % 2 ? inner : r; return [q * Math.cos(a), q * Math.sin(a)]; });

/** The grate over a hatch, in the plane y = 0 about its origin. set({ open }): 0..1 draws its halves apart along x. */
export function buildBars({ width, depth }: { width: number; depth: number }): Part<{ open?: number }> {
  const W = width / 2, metal: Shape[] = [], gold: Shape[] = [], light: Shape[] = [];
  const rod = (r: number, long: number) => turned([[0, -long / 2], [r * 0.8, -long / 2 + 0.01], [r, -long / 2 + 0.04], [r, long / 2 - 0.04], [r * 0.8, long / 2 - 0.01], [0, long / 2]], 14);
  const collar = (r: number) => turned([[r, -0.075], [r + 0.03, -0.06], [r + 0.03, -0.03], [r + 0.045, 0], [r + 0.03, 0.03], [r + 0.03, 0.06], [r, 0.075]], 12);
  const across = [-0.375, -0.125, 0.125, 0.375].map((q) => q * depth), along = [-W * 0.72, -W * 0.36];
  for (const z of across) {
    metal.push(put(rod(0.1, W + 0.12), -W / 2 - 0.08, 0, z, 0, 0, Math.PI / 2));
    for (const x of along) gold.push(put(collar(0.1), x, 0, z, 0, 0, Math.PI / 2));
    gold.push(put(ball(0.1, 8), -0.06, 0, z));
  }
  for (const x of along) metal.push(put(rod(0.08, depth + 0.2), x, 0, 0, Math.PI / 2));
  metal.push(put(cut(halfRound(0.6, 14), 0.19, 0.02), 0, 0, 0, lying));
  gold.push(put(cut(halfRound(0.56, 8, 0.36), 0.27, 0.035), 0, 0, 0, lying), put(cut(halfRound(0.24, 10), 0.34, 0.03), 0, 0, 0, lying));
  light.push(put(cut(halfRound(0.13, 8), 0.37, 0.02), 0, 0, 0, lying));
  const group = new THREE.Group(), glow = shine('#FF8A2E', 1.3);
  const place = pair(group, [[metal, iron()], [gold, surface('gold')], [light, glow]], W * 2 + depth);
  const set = ({ open = 0 }: { open?: number }) => {
    const x = smooth(open) * (W + 0.12);
    place(0, step.makeTranslation(-x, 0, 0));
    place(1, step.makeRotationY(Math.PI).setPosition(x, 0, 0));
    glow.emissiveIntensity = 1.3 * (1 - 0.7 * open);
  };
  set({});
  return { group, set };
}

/** A tortoise seen from above, its head toward +y, about 1.5 long at scale 1, `fine` for one seen large: { gold, shell }. */
function tortoise(scale: number, fine = true): { gold: Shape[]; shell: Shape[] } {
  const gold: Shape[] = [], shell: Shape[] = [], limb: V2 = fine ? [8, 6] : [5, 5], sized = (list: Shape[], g: Shape) => list.push(put(g, 0, 0, 0, 0, 0, 0, scale));
  sized(gold, put(ball(0.5, fine ? 20 : 12), 0, 0, 0, 0, 0, 0, [0.98, 1.12, 0.52]));
  const scute = (x: number, y: number, r: number) => {
    const n = new THREE.Vector3(x / 0.98 ** 2, y / 1.12 ** 2, Math.sqrt(Math.max(0.02, 0.25 - (x / 0.98) ** 2 - (y / 1.12) ** 2)) / 0.52).normalize();
    const g = put(turned([[r, -0.02], [r * 0.94, 0.03], [r * 0.6, 0.055], [0, 0.066]], 6, { crease: 0.5 }), 0, 0, 0, 0, Math.PI / 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
    sized(shell, put(g, x, y, 0.52 * Math.sqrt(Math.max(0, 0.25 - (x / 0.98) ** 2 - (y / 1.12) ** 2))));
  };
  scute(0, 0, 0.17); scute(0, 0.29, 0.14); scute(0, -0.29, 0.14);
  for (const s of [-1, 1]) {
    scute(s * 0.255, 0.15, 0.135); scute(s * 0.255, -0.15, 0.135); scute(s * 0.2, 0.4, 0.075); scute(s * 0.2, -0.4, 0.075); scute(s * 0.4, 0, 0.075);
    sized(gold, bar([[s * 0.32, 0.36, 0.02], [s * 0.52, 0.5, 0.07], [s * 0.62, 0.66, 0.05]], (q) => 0.105 - 0.03 * q - 0.07 * Math.max(0, q - 0.8) * 5, ...limb));
    sized(gold, bar([[s * 0.32, -0.36, 0.02], [s * 0.48, -0.52, 0.06], [s * 0.53, -0.68, 0.04]], (q) => 0.095 - 0.03 * q - 0.06 * Math.max(0, q - 0.8) * 5, ...limb));
    sized(gold, put(ball(0.022, 6), s * 0.075, 0.81, 0.15));
  }
  sized(gold, bar([[0, 0.48, 0.04], [0, 0.62, 0.09], [0, 0.76, 0.1], [0, 0.9, 0.08]], (q) => (q < 0.4 ? 0.09 : q < 0.95 ? 0.09 + 0.05 * Math.sin((q - 0.4) * 5.2) : 0.03), fine ? 10 : 6, fine ? 8 : 6));
  sized(gold, bar([[0, -0.5, 0.03], [0, -0.66, 0.04], [0.02, -0.76, 0.03]], (q) => 0.06 * (1.02 - q), 6, 4));
  return { gold, shell };
}

/** The treasure's gate, base at y = 0, its crest toward +z. set({ open }): 0..1 sinks it into the floor, whole. */
export function buildGate({ width, height }: { width: number; height: number }): Part<{ open?: number }> {
  const gold: Shape[] = [], n = 7, crest = height * 0.55, gap = (width - 0.36) / (n - 1);
  for (let k = 0; k < n; k++) {
    const x = -width / 2 + 0.18 + k * gap;
    gold.push(put(turned([[0, 0], [0.03, 0.06], [0.085, 0.24], [0.085, 0.27], [0.05, 0.34], [0.07, 0.4], [0.07, height - 0.4], [0.05, height - 0.34], [0.085, height - 0.27], [0.03, height - 0.06], [0, height]], 9), x, 0, 0));
    for (const y of [0.62, 1.5, height - 1.12, height - 0.62]) gold.push(put(block(0.2, 0.2, 0.19, 0.045), x, y, 0, 0, 0, Math.PI / 4));
  }
  for (const y of [0.62, 1.5, height - 1.12, height - 0.62]) gold.push(put(block(width - 0.06, 0.13, 0.11, 0.03), 0, y, 0));
  gold.push(put(turned([[0, -0.09], [0.94, -0.09], [1.0, -0.05], [1.0, 0.08], [0.94, 0.12], [0.87, 0.12], [0.84, 0.075], [0, 0.075]], 40), 0, crest, 0, Math.PI / 2));
  gold.push(...around(16, (_, a) => put(ball(0.035, 6), 0.915 * Math.cos(a), crest + 0.915 * Math.sin(a), 0.12)));
  const t = tortoise(0.88), up = (g: Shape) => put(g, 0, crest - 0.06, 0.075);
  gold.push(...t.gold.map(up));
  const jade = plain('jade', () => new THREE.MeshPhysicalMaterial({ color: '#2FA878', roughness: 0.22, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.15 }));
  const group = new THREE.Group(), body = new THREE.Group();
  const field = turned([[0.84, 0.077], [0, 0.081]], 32);
  body.add(mesh(gold, surface('gold')), mesh(t.shell.map(up), jade), mesh([put(field, 0, crest, 0, Math.PI / 2)], plain('enamel', () => new THREE.MeshStandardMaterial({ color: '#1F4F7A', roughness: 0.35 })), flat));
  group.add(body);
  const set = ({ open = 0 }: { open?: number }) => { body.position.y = -clamp01(open) * (height + 0.3); };
  set({});
  return { group, set };
}

/** The front door: two oak leaves hinged at x = +-width / 2, base at y = 0. set({ open }): 0..1 swings them out toward
 *  +z, 100 degrees. A leaf is alike on both faces, so one turned half round is the other. */
export function buildDoor({ width, height }: { width: number; height: number }): Part<{ open?: number }> {
  const W = width / 2, wood: Shape[] = [], metal: Shape[] = [], gold: Shape[] = [], light: Shape[] = [], n = 5, rand = seeded(21), T = 0.17;
  for (let k = 0; k < n; k++) {
    const g = block(W / n - 0.004, height - 0.04, T, 0.02), uv = g.getAttribute('uv'), dx = rand() * 2, dy = rand() * 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + dx, uv.getY(i) + dy);
    wood.push(put(g, ((k + 0.5) * W) / n, height / 2, (rand() - 0.5) * 0.012));
  }
  for (const y of [0.1, height - 0.1]) metal.push(put(block(W - 0.01, 0.17, T + 0.05, 0.02), W / 2, y, 0));
  const L = W * 0.86, strap: V2[] = [[-0.03, -0.085], [L * 0.7, -0.055], [L * 0.76, -0.13], [L * 0.84, -0.06], [L, 0], [L * 0.84, 0.06], [L * 0.76, 0.13], [L * 0.7, 0.055], [-0.03, 0.085]];
  for (const y of [0.75, height - 0.75]) {
    metal.push(put(turned([[0, -0.17], [0.075, -0.17], [0.085, -0.15], [0.085, 0.15], [0.075, 0.17], [0, 0.17]], 12), 0, y, 0));
    metal.push(put(cut(strap, T + 0.055, 0.012), 0, y, 0));
    for (const s of [-1, 1]) for (const x of [0.12, L * 0.3, L * 0.52, L * 0.8]) gold.push(put(turned([[0.04, 0], [0.034, 0.018], [0, 0.03]], 7, { crease: 1.2 }), x, y, s * (T / 2 + 0.025), (s * Math.PI) / 2));
  }
  const mid = height * 0.51;
  metal.push(put(cut(halfRound(0.8, 14), T + 0.07, 0.02), W, mid, 0));
  gold.push(put(cut([...halfRound(0.8, 14), ...halfRound(0.7, 14).reverse()], T + 0.11, 0.02), W, mid, 0));
  for (const s of [-1, 1]) {
    const face = (g: Shape) => put(g, 0, 0, T / 2 + 0.03), e = emblem(1.16, 0.4, 12, true);
    // The far face's half is the near one's, looked at in a mirror: turned over top to bottom it is the same.
    const there = (g: Shape) => put(s > 0 ? g : put(g, 0, 0, 0, Math.PI), W, mid, 0);
    gold.push(...e.gold.map((g) => there(face(g))));
    light.push(...e.sand.map((g) => there(face(g))));
    const hx = W - 1.08 > 0.4 ? W - 1.08 : W * 0.45;
    metal.push(put(turned([[0.13, 0], [0.13, 0.03], [0.1, 0.045], [0.05, 0.05], [0.045, 0.09], [0, 0.1]], 16), hx, mid + 0.02, s * T / 2, (s * Math.PI) / 2));
    gold.push(put(laid(new THREE.TorusGeometry(0.17, 0.026, 6, 18), 1.2), hx, mid - 0.13, s * (T / 2 + 0.075), s * 0.12));
  }
  const group = new THREE.Group();
  const place = pair(group, [[wood, surface('plank', { color: '#D8BC98' })], [metal, iron()], [gold, surface('gold')], [light, shine(GOLDEN, 0.3, AMBER)]], Math.max(width, height));
  const set = ({ open = 0 }: { open?: number }) => {
    const a = smooth(open) * (100 / 180) * Math.PI;
    place(0, step.makeRotationY(-a).setPosition(-W, 0, 0));
    place(1, step.makeRotationY(Math.PI + a).setPosition(W, 0, 0));
  };
  set({});
  return { group, set };
}

// ---------------------------------------------------------------------------------------- the treasure chest

/** Laid rope: three strands wound round it, drawn once into a small picture that repeats along it (uv in metres). */
function ropeSkin() {
  const N = 32, face = new Uint8Array(N * N * 4), lean = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = ((x + y) / N) % 1, high = Math.sin(q * Math.PI) ** 0.6, tilt = Math.cos(q * Math.PI), o = (y * N + x) * 4;
    face.set([255 * (0.36 + 0.64 * high), 255 * (0.3 + 0.6 * high), 255 * (0.2 + 0.46 * high), 255], o);
    lean.set([128 - 74 * tilt, 128 - 74 * tilt, 205, 255], o);
  }
  const skin = (data: Uint8Array<ArrayBuffer>, space: THREE.ColorSpace) => { const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3 / (TAU * 0.042), 1 / 0.09); t.colorSpace = space; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return new THREE.MeshStandardMaterial({ map: skin(face, THREE.SRGBColorSpace), normalMap: skin(lean, THREE.NoColorSpace), color: '#FFE3B0', roughness: 0.9 });
}

const W = 1.5, D = 0.94, H = 0.6; // the chest, wide, deep and to its rim
export function chestClay() {
  const RISE = 0.36, wood: Shape[] = [], gold: Shape[] = [], lidWood: Shape[] = [], lidGold: Shape[] = [], claw: Shape[] = [], S = [-1, 1];
  for (let k = 0; k < 3; k++) {
    const y = 0.09 + 0.17 * k + 0.085;
    for (const s of S) wood.push(put(block(W - 0.08, 0.166, 0.06, 0.012), 0, y, s * (D / 2 - 0.05)), put(block(D - 0.12, 0.166, 0.06, 0.012), s * (W / 2 - 0.05), y, 0, 0, Math.PI / 2));
  }
  wood.push(put(block(W - 0.1, 0.05, D - 0.1, 0.01), 0, 0.1, 0));
  for (const s of S) {
    gold.push(put(block(W + 0.02, 0.07, 0.085, 0.018), 0, H - 0.035, s * (D / 2 - 0.045)), put(block(D, 0.07, 0.085, 0.018), s * (W / 2 - 0.035), H - 0.035, 0, 0, Math.PI / 2));
    gold.push(put(block(W + 0.02, 0.07, 0.085, 0.018), 0, 0.1, s * (D / 2 - 0.045)), put(block(D, 0.07, 0.085, 0.018), s * (W / 2 - 0.035), 0.1, 0, 0, Math.PI / 2));
    for (const z of S) gold.push(put(block(0.13, H - 0.08, 0.13, 0.025), s * (W / 2 - 0.05), H / 2 + 0.02, z * (D / 2 - 0.05)), put(ball(0.085, 8), s * (W / 2 - 0.08), 0.06, z * (D / 2 - 0.08), 0, 0, 0, [1, 0.75, 1]));
    for (const z of S) gold.push(put(block(0.11, H - 0.1, 0.05, 0.015), s * 0.36, H / 2, z * (D / 2 - 0.02)));
  }
  // The lid: staves bent over half an ellipse, and gold hoops over them.
  const staves = 7, bend = (k: number): V3 => { const a = ((k + 0.5) / staves) * Math.PI; return [(D / 2 - 0.045) * Math.cos(a), RISE * Math.sin(a), Math.atan2(RISE * Math.cos(a), (D / 2) * Math.sin(a))]; };
  const rib = (k: number) => { const a = (k / staves) * Math.PI, b = ((k + 1) / staves) * Math.PI; return Math.hypot((D / 2) * (Math.cos(a) - Math.cos(b)), RISE * (Math.sin(a) - Math.sin(b))) + 0.012; };
  for (let k = 0; k < staves; k++) {
    const [z, y, tilt] = bend(k), out = (g: Shape, by: number) => put(g, 0, H + 0.02 + y * (1 + by / RISE), z * (1 + by / D), tilt);
    lidWood.push(out(block(W - 0.08, 0.045, rib(k), 0.01), 0));
    for (const [x, w] of [[-W / 2 + 0.03, 0.09], [-0.36, 0.11], [0.36, 0.11], [W / 2 - 0.03, 0.09]]) lidGold.push(out(put(block(w, 0.06, rib(k) + 0.012, 0.014), x), 0.018));
  }
  const half = Array.from({ length: 13 }, (_, i): V2 => { const a = (i / 12) * Math.PI; return [(D / 2 - 0.05) * Math.cos(a), RISE * Math.sin(a)]; });
  for (const s of S) {
    lidWood.push(put(cut(half, 0.05, 0.008), s * (W / 2 - 0.05), H + 0.015, 0, 0, Math.PI / 2));
    lidGold.push(put(block(W + 0.02, 0.055, 0.075, 0.015), 0, H + 0.032, s * (D / 2 - 0.04)));
  }
  lidGold.push(put(block(0.15, 0.13, 0.05, 0.015), 0, H + 0.05, D / 2 + 0.01));
  // The lock: a tortoise on a round plate, its scutes of dark oak.
  const lock = tortoise(0.27, false), hung = (g: Shape) => put(g, 0, H - 0.19, D / 2 + 0.03);
  gold.push(put(turned([[0.215, 0], [0.215, 0.03], [0.19, 0.045], [0.18, 0.03], [0, 0.03]], 26), 0, H - 0.19, D / 2 - 0.01, Math.PI / 2), ...lock.gold.map(hung));
  wood.push(...lock.shell.map(hung));
  // Inside: a coil of rope, and the hook's gold claw standing in it, four talons round an open palm.
  const lie = Array.from({ length: 50 }, (_, i): V3 => { const q = i / 49, a = q * TAU * 3.25 + 0.4, R = 0.265 + 0.035 * Math.sin(q * 11); return [R * 1.75 * Math.cos(a), 0.28 + 0.17 * q + 0.012 * Math.sin(a * 2.3), R * Math.sin(a)]; });
  const rope = bar(lie, 0.042, 6, 64);
  claw.push(turned([[0, 0.12], [0.04, 0.12], [0.036, 0.3], [0.06, 0.33], [0.036, 0.36], [0.05, 0.42], [0.1, 0.45], [0.11, 0.49], [0.07, 0.53], [0, 0.55]], 12));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4, out = (g: Shape) => put(g, 0, 0, 0, 0, a);
    claw.push(out(bar([[0.05, 0.48, 0], [0.18, 0.49, 0], [0.265, 0.6, 0], [0.24, 0.74, 0], [0.13, 0.85, 0]], (q) => (q < 0.45 ? 0.036 + 0.02 * q : Math.max(0.002, 0.045 * (1 - ((q - 0.45) / 0.55) ** 1.6))), 6, 9)));
    claw.push(out(put(turned([[0.032, 0], [0, 0.13]], 6), 0.235, 0.52, 0, 0, 0, -2.0)));
  }
  const tally = (list: Shape[]) => list.reduce((sum, g) => sum + g.getAttribute('position').count, 0);
  return { ...cast({ brass: [...gold, ...lidGold, ...claw], oak: [...wood, ...lidWood], rope: [rope] }), tallies: Uint32Array.of(tally(gold), tally(lidGold), tally(claw), tally(wood), tally(lidWood)) };
}
/** The treasure chest, 1.5 m wide, base at y = 0, front toward +z. set({ t, open, glow, taken }): 0..1 swings the lid back and
 *  lifts the hook up out of it; 0..1 the light inside; `taken`: the hook is gone, and its rope. */
export function buildChest(made = chestClay()): Part<{ t?: number; open?: number; glow?: number; taken?: boolean }> {
  const brass = mesh([shaped(made.brass)], surface('gold')), oak = mesh([shaped(made.oak)], surface('plank', { color: '#B98A5C' }));
  const [gold, lidGold, claw, wood, lidWood] = made.tallies;

  // The lid and the claw share the chest's two meshes and are moved in place: they move once in the game.
  const hinge = { y: H + 0.01, z: -D / 2 + 0.03 };
  const mover = (m: THREE.Mesh, from: number, count: number) => {
    const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'), p0 = p.array.slice(from * 3, (from + count) * 3), n0 = n.array.slice(from * 3, (from + count) * 3);
    m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, -0.2), 1.6);
    return (angle: number, lift: number, size = 1) => {
      const c = Math.cos(angle), s = Math.sin(angle);
      for (let i = 0; i < count * 3; i += 3) {
        const o = from * 3 + i, y = (p0[i + 1] - hinge.y) * size, z = (p0[i + 2] - hinge.z) * size;
        p.array[o] = p0[i] * size; p.array[o + 1] = hinge.y + y * c - z * s + lift; p.array[o + 2] = hinge.z + y * s + z * c;
        n.array[o + 1] = n0[i + 1] * c - n0[i + 2] * s; n.array[o + 2] = n0[i + 1] * s + n0[i + 2] * c;
      }
      p.needsUpdate = n.needsUpdate = true;
    };
  };
  const lids = [mover(brass, gold, lidGold), mover(oak, wood, lidWood)], raise = mover(brass, gold + lidGold, claw);

  // A bed of light in the chest and a curtain that rises from its rim, both clear at their edges.
  type Lit = readonly [at: V3, clear: number];
  const lp: number[] = [], lc: number[] = [], quad = (...corners: Lit[]) => { for (const k of [0, 1, 2, 0, 2, 3]) { const [v, clear] = corners[k]; lp.push(...v); lc.push(1, 0.7, 0.3, clear); } };
  const bx = W / 2 - 0.1, bz = D / 2 - 0.1, rim = 0.5;
  quad([[-bx, 0.2, bz], 0.8], [[bx, 0.2, bz], 0.8], [[bx, 0.2, -bz], 0.8], [[-bx, 0.2, -bz], 0.8]);
  for (let side = 0; side < 4; side++) {
    const long = side % 2 ? bz : bx, deep = side % 2 ? bx : bz, c = Math.cos((side * Math.PI) / 2), s = Math.sin((side * Math.PI) / 2);
    const v = (q: number, h: number): Lit => { const x = long * q * (1 + 0.35 * h), z = deep * (1 + 0.55 * h); return [[x * c + z * s, rim + h * 1.05, z * c - x * s], 0.5 * (1 - q * q * (0.35 + 0.65 * h)) * (1 - h) ** 1.5]; };
    for (let i = -3; i < 3; i++) for (let j = 0; j < 3; j++) quad(v(i / 3, j / 3), v((i + 1) / 3, j / 3), v((i + 1) / 3, (j + 1) / 3), v(i / 3, (j + 1) / 3));
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 4));
  const warm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending });
  const beam = mesh([lg], warm, { cast: false, receive: false }), group = new THREE.Group();
  const coil = mesh([shaped(made.rope)], plain('rope', ropeSkin));
  group.add(oak, brass, coil, beam);
  let last = -1;
  const set = ({ t = 0, open = 0, glow = 0, taken = false }: { t?: number; open?: number; glow?: number; taken?: boolean }) => {
    beam.visible = glow > 0.01;
    warm.opacity = glow * (0.9 + 0.1 * Math.sin(t * 2.3));
    if (open === last && coil.visible === !taken) return;
    last = open;
    coil.visible = !taken;
    const k = smooth(open);
    for (const l of lids) l(-1.85 * k, 0);
    raise(0, 0.72 * k, taken ? 0 : 1);
  };
  set({});
  return { group, set };
}

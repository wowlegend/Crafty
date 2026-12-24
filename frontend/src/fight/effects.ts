// effects.ts: what a blow leaves in the air: the blade's trail, the cut's flash where it bit, sparks off steel, chaff and dust off a husk,
// the star of a parry. Everything is a few hundred quads in two draws, turned to the eye here, so it costs the same on either renderer.
// It runs on the world's clock while the two who met are held: the light flies on over the stopped blades.
import * as THREE from 'three';
import { raise, sinks, type Whose } from '../game/flashes.ts';
import { mayLightHere } from '../net/gentle.ts';
import { edgeAt, furthest, slantOf } from './contact.ts';
import { readOne } from './track.ts';
import type { Art, Style } from '../game/weapons.ts';
import type { Earth } from './earth.ts';
import type { Fighter } from './fighter.ts';
import type { Stuff } from './scrape.ts';
import { behind, type Landed } from './strike.ts';
import type { Material, Move, Vec3 } from './types.ts';
import { FLIES, SPLITS, type Stage } from './charge.ts';
import { CutMarks } from './cutMarks.ts';
import { CutsInAir, SENDS, type Shears } from './cutInAir.ts';
import { Dust } from './dust.ts';
import { Gather, type Easel, type Held, type RGB } from './gather.ts';
import { BLADE, CLOD, DISC, GLOW, LEAF, LENS, Quads, RING, SHRED, STAR, STRAW, lights, things } from './quads.ts';
import { Scars } from './scars.ts';
import { groundAt } from '../motion/ground.ts';
import { coverMap } from '../render/coverMap.ts';
import { makeWarmUp } from '../render/warmUp.ts';
import { blow } from '../render/wind.ts';

interface Bit { floor: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; cell: number; r: number; g: number; b: number; a: number; drag: number; fall: number; spin: number; turn: number; tilt: number; kind: 'spark' | 'bit' | 'mote'; /** Whom it flies to. */ home?: Fighter }
interface Flash { x: number; y: number; z: number; a: THREE.Vector3; cell: number; age: number; life: number; size: number; wide: number; r: number; g: number; b: number; face: boolean; solid?: boolean; /** It goes with this one's edge. */ on?: Fighter }

const COLOURS: Record<Material, { bits: number[]; dust: number; sparks: number; cells: number[] }> = {
  hide: { bits: [0xc9b27a, 0x8a7a4c, 0x7d3626, 0x5c6b3a], dust: 0xb9a888, sparks: 0.25, cells: [STRAW, STRAW, SHRED, SHRED] },
  flesh: { bits: [0xd8c8a8, 0x9a8468], dust: 0xcbbda4, sparks: 0.2, cells: [SHRED, STRAW] },
  bone: { bits: [0xefe6cf, 0xd6c9a8, 0xbfae8a], dust: 0xe6dcc4, sparks: 0.6, cells: [SHRED, STRAW] },
  bark: { bits: [0x6b4a32, 0x94683f, 0x5a7a2a], dust: 0x9a8a6a, sparks: 0.2, cells: [STRAW, SHRED] },
  chitin: { bits: [0x3d3346, 0x6a5a7a, 0x22202a], dust: 0x8f8a96, sparks: 0.5, cells: [SHRED] },
  stone: { bits: [0xbfb19a, 0x857b6e, 0xecdcbc], dust: 0xcfc4b0, sparks: 1.5, cells: [SHRED] },
  metal: { bits: [0xa9b0b5], dust: 0xc8ccd0, sparks: 2, cells: [SHRED] },
  ember: { bits: [0x3a2a26, 0x5b2a1c], dust: 0x6a5a52, sparks: 1.3, cells: [SHRED] },
  ice: { bits: [0xe6f6ff, 0xbfe6ff], dust: 0xe8f6ff, sparks: 0.5, cells: [SHRED] },
  spirit: { bits: [0xb9a8ff, 0x8d7dd0], dust: 0xc8c0f0, sparks: 0.3, cells: [SHRED] },
};
/** What a claw leaves, and a blade that has no light of its own. */
const CORAL: RGB = [1.5, 0.4, 0.3], PALE: RGB = [0.85, 0.95, 1.1];
const GRASS: Earth = { dust: 0xb8a67e, crumbs: 0x8a744e, under: 0x40342a };
const _c = new THREE.Color();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();

/** What a blade with an art of its own sheds as it goes, and leaves in whom it strikes: `rate` a second at full speed; `fall` below nothing rises. */
interface Sheds { rate: number; cell: number; colours: readonly (readonly [r: number, g: number, b: number])[]; size: number; life: number; fall: number; drag: number; solid?: boolean }
const EMBERS: Sheds = { rate: 210, cell: GLOW, colours: [[3.4, 1.25, 0.22], [3, 0.7, 0.12], [3.6, 2, 0.6]], size: 0.034, life: 0.75, fall: -1.7, drag: 1.6 };
const RIME: Sheds = { rate: 150, cell: STAR, colours: [[1.1, 1.9, 2.6], [1.7, 2.3, 2.7]], size: 0.075, life: 0.6, fall: 1.1, drag: 3 };
const SHED: Partial<Record<Art, Sheds>> = {
  burn: EMBERS, upheaval: EMBERS, freeze: RIME, chill: { ...RIME, rate: 90, colours: [[0.5, 1.7, 2.2], [1.1, 2.2, 2.5]] },
  chain: { rate: 120, cell: STAR, colours: [[2.4, 2.6, 3.6], [3.4, 3.1, 1.5]], size: 0.09, life: 0.16, fall: 0, drag: 6 },
  sunwave: { rate: 170, cell: GLOW, colours: [[3.4, 2.7, 1.5], [3.2, 3, 2.3]], size: 0.04, life: 0.55, fall: -0.7, drag: 2.5 },
  leech: { rate: 110, cell: GLOW, colours: [[1.5, 0.7, 2.6], [0.9, 0.35, 2]], size: 0.05, life: 0.6, fall: -0.6, drag: 2.5 },
  snare: { rate: 60, cell: LEAF, colours: [[0.08, 0.24, 0.03], [0.17, 0.36, 0.05], [0.05, 0.15, 0.03], [0.4, 0.3, 0.05]], size: 0.075, life: 1, fall: 1.6, drag: 3, solid: true },
  gust: { rate: 90, cell: GLOW, colours: [[1, 1.9, 1.7]], size: 0.03, life: 0.4, fall: -0.2, drag: 1 },
  execute: { rate: 80, cell: GLOW, colours: [[3, 0.35, 0.25], [2.2, 0.2, 0.14]], size: 0.03, life: 0.4, fall: 1, drag: 3 },
};

/** How much light the lamp throws, as the view has it (net/gentle.ts), m. */
const LAMP_M = 1;

/** An axe's tear in the ground goes on by steps this long, m, and no further than where one of them rises or falls by more than that. */
const TEARS_M = 0.45, STEEP_M = 0.5;

/** How much light there is for what gives none of its own: dust at night is dark. */
export interface Lit { level: number }

export class Effects {
  readonly group = new THREE.Group();
  private light = new Quads(700, lights(), true);
  private thing = new Quads(640, things(), false);
  private readonly clouds = new Dust();
  private readonly warm = makeWarmUp();
  private bits: Bit[] = [];
  private flashes: Flash[] = [];
  private readonly scars = new Scars();
  private readonly cuts: CutsInAir;
  /** Great blows that are being held for, by whom; and what the ground is made of, and how high, for what they lift off it. */
  private readonly holding = new Map<Fighter, { g: Gather; told: boolean; ms: number; glow: RGB; core: RGB }>();
  lies: { earth(x: number, z: number, y: number): Earth; floor(x: number, z: number, y: number): number } = { earth: () => GRASS, floor: (_x, _z, y) => y };
  /** How much of a flash the player wants, 0 (calm) to 1. */
  bright = 1;
  private trails = new Map<Fighter, Trail>();
  /** Whose blade is not drawn as a hero's just now. */
  without: Fighter | null = null;
  /** The ground under whoever is struck or strikes: what is thrown there comes down on it. */
  private ground = 0;
  /** The flash's light: a wish, which the game's pool of lights grants (render/lightPool.jsx), since a light of its own would come and go. */
  readonly lamp = { anchor: new THREE.Object3D(), world: new THREE.Vector3(), color: new THREE.Color('#fff1dc'), intensity: 0, distance: 5, decay: 1.8, score: 0, lightsHands: true };
  lit: Lit = { level: 1 };
  private random: () => number;
  private readonly cutMarks = new CutMarks();
  private readonly eye = new THREE.Vector3(); private readonly ahead = new THREE.Vector3(0, 0, 1);

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.cuts = new CutsInAir(random);
    this.group.name = 'fight-effects';
    this.group.add(...this.scars.meshes, ...this.cuts.meshes, this.clouds.mesh, this.thing.mesh, this.light.mesh);
  }

  /** How far off its own place `of` is drawn, world: one's own arms are held up into one's own sight. */
  readonly shown: { of: Fighter | null; x: number; y: number; z: number; space: THREE.Matrix4 | null } = { of: null, x: 0, y: 0, z: 0, space: null };

  /** What `f` has in hand from now on: the light it leaves, and what its art sheds. */
  wields(f: Fighter, colour: string | null, art: Art | null) {
    let t = this.trails.get(f);
    if (!t) { t = new Trail(); this.trails.set(f, t); this.group.add(t.mesh); }
    t.colour.set(colour ?? '#dfe9ff');
    t.sheds = art && SHED[art] || null;
    t.art = art;
  }
  /** `f` has gone. */
  drops(f: Fighter) {
    const t = this.trails.get(f);
    if (!t) return;
    this.holding.delete(f);
    this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); this.trails.delete(f);
  }
  private mote(s: Sheds, x: number, y: number, z: number, vx: number, vy: number, vz: number, k = 1, home?: Fighter) {
    const R = this.random, [r, g, b] = s.colours[Math.floor(R() * s.colours.length)];
    this.bits.push({ floor: this.ground, x, y, z, vx, vy, vz, age: 0, life: s.life * (0.5 + R() * 0.8) * k, size: s.size * (0.6 + R() * 0.8), cell: s.cell, r, g, b, a: 1, drag: s.drag, fall: s.fall, spin: s.solid ? (R() - 0.5) * 12 : 0, turn: R() * 6.3, tilt: R() * 6.3, kind: s.solid ? 'bit' : 'mote', home });
  }
  /** The blade sheds along the way its edge has just gone. */
  private shed(f: Fighter, t: Trail, dt: number, space: THREE.Matrix4 | null) {
    const { sheds: s } = t, m = f.move, R = this.random;
    if (!s || !m || f.held > 0 || f.back || !m.live.some(([a, b]) => f.ms >= a - 20 && f.ms < b + 40)) return;
    this.ground = f.y;
    for (let n = s.rate * dt + R(); n >= 1; n--) {
      const back = R() * Math.min(40, dt * 1000), v = 0.35 + 0.65 * Math.sqrt(R()), at = space ? HERE : f;
      edgeAt(m.path, m.edge, f.ms - back - 16, at, _w); edgeAt(m.path, m.edge, f.ms - back, at, _e);
      _a.set(_e[0] + (_e[3] - _e[0]) * v, _e[1] + (_e[4] - _e[1]) * v, _e[2] + (_e[5] - _e[2]) * v);
      _b.set(_w[0] + (_w[3] - _w[0]) * v, _w[1] + (_w[4] - _w[1]) * v, _w[2] + (_w[5] - _w[2]) * v);
      if (space) { _a.applyMatrix4(space); _b.applyMatrix4(space); }
      _b.subVectors(_a, _b).multiplyScalar(0.18 / 0.016); // it is thrown the way the blade goes, and stays behind it
      if (_b.lengthSq() > 30) _b.setLength(5.5);
      this.mote(s, _a.x, _a.y, _a.z, _b.x + (R() - 0.5) * 0.9, _b.y + (R() - 0.5) * 0.9, _b.z + (R() - 0.5) * 0.9);
    }
  }
  /** A blade that goes through tall grass cuts it: the clippings fly the way it goes, and what it went through stands short from then on. */
  private mows(f: Fighter, dt: number, space: THREE.Matrix4 | null) {
    const m = f.move, R = this.random;
    if (!m || m.blow.kind === 'blunt' || f.held > 0 || f.back || !m.live.some(([a, b]) => f.ms >= a - 30 && f.ms < b + 60) || coverMap.tall(f.x + Math.sin(f.yaw), f.z + Math.cos(f.yaw)) < 0.2 || Math.abs(coverMap.ground(f.x, f.z) - f.y) > 2.5) return;
    const at = space ? HERE : f;
    edgeAt(m.path, m.edge, f.ms - 16, at, _w); edgeAt(m.path, m.edge, f.ms, at, _e);
    for (let i = 0; i < 3; i++) {
      const v = 0.5 + i * 0.25;
      _a.set(_e[0] + (_e[3] - _e[0]) * v, _e[1] + (_e[4] - _e[1]) * v, _e[2] + (_e[5] - _e[2]) * v);
      _b.set(_w[0] + (_w[3] - _w[0]) * v, _w[1] + (_w[4] - _w[1]) * v, _w[2] + (_w[5] - _w[2]) * v);
      if (space) { _a.applyMatrix4(space); _b.applyMatrix4(space); }
      const floor = coverMap.ground(_a.x, _a.z), up = _a.y - floor, tall = coverMap.tall(_a.x, _a.z) * 1.25;
      if (up > tall || up < -0.6 || tall < 0.25) continue; // over it, or in the cave below
      _b.subVectors(_a, _b).multiplyScalar(0.3 / 0.016);
      if (_b.lengthSq() > 42) _b.setLength(6.5);
      coverMap.mow(_a.x, _a.z, 0.75, Math.max(0.14, up * 0.6));
      coverMap.tipAt(_a.x, _a.z, _c);
      this.ground = floor;
      for (let n = dt * 240 * Math.min(1, tall * 1.4) + R(); n >= 1; n--) this.clipping(_a.x + (R() - 0.5) * 0.3, floor + Math.max(0.1, up) + R() * 0.2, _a.z + (R() - 0.5) * 0.3, _b.x + (R() - 0.5) * 2, 1.1 + R() * 2.2 + Math.max(0, _b.y) * 0.4, _b.z + (R() - 0.5) * 2);
    }
  }
  /** A cut blade of grass, in the colour that `_c` holds. */
  private clipping(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const R = this.random, k = 0.34 + R() * 0.42;
    this.bits.push({ floor: this.ground, x, y, z, vx, vy, vz, age: 0, life: 0.8 + R() * 0.7, size: 0.032 + R() * 0.05, cell: BLADE, r: _c.r * k, g: _c.g * k, b: _c.b * k, a: 1, drag: 2.6, fall: 7, spin: (R() - 0.5) * 16, turn: R() * 6.3, tilt: R() * 6, kind: 'bit' });
  }
  /** What the art leaves in whom it struck. */
  private marked(l: Landed, t: Trail) {
    const R = this.random, { at, dir, force } = l.blow, s = t.sheds;
    if (!s) return;
    const n = Math.round((6 + force * 5) * (s.solid ? 0.8 : 1));
    if (t.art === 'chain') for (let i = 0; i < 2 + force; i++) {
      const a = R() * 6.283, u = R() * 2 - 1, c = Math.sqrt(1 - u * u), way = new THREE.Vector3(Math.cos(a) * c, u, Math.sin(a) * c), far = 0.16 + R() * 0.3;
      this.flashes.push({ x: at.x + way.x * far, y: at.y + way.y * far, z: at.z + way.z * far, a: way.applyAxisAngle(_u.set(0, 1, 0), (R() - 0.5) * 1.6), cell: LENS, age: -R() * 0.09, life: 0.09, size: 0.22 + R() * 0.24, wide: 0.07, r: 2.6, g: 2.9, b: 4, face: false });
    }
    if (t.art === 'freeze' || t.art === 'chill') for (let i = 0; i < 3 + force; i++) this.puff(at.x, at.y, at.z, (R() - 0.5) * 2, -0.2 - R() * 0.4, (R() - 0.5) * 2, 0.28 + R() * 0.2, 0xdff4ff, 0.5, 0.9);
    for (let i = 0; i < n; i++) {
      const v = 1.2 + R() * (1.4 + force * 0.5);
      this.mote(s, at.x, at.y, at.z, dir.x * v + (R() - 0.5) * 3, dir.y * v * 0.6 + 0.4 + R() * 1.6, dir.z * v + (R() - 0.5) * 3, 1.25, t.art === 'leech' ? l.by : undefined);
    }
  }

  private spark(at: Vec3, dir: Vec3, speed: number, spread: number, n: number, warm: boolean) {
    const R = this.random;
    for (let i = 0; i < n; i++) {
      const v = speed * (0.35 + R() * 0.95), hot = 0.5 + R();
      this.bits.push({ floor: this.ground, x: at.x, y: at.y, z: at.z, vx: dir.x * v + (R() - 0.5) * spread, vy: dir.y * v + (R() - 0.2) * spread, vz: dir.z * v + (R() - 0.5) * spread, age: 0, life: 0.16 + R() * 0.34, size: 0.006 + R() * 0.008, cell: GLOW,
        r: 2.6 * hot, g: (warm ? 1.7 : 2.4) * hot, b: (warm ? 0.8 : 2.9) * hot, a: 1, drag: 2.2, fall: 13, spin: 0, turn: 0, tilt: 0, kind: 'spark' });
    }
  }
  /** A billow of dust, `size` metres across its middle in the end; one that `lies` rolls over the ground. */
  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, colour: number, thick: number, life = 0.7, lies = false, drag = 4.5) {
    const R = this.random;
    this.clouds.throw({ x, y, z, vx, vy, vz, drag, from: size * 0.36, to: size, colour, thick, life: life * (0.75 + R() * 0.5), lies }, R());
  }
  /** Dust off the ground at (x, y, z), thrown outward. */
  dust(x: number, y: number, z: number, size: number, n = 8, colour = 0xb8a67e) {
    const R = this.random;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + R() * 0.7, v = size * (3 + R() * 3); this.puff(x + Math.cos(a) * size * 0.4, y, z + Math.sin(a) * size * 0.4, Math.cos(a) * v, R() * 0.3, Math.sin(a) * v, size * (0.7 + R() * 0.7), colour, 0.8, 0.8, true, 5.5); }
  }

  /** Something heavy met the ground at `at`, or the wall whose way out is `wall`: dust rolls out, and crumbs of it jump. */
  thud(at: Vec3, weight: number, wall?: Vec3, earth: Earth = GRASS) {
    this.ground = wall ? at.y - 3 : at.y;
    const R = this.random, w = Math.min(3, weight), n = Math.round(5 + 5 * w);
    if (wall) for (let i = 0; i < n; i++) { const a = R() * 6.283, v = 0.6 + R() * 1.5 * w, s = Math.cos(a) * v; this.puff(at.x, at.y, at.z, wall.x * (0.8 + R()) - wall.z * s, Math.sin(a) * v, wall.z * (0.8 + R()) + wall.x * s, 0.3 + 0.26 * w * R(), 0xb5a99a, 0.75, 0.8); }
    else this.dust(at.x, at.y, at.z, 0.34 + 0.24 * w, n, earth.dust);
    _c.setHex(wall ? 0x9a9088 : earth.crumbs);
    for (let i = 0; i < 4 + 6 * w; i++) {
      const a = R() * 6.283, v = (0.8 + R() * 1.6) * (0.7 + 0.35 * w), k = 0.7 + R() * 0.5;
      this.bits.push({ floor: this.ground, x: at.x, y: at.y + 0.08, z: at.z, vx: Math.cos(a) * v + (wall?.x ?? 0) * 2.4, vy: 1.4 + R() * (1.6 + w), vz: Math.sin(a) * v + (wall?.z ?? 0) * 2.4, age: 0, life: 0.6 + R() * 0.5, size: 0.035 + R() * 0.045, cell: CLOD + (i & 1), r: _c.r * k, g: _c.g * k, b: _c.b * k, a: 1, drag: 0.6, fall: 12, spin: (R() - 0.5) * 18, turn: R() * 6, tilt: R() * 6, kind: 'bit' });
    }
  }

  /** The ground gives under a great blow at `at`: it cracks, and its dust runs out over it for `far` metres. `ground`: how high it lies, null where there
   *  is none near `at`: on a ship's deck, a roof or a giant's shell, which give dust and do not break into earth. */
  shock(at: Vec3, far: number, ground: (x: number, z: number) => number | null, hot = false, earth: Earth = GRASS) {
    const R = this.random, here = ground(at.x, at.z), y = here ?? at.y, floor = (x: number, z: number) => ground(x, z) ?? at.y;
    if (Math.abs(coverMap.ground(at.x, at.z) - y) < 1.2) { // on the meadow itself: not on a roof over it, nor in a cave under it
      blow(at.x, at.z, far);
      coverMap.tipAt(at.x, at.z, _c);
      const lay = coverMap.mow(at.x, at.z, Math.min(4, Math.max(1.5, far * 0.6)), 0.12);
      coverMap.mow(at.x, at.z, Math.min(2.7, Math.max(1.1, far * 0.36 + 0.4)), 0); // none stands in the bare earth
      if (lay) for (let i = 0; i < 26; i++) { const a = R() * 6.283, v = 2 + R() * 4; this.clipping(at.x + Math.cos(a) * R(), y + 0.2, at.z + Math.sin(a) * R(), Math.cos(a) * v, 2 + R() * 3, Math.sin(a) * v); }
    }
    if (here !== null) this.scars.add(at.x, at.z, Math.min(4, 0.7 + far * 0.5), floor, earth, hot, R() * 6.283);
    // It races out as a ring, close to the ground, and hangs where the shock ran out of breath: whoever struck stands clear in the middle.
    const m = Math.round(8 + far * 3), drag = 6.5;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * 6.283 + R() * 0.3, ends = far * (0.62 + R() * 0.3), x = Math.cos(a), z = Math.sin(a), end = floor(at.x + x * ends, at.z + z * ends);
      this.puff(at.x + x * 0.5, y, at.z + z * 0.5, x * (ends - 0.5) * drag, (end - y) * drag, z * (ends - 0.5) * drag, 0.5 + far * 0.08 + R() * 0.45, earth.dust, 0.78, 1, true, drag);
    }
  }

  /** One who caught a blow is driven back over the ground on both heels, and the dust of it hangs where they stood. */
  private ploughs(to: Fighter, by: Fighter, w: number, earth: Earth) {
    const R = this.random, d = Math.hypot(to.x - by.x, to.z - by.z) || 1, x = (to.x - by.x) / d, z = (to.z - by.z) / d;
    for (let i = 0; i < 4 + 7 * w; i++) {
      const heel = i % 2 ? 0.2 : -0.2, on = R() * 0.5 * w, v = (0.5 + R() * 1.1) * w;
      this.puff(to.x + x * on - z * heel, to.y + 0.07, to.z + z * on + x * heel, x * v + (R() - 0.5) * 0.9, 0.25 + R() * 0.45, z * v + (R() - 0.5) * 0.9, 0.3 + R() * 0.2 * w, earth.dust, 0.75, 0.8, true);
    }
  }

  /** The lamp comes up at `at` for `whose` doing, where there is room for it. */
  private lights(k: number, at: Vec3, whose: Whose | null, colour?: string, up = 0) {
    if (!whose || !raise(this.lamp, k, () => mayLightHere(whose, at, LAMP_M))) return false;
    if (colour) this.lamp.color.set(colour);
    this.lamp.anchor.position.set(at.x, at.y + up, at.z);
    return true;
  }
  /** A blow landed: what it shows. `whose` it is, or null where there is no room for its light: then its sparks fly and nothing flashes. */
  landed(l: Landed, earth: Earth = GRASS, whose: Whose | null = 'blow') {
    const n = this.flashes.length;
    this.met(l, earth, whose);
    if (!whose) this.flashes.length = n;
  }
  private met(l: Landed, earth: Earth, whose: Whose | null) {
    this.ground = l.to.y;
    const R = this.random, { dir, force } = l.blow, own = l.to === this.shown.of, at = own ? this.sights(l.by) : l.blow.at, k = COLOURS[l.to.material];
    const f = 0.7 + force * 0.24, claw = l.blow.kind === 'claw';
    if (l.answer === 'dodged') {
      this.slips(l.to, own ? at : { x: l.to.x, y: l.to.y + 1.05, z: l.to.z }, earth, whose);
      return;
    }
    if (l.answer === 'parried' || l.answer === 'guarded' || l.answer === 'immune') {
      const w = behind(l.by), big = l.answer === 'parried' ? 1 : l.answer === 'guarded' ? 0.3 + 0.24 * w : 0.42 + 0.1 * force;
      this.flashes.push({ ...at, a: _v.set(1, 0, 0).clone(), cell: STAR, age: 0, life: 0.2 * (0.6 + big * 0.5), size: 0.72 * big, wide: 1, r: 3, g: 3.5, b: 4.2, face: true });
      this.flashes.push({ ...at, a: _v.set(1, 0, 0).clone(), cell: GLOW, age: 0, life: 0.1, size: 0.4 * big, wide: 1, r: 1.3, g: 1.6, b: 2.1, face: true });
      this.spark(at, { x: -dir.x * 0.4, y: 0.5, z: -dir.z * 0.4 }, 6 * big + 1, 7, Math.round(34 * big), false);
      // The hero's own parry is a great moment, and lights as one or else as a blow does.
      if (!(big === 1 && whose === 'blow' && this.lights(5, at, 'great', '#cfe8ff', 0.2))) this.lights(5 * big, at, whose, '#cfe8ff', 0.2);
      if (big === 1) this.rings(at, l.to, earth, whose);
      if (l.answer === 'guarded') this.ploughs(l.to, l.by, w, earth);
      return;
    }
    if (l.answer === 'guardBroke' || l.to.side === 0 && force > 3) this.ploughs(l.to, l.by, behind(l.by) + 0.4, earth);
    // The cut itself: a line of light through the body the way the edge went, gone before the eye can hold it.
    if (l.blow.kind !== 'blunt') {
      this.flashes.push({ ...at, a: new THREE.Vector3(dir.x, dir.y, dir.z), cell: LENS, age: 0, life: 0.1 + force * 0.012, size: 0.3 * f, wide: 0.24, r: 3.6, g: claw ? 1.5 : 3.1, b: claw ? 1.1 : 2.5, face: false });
      this.flashes.push({ ...at, a: new THREE.Vector3(dir.x, dir.y, dir.z), cell: LENS, age: 0, life: 0.15 + force * 0.015, size: 0.42 * f, wide: 0.11, r: 1.4, g: claw ? 0.35 : 0.85, b: claw ? 0.25 : 0.4, face: false });
    }
    this.flashes.push({ ...at, a: _v.set(1, 0, 0).clone(), cell: GLOW, age: 0, life: 0.07, size: 0.24 * f, wide: 1, r: 1.8, g: 1.4, b: 0.9, face: true });
    this.spark(at, dir, 5 + force, 3.4, Math.round((5 + force * 4) * k.sparks), true);
    const n = Math.round(7 + force * 5);
    for (let i = 0; i < n; i++) {
      const j = Math.floor(R() * k.bits.length), v = (2 + force * 0.7) * (0.3 + R());
      _c.setHex(k.bits[j]);
      this.bits.push({ floor: this.ground, x: at.x + (R() - 0.5) * 0.16, y: at.y + (R() - 0.5) * 0.2, z: at.z + (R() - 0.5) * 0.16, vx: dir.x * v + (R() - 0.5) * 2.4, vy: dir.y * v * 0.5 + 0.8 + R() * 2.2, vz: dir.z * v + (R() - 0.5) * 2.4, age: 0, life: 0.55 + R() * 0.6, size: 0.022 + R() * 0.03, cell: k.cells[j % k.cells.length],
        r: _c.r, g: _c.g, b: _c.b, a: 1, drag: 2.6, fall: 6.5, spin: (R() - 0.5) * 26, turn: R() * 6.3, tilt: R() * 6.3, kind: 'bit' });
    }
    for (let i = 0; i < 2 + force; i++) this.puff(at.x, at.y, at.z, dir.x * (1.2 + R() * 1.8) + (R() - 0.5), 0.3 + R() * 0.5, dir.z * (1.2 + R() * 1.8) + (R() - 0.5), 0.24 + R() * 0.2 * f, k.dust, 0.6, 0.6);
    const blade = this.trails.get(l.by);
    if (blade) this.marked(l, blade);
    if (l.blow.kind !== 'blunt') this.cutMarks.add(l.to, own ? { ...l.blow, at } : l.blow, 0.2 + force * 0.075, claw ? CORAL : blade ? [blade.colour.r, blade.colour.g, blade.colour.b] : PALE);
    if (l.to.side === 0 && force > 3) this.staggers(at, l.to, force, earth);
    if (this.lights(1.2 + force * 0.7, at, whose, '#ffdcb0', 0.1) && blade?.sheds && !blade.sheds.solid) this.lamp.color.lerp(blade.colour, 0.7);
  }

  /** Where the one who looks out of the hero's own eyes sees a blow of `by`'s land on them: it meets them under their chin, where nobody looks. */
  private sights(by: Fighter): Vec3 {
    const { eye, ahead } = this, way = new THREE.Vector3(by.x - eye.x, by.y + 1.25 - eye.y, by.z - eye.z), far = way.length();
    way.divideScalar(far || 1);
    const off = way.dot(ahead);
    if (off < 0.9) way.addScaledVector(ahead, Math.min(3, 1.1 - off + 0.6)).normalize(); // one from the side is seen at the edge of the view
    return { x: eye.x + way.x * Math.min(1.5, far * 0.8), y: eye.y + way.y * Math.min(1.5, far * 0.8), z: eye.z + way.z * Math.min(1.5, far * 0.8) };
  }
  /** A blow turned aside: steel rings on steel, and the air goes out from it over the ground to either side. */
  private rings(at: Vec3, by: Fighter, earth: Earth, whose: Whose | null) {
    const R = this.random, calm = 0.4 + 0.6 * this.bright;
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: 0, life: 0.24, size: 0.95, wide: 1, r: 0.55, g: 0.75, b: 1, face: true });
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: -0.04, life: 0.42, size: 2.3 * calm, wide: 1, r: 0.3, g: 0.45, b: 0.7, face: true });
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: STAR, age: 0, life: 0.3, size: 1.25 * calm, wide: 1, r: 1.5, g: 1.9, b: 2.6, face: true });
    this.rays(at, 9, 1.05 * calm, 0.2, [1.4, 1.9, 2.6]);
    // The big drops fly further than the rest, and fall.
    this.spark(at, { x: 0, y: 0.9, z: 0 }, 5.5, 9, 16, false);
    const y = this.lies.floor(by.x, by.z, by.y);
    if (Math.abs(coverMap.ground(at.x, at.z) - y) < 1.2) blow(at.x, at.z, 2.2);
    this.dust(at.x, y, at.z, 0.38, 14, earth.dust);
    this.lights(5 + 4 * R() * calm, at, whose, undefined, 0.2);
  }
  /** A great blow on the hero or a friend: it goes right through them, and the ground they stand on takes the rest. */
  private staggers(at: Vec3, to: Fighter, force: number, earth: Earth) {
    const y = this.lies.floor(to.x, to.z, to.y), calm = 0.4 + 0.6 * this.bright, big = force > 4 ? 1.3 : 1;
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: 0, life: 0.3, size: 1.5 * big * calm, wide: 1, r: 1.3, g: 0.36, b: 0.24, face: true });
    this.rays(at, 8, 0.8 * big * calm, 0.18, [2.6, 0.9, 0.6]);
    if (Math.abs(coverMap.ground(to.x, to.z) - y) < 1.2) blow(to.x, to.z, 1.8 * big);
    this.dust(to.x, y, to.z, 0.4 * big, 14, earth.dust);
  }
  /** A blow slipped at the last moment: the air shuts where the hero was. */
  private slips(to: Fighter, at: Vec3, earth: Earth, whose: Whose | null) {
    const y = this.lies.floor(to.x, to.z, to.y), calm = 0.4 + 0.6 * this.bright;
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: 0, life: 0.36, size: 1.2, wide: 1, r: 0.5, g: 1, b: 1.25, face: true });
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: -0.06, life: 0.55, size: 2.8 * calm, wide: 1, r: 0.25, g: 0.55, b: 0.75, face: true });
    this.rays(at, 12, 0.9, 0.34, [0.5, 1.15, 1.5]);
    if (Math.abs(coverMap.ground(at.x, at.z) - y) < 1.2) blow(at.x, at.z, 2.6);
    this.dust(to.x, y, to.z, 0.42, 16, earth.dust);
    this.lights(4 * calm, at, whose, '#9fe0ff');
  }
  /** The last of a fight falls to a blow at `at`: its cut stands through them, and the air goes out over the whole field. */
  finale(at: Vec3, dir: Vec3, glow: RGB = PALE) {
    const calm = 0.4 + 0.6 * this.bright, y = this.lies.floor(at.x, at.z, at.y - 1);
    this.flashes.push({ ...at, a: new THREE.Vector3(dir.x, dir.y, dir.z), cell: LENS, age: 0, life: 0.5, size: 1.7, wide: 0.05, r: 1.2 + glow[0] * 2, g: 1.2 + glow[1] * 2, b: 1.2 + glow[2] * 2, face: false });
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: STAR, age: 0, life: 0.34, size: 1.5 * calm, wide: 1, r: 1 + glow[0], g: 1 + glow[1], b: 1 + glow[2], face: true });
    this.flashes.push({ ...at, a: new THREE.Vector3(1, 0, 0), cell: RING, age: 0, life: 0.6, size: 3.4 * calm, wide: 1, r: glow[0] * 0.9, g: glow[1] * 0.9, b: glow[2] * 0.9, face: true });
    this.rays(at, 14, 1.3 * calm, 0.3, glow);
    if (Math.abs(coverMap.ground(at.x, at.z) - y) < 1.5) blow(at.x, at.z, 4.5);
  }
  /** Thin lines out of `at`, every way. */
  private rays(at: Vec3, n: number, long: number, life: number, [r, g, b]: RGB) {
    const R = this.random;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + R() * 0.5, up = R() * 1.6 - 0.6, way = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), size = long * (0.45 + R() * 0.55), off = 0.35 + size * 0.7;
      this.flashes.push({ x: at.x + way.x * off, y: at.y + way.y * off, z: at.z + way.z * off, a: way, cell: LENS, age: -R() * 0.03, life: life * (0.7 + R() * 0.6), size, wide: 0.035, r, g, b, face: false });
    }
  }

  /** The blade met the world: what it is made of flies. */
  scraped({ at, out, of }: Stuff, soles: number, force: number, earth: Earth, colour?: string) {
    const R = this.random, stone = of === 'stone';
    this.ground = soles;
    if (stone) {
      this.flashes.push({ ...at, a: _v.set(1, 0, 0).clone(), cell: STAR, age: 0, life: 0.12, size: 0.3 + force * 0.08, wide: 1, r: 3.4, g: 2.9, b: 2.1, face: true });
      this.spark(at, { x: out.x * 0.5, y: 0.35, z: out.z * 0.5 }, 5 + force, 5.5, 10 + force * 7, true);
      this.lights(1.6 + force * 0.5, { x: at.x + out.x * 0.2, y: at.y, z: at.z + out.z * 0.2 }, 'blow', '#ffdcb0', 0.1);
    }
    const tint = colour ? _c.set(colour) : _c.setHex(stone ? 0x9a9790 : of === 'wood' ? 0xb98d5a : earth.crumbs), { r, g, b } = tint, n = (stone ? 4 : 7) + force * 2;
    for (let i = 0; i < n; i++) {
      const v = 1.2 + R() * (1.6 + force * 0.5), k = 0.7 + R() * 0.5, a = (R() - 0.5) * 2.4;
      this.bits.push({ floor: this.ground, x: at.x, y: at.y + (R() - 0.5) * 0.12, z: at.z, vx: out.x * v - out.z * a, vy: 0.6 + R() * 2, vz: out.z * v + out.x * a, age: 0, life: 0.6 + R() * 0.5, size: (stone ? 0.018 : 0.024) + R() * 0.03, cell: CLOD + (i & 1),
        r: r * k, g: g * k, b: b * k, a: 1, drag: 1, fall: 11, spin: (R() - 0.5) * 24, turn: R() * 6, tilt: R() * 6, kind: 'bit' });
    }
    for (let i = 0; i < 2 + force; i++) this.puff(at.x, at.y, at.z, out.x * (0.5 + R()) + (R() - 0.5) * 0.7, 0.2 + R() * 0.5, out.z * (0.5 + R()) + (R() - 0.5) * 0.7, 0.22 + R() * 0.16, of === 'wood' ? 0xcbb18a : stone ? 0xb5b0a8 : earth.dust, 0.4, 0.6);
  }

  /** `f` holds for a great blow, this frame. */
  gathers(f: Fighter, held: Held) {
    let h = this.holding.get(f);
    if (!h) this.holding.set(f, h = { g: new Gather(this.random), told: false, ms: 0, glow: held.glow, core: held.core });
    if (!h.g.held || held.ms < h.ms && !held.goes) h.g.begin();
    h.g.held = held; h.told = true; h.ms = held.ms; h.glow = held.glow; h.core = held.core;
  }
  /** Which stage each has just reached, for whoever sounds it. */
  reached: ((f: Fighter, stage: Stage) => void) | null = null;
  private stepHolding(dt: number, on: Easel) {
    for (const [f, h] of this.holding) {
      const { g } = h;
      if (!h.told && g.held) { g.held = null; this.falls(g, f); }
      h.told = false;
      if (g.idle) continue;
      const y = f.y, stage = g.step(dt, on, this.lies.earth(f.x, f.z, f.y), (x, z) => this.lies.floor(x, z, y));
      if (!stage || !g.held) continue;
      const { to } = g.held;
      this.reached?.(f, stage);
      this.dust(f.x, this.lies.floor(f.x, f.z, y), f.z, 0.2 + 0.1 * stage, 5 + 3 * stage, this.lies.earth(f.x, f.z, f.y).dust);
      if (this.lights(1.4 * stage * (0.3 + 0.7 * this.bright), to, f.id === 'me' ? 'blow' : 'theirs')) this.lamp.color.setRGB(...h.glow);
    }
  }
  /** What hung in the air is let go: thrown out by the blow, or, where none came of it, dropped. */
  private falls(g: Gather, f: Fighter) {
    const R = this.random, k = f.move?.held ?? 0;
    for (const s of g.stones.splice(0)) {
      const x = s.x - f.x, z = s.z - f.z, d = Math.hypot(x, z) || 1, v = k ? (2.4 + R() * 2.2) * (0.6 + k * 0.4) : 0.3;
      this.bits.push({ floor: s.floor, x: s.x, y: s.y, z: s.z, vx: (x / d) * v, vy: k ? 1 + R() * (0.8 + k * 0.6) : 0, vz: (z / d) * v, age: 0, life: 0.7 + R() * 0.6, size: s.size, cell: s.cell, r: s.r * s.tone, g: s.g * s.tone, b: s.b * s.tone, a: 1, drag: 0.7, fall: 11, spin: s.spin * 3, turn: s.turn, tilt: 0, kind: 'bit' });
    }
  }
  /** What a cut that flies on does to the ground it goes over: it shears a lane through the grass, and throws up what lies there to either side. */
  private readonly shears: Shears = (from, to, soles, way, wide) => {
    const R = this.random, far = Math.hypot(to.x - from.x, to.z - from.z), n = Math.max(1, Math.round(far / 0.5));
    for (let i = 1; i <= n; i++) {
      const x = from.x + ((to.x - from.x) * i) / n + way.x * 0.9, z = from.z + ((to.z - from.z) * i) / n + way.z * 0.9, y = groundAt(x, z, soles + 0.8), earth = this.lies.earth(x, z, soles);
      if (y === null || Math.abs(y - soles) > 1.2) continue; // past the rail or over a drop there is nothing under it to throw up
      if (Math.abs(coverMap.ground(x, z) - y) < 1.2) {
        coverMap.tipAt(x, z, _c);
        if (coverMap.mow(x, z, 0.8, 0.12)) for (let k = 0; k < 7; k++) { const v = (R() - 0.5) * 2; this.ground = y; this.clipping(x + way.z * v * 0.6, y + 0.2 + R() * 0.3, z - way.x * v * 0.6, way.x * (3 + R() * 4) + way.z * v * 2.4, 1.6 + R() * 2.6, way.z * (3 + R() * 4) - way.x * v * 2.4); }
      }
      for (const side of [-1, 1]) {
        const w = side * Math.min(1, wide * 0.4), px = x + way.z * w, pz = z - way.x * w;
        this.puff(px, y + 0.05, pz, way.z * side * (2 + R() * 1.5) + way.x * 2.5, 0.5 + R() * 0.7, -way.x * side * (2 + R() * 1.5) + way.z * 2.5, 0.42 + R() * 0.34, earth.dust, 0.62, 0.7, true);
      }
    }
  };
  /** The blade of a blow that was held for is as far out as it goes, and something goes on without it: a cut, two that cross from a pair of knives, or a spear's
   *  thrust through ring after ring of the air it breaks. */
  private sends(f: Fighter, m: Move, held: 2 | 3, glow: RGB, core: RGB) {
    const style = m.id.slice(0, m.id.indexOf('.')) as Style, big = SENDS[style], { yaw } = f, x = Math.sin(yaw), z = Math.cos(yaw);
    if (style === 'knives') { this.cuts.send(held, f, 0.75, big!, glow, core); this.cuts.send(held, f, -0.75, big!, glow, core); } else if (big) this.cuts.send(held, f, slantOf(m), big, glow, core);
    if (style !== 'spear') return;
    // A spear's goes on as one straight lance of light, and the air opens in rings about it.
    const far = 1.6 + held * 1.5, y = f.y + 1.1, way = new THREE.Vector3(x, 0, z);
    for (let i = 0; i < 2; i++) this.flashes.push({ x: f.x + x * (1.5 + far * 0.5), y, z: f.z + z * (1.5 + far * 0.5), a: way, cell: LENS, age: 0, life: 0.2 + held * 0.06, size: far * (i ? 0.5 : 0.56), wide: i ? 0.022 : 0.07, r: (i ? core : glow)[0] * 1.9, g: (i ? core : glow)[1] * 1.9, b: (i ? core : glow)[2] * 1.9, face: false });
    for (let i = 0; i < held + 1; i++) this.flashes.push({ x: f.x + x * (1.7 + i * 1.5), y, z: f.z + z * (1.7 + i * 1.5), a: way, cell: RING, age: -i * 0.045, life: 0.34, size: 0.62 + i * 0.26, wide: 1, r: glow[0] * 2, g: glow[1] * 2, b: glow[2] * 2, face: true });
    this.shears({ x: f.x + x, z: f.z + z }, { x: f.x + x * (2.5 + held * 1.4), z: f.z + z * (2.5 + held * 1.4) }, f.y, { x, z }, 1);
  }
  /** The ground tears open under an axe that was held for, as it flies: slabs and dust jump along it as it goes. `lay`: how high the land lies at each step of it. */
  private readonly splits: { x: number; z: number; way: { x: number; z: number }; lay: readonly number[]; gone: number; held: 2 | 3 }[] = [];
  private tears(f: Fighter, held: 2 | 3, glow: RGB) {
    const way = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }, far = SPLITS[held], x = f.x + way.x * 1.1, z = f.z + way.z * 1.1, steps = Math.round(far / TEARS_M), lay: number[] = [];
    // It follows the land from the hero's soles on, and ends where that does: at a drop, a wall, or before it began, on a deck or in the air.
    for (let i = 0, y = f.y; i <= steps; i++) {
      const g = groundAt(x + way.x * i * TEARS_M, z + way.z * i * TEARS_M, y + 0.8);
      if (g === null || Math.abs(g - y) > (i ? STEEP_M : 1.2)) break;
      lay.push(y = g);
    }
    if (lay.length > 2) this.splits.push({ x, z, way, lay, gone: 0, held });
    const whole = lay.length > steps, from = whole ? lay[0] : f.y, to = whole ? lay[steps] : f.y;
    this.flashes.push({ x: x + way.x * far * 0.5, y: (from + to) / 2 + 0.25, z: z + way.z * far * 0.5, a: new THREE.Vector3(way.x * far, to - from, way.z * far).normalize(), cell: LENS, age: 0, life: 0.42, size: far * 0.6, wide: 0.035, r: glow[0] * 1.8, g: glow[1] * 1.8, b: glow[2] * 1.8, face: false });
  }
  private stepSplits(dt: number) {
    const R = this.random;
    for (let i = this.splits.length - 1; i >= 0; i--) {
      const s = this.splits[i], { way, lay } = s, was = s.gone, last = lay.length - 1, far = last * TEARS_M;
      if (!was) {
        const half = far * 0.56, turn = Math.atan2(-way.x, way.z);
        this.scars.add(s.x + way.x * far * 0.5, s.z + way.z * far * 0.5, half, (x, z) => {
          const y = lay[Math.max(0, Math.min(last, Math.round(((x - s.x) * way.x + (z - s.z) * way.z) / TEARS_M)))], g = groundAt(x, z, y + 0.8);
          return g !== null && Math.abs(g - y) < 1.2 ? g : y;
        }, this.lies.earth(s.x, s.z, lay[0]), false, turn, 1 / half);
      }
      s.gone = Math.min(far, was + FLIES * dt);
      for (let on = Math.floor(was / TEARS_M) + 1; on * TEARS_M <= s.gone; on++) {
        const d = on * TEARS_M, x = s.x + way.x * d, z = s.z + way.z * d, y = lay[on], earth = this.lies.earth(x, z, y), big = (0.5 + 0.17 * s.held) * (1 - 0.35 * (d / SPLITS[s.held]));
        this.ground = y;
        if (Math.abs(coverMap.ground(x, z) - y) < 1.2) { coverMap.tipAt(x, z, _c); if (coverMap.mow(x, z, 1.15, 0.05)) for (let k = 0; k < 9; k++) this.clipping(x, y + 0.15, z, (R() - 0.5) * 4, 2 + R() * 3, (R() - 0.5) * 4); }
        for (const side of [-1, 1]) this.puff(x, y + 0.05, z, way.z * side * (1.6 + R() * 1.6), 1.6 + R() * 2.6 * big, -way.x * side * (1.6 + R() * 1.6), 0.62 * big + R() * 0.5, earth.dust, 0.8, 1, true);
        _c.setHex(earth.crumbs);
        for (let k = 0; k < 3 + s.held; k++) {
          const v = (R() - 0.5) * 2, tone = 0.7 + R() * 0.5;
          this.bits.push({ floor: y, x: x + way.z * v * 0.25, y: y + 0.08, z: z - way.x * v * 0.25, vx: way.z * v * 2 + way.x * 1.4, vy: (2.8 + R() * 4) * big, vz: -way.x * v * 2 + way.z * 1.4, age: 0, life: 0.7 + R() * 0.5, size: (0.05 + R() * R() * 0.2) * big, cell: CLOD + (k & 1), r: _c.r * tone, g: _c.g * tone, b: _c.b * tone, a: 1, drag: 0.5, fall: 9.8, spin: (R() - 0.5) * 16, turn: R() * 6, tilt: 0, kind: 'bit' });
        }
      }
      if (s.gone >= far) this.splits.splice(i, 1);
    }
  }
  /** The edge of a blow that was held for comes live: the air goes with it. */
  private unleashed(f: Fighter, held: Stage) {
    const h = this.holding.get(f);
    if (h) this.falls(h.g, f);
    const y = this.lies.floor(f.x, f.z, f.y), earth = this.lies.earth(f.x, f.z, f.y);
    if (Math.abs(coverMap.ground(f.x, f.z) - y) < 1.2) blow(f.x, f.z, 0.9 + held * 0.75);
    this.ground = y;
    this.dust(f.x, y, f.z, 0.22 + 0.13 * held, 4 + 5 * held, earth.dust);
  }

  /** The glint of a blow about to come, at (x, y, z): coral, white at its heart. */
  glint(x: number, y: number, z: number, big: number, on?: Fighter) {
    // The red is paint and not light: it shows against a bright sky as well as in the dark.
    this.flashes.push({ x, y, z, a: new THREE.Vector3(1, 0, 0), cell: DISC, age: 0, life: 0.27 * big, size: 0.3 * big, wide: 1, r: 0.86, g: 0.05, b: 0.03, face: true, solid: true, on });
    this.flashes.push({ x, y, z, a: new THREE.Vector3(1, 0, 0), cell: STAR, age: 0, life: 0.25 * big, size: 0.46 * big, wide: 1, r: 2.4, g: 1, b: 0.85, face: true, on });
  }

  private readonly warned = new WeakMap<Fighter, Move>();
  /** A blow is coming: what will land it glints, coral, this long before it can. A guard raised at the glint is in time. */
  warn(f: Fighter) {
    const m = f.move, from = m?.live[0]?.[0] ?? 0, ahead = m?.tell === 'heavy' ? 420 : 300;
    if (!m || f.ms >= from || f.ms < from - ahead || this.warned.get(f) === m) { if (!m || f.ms > from) this.warned.delete(f); return; }
    this.warned.set(f, m);
    edgeAt(m.path, m.edge, f.ms, f, _e);
    this.glint(_e[3], _e[4], _e[5], m.tell === 'heavy' ? 1.4 : 1, f);
  }

  update(dt: number, camera: THREE.Camera) {
    const { light, thing } = this, day = this.lit.level;
    light.clear(); thing.clear();
    coverMap.grow(dt);
    camera.matrixWorld.extractBasis(_r, _u, _f);
    sinks(this.lamp, Math.exp(-dt * 17));
    for (const [f, t] of this.trails) {
      if (f === this.without) continue;
      const space = f === this.shown.of ? this.shown.space : null, m = f.move;
      this.shed(f, t, dt, space); this.mows(f, dt, space);
      // The last cut of a string stands in the air a moment too.
      if (m && !m.held && m.blow.least && m.clip !== 'finish' && f.ms >= m.live[0][0]) {
        if (!t.left && f.ms >= m.live[m.live.length - 1][1]) { t.left = 3; this.cuts.leave(m, 1, f, space, t.colour.toArray() as [number, number, number], WHITE); }
        continue;
      }
      if (!m?.held || f.ms < m.live[0][0] - 20) { t.left = 0; continue; }
      const h = this.holding.get(f), glow = h?.glow ?? (t.colour.toArray() as [number, number, number]), core = h?.core ?? WHITE;
      if (!t.left) { t.left = 1; this.unleashed(f, m.held); if (m.held > 1 && m.id.startsWith('axe.')) this.tears(f, m.held as 2 | 3, glow); }
      if (t.left === 1 && f.ms >= furthest(m)) { t.left = 2; if (m.held > 1) this.sends(f, m, m.held as 2 | 3, glow, core); }
      if (t.left === 2 && f.ms >= m.live[m.live.length - 1][1]) { t.left = 3; this.cuts.leave(m, m.held, f, space, glow, core); }
    }
    if (this.splits.length) this.stepSplits(dt);
    this.cutMarks.step(dt, light, camera.getWorldPosition(this.eye));
    camera.matrixWorld.extractBasis(_r, _u, _f); this.ahead.copy(_f).negate();
    this.stepHolding(dt, { light, thing, clouds: this.clouds, eye: camera.getWorldPosition(this.eye), right: _r, up: _u, across: 1 / camera.projectionMatrix.elements[0], tall: 1 / camera.projectionMatrix.elements[5], day, bright: this.bright });
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const s = this.flashes[i];
      if (s.age < 0) { s.age += dt; continue; }
      const t = s.age / s.life;
      if (s.on?.move) { edgeAt(s.on.move.path, s.on.move.edge, s.on.ms, s.on, _e); s.x = _e[3]; s.y = _e[4]; s.z = _e[5]; }
      if (t >= 1) { this.flashes.splice(i, 1); continue; }
      const grow = s.cell === RING ? 0.25 + 0.75 * (1 - (1 - t) ** 3) : Math.min(1, 0.45 + t * 3.2), fade = (1 - t) ** (s.cell === LENS ? 1.1 : 1.7);
      // One that goes off in front of the eye is no bigger to it than one across the room.
      const near = Math.min(1, Math.max(0.16, camera.getWorldPosition(_f).distanceTo(_v.set(s.x, s.y, s.z)) / 2.6)) * (s.cell === STAR && !s.on ? 0.8 : 1);
      if (s.face) { _a.copy(_r).multiplyScalar(s.size * grow * near); _b.copy(_u).multiplyScalar(s.size * grow * near); } else {
        // Along the cut, its width across the eye's line; it draws itself out the way the blade went.
        _a.copy(s.a).normalize();
        _b.crossVectors(_a, _v.set(s.x, s.y, s.z).sub(camera.getWorldPosition(_f))).normalize().multiplyScalar(s.size * s.wide * (1 - t * 0.6) * 2.6 * (0.3 + 0.7 * near));
        _a.multiplyScalar(s.size * (0.55 + grow) * (0.35 + 0.65 * near));
      }
      const o = s.face ? 0 : (grow - 0.6) * s.size * 0.5;
      _v.copy(s.a).multiplyScalar(o);
      (s.solid ? thing : light).add(s.x + _v.x, s.y + _v.y, s.z + _v.z, _a, _b, s.cell, s.r, s.g, s.b, fade * (0.55 + 0.45 * near));
      s.age += dt;
    }
    camera.matrixWorld.extractBasis(_r, _u, _f);
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const p = this.bits[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
      if (p.home && t > 0.2) { // what a leech takes goes home
        const k = Math.min(1, dt * 9 * t), v = 9 * t;
        _v.set(p.home.x - p.x, p.home.y + 1.1 - p.y, p.home.z - p.z);
        if (_v.length() < 0.3) { p.age = p.life; continue; }
        _v.setLength(v); p.vx += (_v.x - p.vx) * k; p.vy += (_v.y - p.vy) * k; p.vz += (_v.z - p.vz) * k;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag; p.vy = p.vy * drag - p.fall * dt; p.vz *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const f = p.floor + 0.015;
      if (p.y < f) { p.y = f; p.vy *= -0.3; p.vx *= 0.55; p.vz *= 0.55; p.spin *= 0.3; }
      p.turn += p.spin * dt;
      if (p.kind === 'mote') {
        const size = p.size * (p.cell === STAR ? 0.35 + 0.65 * Math.abs(Math.sin(p.turn + p.age * 21)) : 1) * (1 - t * 0.5), c = Math.cos(p.turn) * size, s = Math.sin(p.turn) * size;
        _a.copy(_r).multiplyScalar(c).addScaledVector(_u, s); _b.copy(_r).multiplyScalar(-s).addScaledVector(_u, c);
        light.add(p.x, p.y, p.z, _a, _b, p.cell, p.r, p.g, p.b, Math.min(1, (1 - t) * 1.8));
      } else if (p.kind === 'spark') {
        const v = Math.hypot(p.vx, p.vy, p.vz) || 1, len = p.size + Math.min(0.22, v * 0.016);
        _a.set(p.vx / v, p.vy / v, p.vz / v);
        _b.crossVectors(_a, _v.set(p.x, p.y, p.z).sub(camera.getWorldPosition(_f))).normalize().multiplyScalar(p.size * 1.6);
        light.add(p.x, p.y, p.z, _a.multiplyScalar(len), _b, GLOW, p.r, p.g * (1 - t * 0.45), p.b * (1 - t * 0.7), (1 - t) ** 0.7);
      } else {
        const c = Math.cos(p.turn), s = Math.sin(p.turn), size = p.size, flat = p.kind === 'bit' ? Math.abs(Math.cos(p.tilt + p.turn * 0.7)) * 0.8 + 0.2 : 1;
        // Nothing flies in the player's own eyes.
        const clear = Math.min(1, Math.max(0, camera.getWorldPosition(_f).distanceTo(_v.set(p.x, p.y, p.z)) * 1.6 - 0.8));
        if (clear <= 0) continue;
        _a.copy(_r).multiplyScalar(c * size).addScaledVector(_u, s * size);
        _b.copy(_r).multiplyScalar(-s * size * flat).addScaledVector(_u, c * size * flat);
        thing.add(p.x, p.y, p.z, _a, _b, p.cell, p.r * day, p.g * day, p.b * day, clear * Math.min(1, (1 - t) * 4));
      }
    }
    light.done(); thing.done(); this.clouds.step(dt); this.scars.step(dt); this.cuts.step(dt, this.bright, this.shears);
    for (const [f, t] of this.trails) { const own = f === this.shown.of; t.update(f, dt, own ? this.shown.space : null); if (f === this.without) t.mesh.visible = false; if (own && !this.shown.space) t.mesh.position.set(this.shown.x, this.shown.y, this.shown.z); }
    if (this.group.visible && this.warm()) for (const m of this.group.children as THREE.Mesh[]) { // drawn with nothing in them, so that no first blow waits for its programs
      if (m.visible) continue;
      m.geometry.setDrawRange(0, 0); m.visible = true;
    }
  }
}

const HERE = { x: 0, y: 0, z: 0, yaw: 0 }, WHITE: RGB = [1, 1, 1];
const N = 30;
const _w = [0, 0, 0, 0, 0, 0], _e = [0, 0, 0, 0, 0, 0];
/** Across the trail, from the guard (0) to the point (1): where each line of it runs, how bright it is and how fast it dies behind the blade.
 *  Bright lines with dark ones between, as a wet brush leaves them, and the last one nothing, so that its rim is soft. */
const LINES: readonly [at: number, bright: number, dies: number][] = [
  [0, 0, 6], [0.22, 0.05, 6], [0.38, 0.22, 4], [0.46, 0.04, 5], [0.58, 0.36, 3], [0.66, 0.08, 4], [0.76, 0.52, 2.2], [0.83, 0.16, 3], [0.91, 0.72, 1.7], [0.965, 1, 1.25], [1, 0, 1.2],
];
const L = LINES.length;
/** The air the edge has just gone through, for a few hundredths of a second: a crescent, whole at the blade and only its outer rim at the end. */
class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly colour = new THREE.Color();
  sheds: Sheds | null = null;
  art: Art | null = null;
  /** A blow that was held for: 1 once its edge is live, 2 once its cut has flown on, 3 once its way stands in the air. */
  left: 0 | 1 | 2 | 3 = 0;
  private fade = 0;
  private stopped = 0;
  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * L * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * L * 4), 4));
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < L - 1; k++) { const p = i * L + k; index.push(p, p + L, p + 1, p + 1, p + L, p + L + 1); }
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
  }
  /** `space`: where its body is drawn, when that is not where it stands: the path is laid in there as it is. */
  update(f: Fighter, dt: number, space: THREE.Matrix4 | null = null) {
    this.mesh.matrixAutoUpdate = !space;
    if (space) this.mesh.matrix.copy(space);
    const at = space ? HERE : f;
    const m = f.move, live = f.back && !f.held ? undefined : m?.live.find(([a, b]) => f.ms >= a - 10 && f.ms < b + 90);
    this.fade = live ? 1 : this.fade * Math.exp(-dt * 26);
    if (!m || !live || m.blow.kind === 'blunt' && m.edge[1] < 0.3) { if (this.fade < 0.02) this.mesh.visible = false; else this.dim(Math.exp(-dt * 26)); return; }
    // While the blade is held in what it cut the air it came through still clears.
    this.stopped = f.held > 0 ? this.stopped + dt : 0;
    this.mesh.visible = true; this.mesh.geometry.setDrawRange(0, Infinity);
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, col = this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    // It thins out once the edge has gone by.
    const past = Math.max(0, f.ms - live[1]) / 90, span = (96 + 34 * (m.held ?? 0)) * (1 - past * 0.55), start = live[0] - 12, here = readOne(m.step, f.ms);
    const s = Math.sin(at.yaw), c = Math.cos(at.yaw);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), ms = Math.max(start, Math.min(f.ms, live[1] + 30) - span * u), back = readOne(m.step, ms) - here;
      edgeAt(m.path, m.edge, ms, at, _w);
      const x = s * back, z = c * back, w = (1 - past) * Math.exp(-this.stopped * 16) * Math.min(1, (f.ms - start) / 30), inner = 0.74 * u ** 1.5;
      for (let k = 0; k < L; k++) {
        const [at_, bright, dies] = LINES[k], v = inner + (1 - inner) * at_, p = (i * L + k) * 3, q = (i * L + k) * 4, a = w * bright * (1 - u) ** dies;
        pos.array[p] = _w[0] + (_w[3] - _w[0]) * v + x; pos.array[p + 1] = _w[1] + (_w[4] - _w[1]) * v; pos.array[p + 2] = _w[2] + (_w[5] - _w[2]) * v + z;
        // White-hot at the rim by the blade, its own colour behind.
        const hot = 1 + 1.5 * a * a, white = 0.65 * a * a, own = 1 - white;
        col.array[q] = (this.colour.r * own + white) * hot; col.array[q + 1] = (this.colour.g * own + white) * hot; col.array[q + 2] = (this.colour.b * own + white) * hot; col.array[q + 3] = Math.min(1, a);
      }
    }
    pos.needsUpdate = col.needsUpdate = true;
  }
  private dim(k: number) {
    const col = this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 3; i < col.array.length; i += 4) col.array[i] *= k;
    col.needsUpdate = true;
  }
}

let fx: Effects | null = null;
/** The one set of them: FightHero.tsx draws it, and a friend's blade (net/ui/Friends.tsx) leaves its light in it too. */
export const fightEffects = () => (fx ??= new Effects());

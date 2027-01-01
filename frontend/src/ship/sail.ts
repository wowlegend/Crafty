// sail.ts — how the ship moves, pure: her speed and her turn from the helm, her lift from the waves under her keel, and
// what the shore does to her. `Waters` says what the sea is like at a place, so a test sails her on any sea it likes.
//
// She is steered as a cart is, not as a boat is: forward goes, a side key turns, letting go lets her run on. Weight comes
// from what those keys do over time, she slides a little wide of a turn, she leaps off a crest she takes at speed.
//
// And with the sail that catches light (missions/secrets/icebound.ts) a leap held on to does not end: she sails on the air as she does on the water,
// rises while the leap is held, sinks while she is told to stop, and keeps off whatever stands under and before her (`hover`).
import { DRAFT, HALF_BEAM } from './shipShape.js';

export interface Hull {
  x: number; y: number; z: number;
  yaw: number; pitch: number; roll: number;
  vx: number; vy: number; vz: number;
  /** Radians a second about y. */
  spin: number;
  /** -1 (starboard) to 1 (port), where the wheel stands. */
  rudder: number;
  /** Seconds of a caught gust left, and until the next may be caught. */
  gust: number; rest: number;
  /** Seconds since her keel left the water, 0 in it. */
  air: number;
  /** How far her sails are set, 0 to 1. */
  set: number;
  /** 1 while she sails on the air, else 0. */
  sky: number;
}
/** `rise`: the leap is held, and she has the sail for it. */
export interface HelmKeys { go?: boolean; back?: boolean; left?: boolean; right?: boolean; gust?: boolean; leap?: boolean; rise?: boolean }
export interface Waters {
  /** The sea's face at a place now, world y. */
  face(x: number, z: number): number;
  /** Metres of still water over the ground there; under 0 on land, or where something stands. */
  depth(x: number, z: number): number;
  /** Asked only in the air: the top of what stands under a place for one who comes from the height `y`, land, a roof or a rock. */
  top?(x: number, z: number, y: number): number;
  /** And how far it is from her masthead up, and from her bow on the way she goes, to something she would strike, metres; Infinity for nothing near. */
  overhead?(h: Hull): number;
  ahead?(h: Hull, far: number): number;
}
/** What a frame did that a player should hear or feel: metres a second, 0 for nothing. */
export interface News { splash: number; bump: number; gust: boolean; leap: boolean; /** She left the water for the air. */ rose: boolean }

export const SAIL = Object.freeze({
  top: 20, gustTop: 31, astern: -5,
  go: 6, gustGo: 17, coast: 2.4, brake: 9,
  /** Radians a second she turns at, standing, at her best and at full speed. */
  turnStill: 0.32, turnBest: 0.68, turnFast: 0.5,
  gustS: 2.6, gustRestS: 5,
  leap: 8.4, gravity: 13,
});
/** On the air: her best speed and with a gust; how fast she rises and sinks; how high she goes, world y; and how far her keel stays from what is under it, sailed and laid to. */
export const SKY = Object.freeze({ top: 25, gustTop: 40, rise: 11, sink: 10, roof: 230, over: 7, laid: 2.2, heldS: 0.3 });
/** She takes the ground where less water than this stands over it. */
const NEEDS = DRAFT - 0.1;
/** Where on her waterline the ground is felt for: x, z in her own space. */
const FEELERS: ReadonlyArray<readonly [number, number]> = [
  [0, -8.6], [-1.7, -6.2], [1.7, -6.2], [-HALF_BEAM, -1], [HALF_BEAM, -1], [-HALF_BEAM, 3.5], [HALF_BEAM, 3.5], [-2, 7.8], [2, 7.8],
];
const STEP_S = 1 / 60;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const toward = (v: number, to: number, by: number) => v + clamp(to - v, -by, by);

export const newHull = (at: { x: number; z: number; yaw: number }, y = 28): Hull => ({
  x: at.x, y, z: at.z, yaw: at.yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, spin: 0, rudder: 0, gust: 0, rest: 0, air: 0, set: 0, sky: 0,
});

/** How fast she turns with the wheel hard over at `speed`. */
export function turnRate(speed: number) {
  const s = Math.abs(speed);
  return s < 9 ? SAIL.turnStill + (SAIL.turnBest - SAIL.turnStill) * (s / 9) : SAIL.turnBest + (SAIL.turnFast - SAIL.turnBest) * Math.min(1, (s - 9) / 14);
}
/** Her speed along her own keel, m/s. */
export const headway = (h: Hull) => -h.vx * Math.sin(h.yaw) - h.vz * Math.cos(h.yaw);

const NEWS: News = { splash: 0, bump: 0, gust: false, leap: false, rose: false };
const NO_KEYS: HelmKeys = Object.freeze({});

/** `dt` seconds of sailing. `keys` null: nobody has the wheel, and she lies to. `empty`: nobody is aboard, and out of the air she comes down. Answers
 *  one shared News, read it at once. */
export function stepSail(h: Hull, keys: HelmKeys | null, w: Waters, dt: number, empty = false): News {
  NEWS.splash = NEWS.bump = 0;
  NEWS.gust = NEWS.leap = NEWS.rose = false;
  let left = Math.min(dt, 0.25);
  let pressed = true;
  while (left > 1e-6) {
    const by = Math.min(left, STEP_S);
    step(h, keys, w, by, pressed, empty);
    pressed = false; // a press is spent once, however many steps the frame takes
    left -= by;
  }
  return NEWS;
}

/** Her way through the water as whoever sails her has it: all of a Hull but what the sea under her does. Her height is told for the air alone. */
export type Way = Pick<Hull, 'x' | 'z' | 'yaw' | 'vx' | 'vz' | 'spin' | 'rudder' | 'gust' | 'set' | 'sky' | 'y' | 'vy'>;

/**
 * `dt` seconds of a ship another browser sails: put where `way` says, and afloat on this one's own sea. Every screen draws
 * its own waves on its own clock, so her height, her pitch and her leap are worked out again where they are seen; told, they
 * would be another sea's, and she would stand in the water or over it.
 */
export function stepTold(h: Hull, way: Way, leap: boolean, w: Waters, dt: number): News {
  NEWS.splash = NEWS.bump = 0;
  NEWS.leap = leap;
  NEWS.rose = way.sky > 0.5 && !h.sky;
  NEWS.gust = way.gust > h.gust + 0.5;
  const { x, z, yaw, vx, vz, spin, rudder, gust, set } = way;
  Object.assign(h, { x, z, yaw, vx, vz, spin, rudder, gust, set });
  if (way.sky > 0.5) {
    Object.assign(h, { sky: 1, air: 1, y: way.y, vy: way.vy });
    leans(h, headway(h), dt);
    return NEWS;
  }
  h.sky = 0;
  // Off the water already, she does not leap again, whatever a friend's page says.
  if (leap && h.vy < SAIL.leap * 0.6 && h.y < w.face(x, z) + 2) leapUp(h);
  const run = headway(h);
  for (let left = Math.min(dt, 0.25); left > 1e-6; left -= STEP_S) float(h, w, Math.min(left, STEP_S), run);
  return NEWS;
}
const leapUp = (h: Hull) => { h.vy = Math.max(h.vy, 0) + SAIL.leap; h.air = 0.12; };

function step(h: Hull, helm: HelmKeys | null, w: Waters, dt: number, pressed: boolean, empty: boolean) {
  const k = helm ?? NO_KEYS;
  if (!h.sky && helm && k.rise && h.air > SKY.heldS) { h.sky = 1; NEWS.rose = true; }
  const flies = h.sky > 0, afloat = flies || h.air < 0.12, top = flies ? SKY.top : SAIL.top;
  const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw);
  let run = h.vx * fx + h.vz * fz; // along her keel
  let slip = h.vx * -fz + h.vz * fx; // across it, + to starboard

  h.gust = Math.max(0, h.gust - dt);
  if (h.gust === 0) h.rest = Math.max(0, h.rest - dt);
  if (pressed && k.gust && h.rest === 0 && h.gust === 0 && helm) { h.gust = SAIL.gustS; h.rest = SAIL.gustRestS; NEWS.gust = true; }
  if (pressed && k.leap && afloat && helm && !flies) { leapUp(h); NEWS.leap = true; }

  // The wheel, and her head after it.
  const over = (k.left ? 1 : 0) - (k.right ? 1 : 0);
  h.rudder = toward(h.rudder, over, dt * (over === 0 ? 4.5 : 3.2));
  const want = h.rudder * turnRate(run) * (afloat ? 1 : 0.45);
  h.spin += (want - h.spin) * (1 - Math.exp(-(afloat ? 3.4 : 1.2) * dt));

  // Her way through the water.
  if (afloat) {
    const gusting = h.gust > 0;
    if (gusting) run = toward(run, flies ? SKY.gustTop : SAIL.gustTop, SAIL.gustGo * dt);
    else if (k.go) run = toward(run, top, (run > top ? 5 : SAIL.go * (1.25 - 0.6 * Math.max(0, run) / top)) * dt);
    else if (k.back) run = toward(run, run > 0.3 ? 0 : SAIL.astern, (run > 0.3 ? SAIL.brake : 3) * dt);
    else run = toward(run, 0, (helm ? SAIL.coast : 5) * dt * (0.5 + Math.abs(run) / top));
    slip *= Math.exp(-(helm ? 1.9 : 4) * dt);
  }
  h.set = toward(h.set, !helm ? 0 : k.go || h.gust > 0 ? 1 : k.back ? 0.25 : 0.7, dt * (helm ? 1.1 : 0.7));

  // Her way is the world's, not her bow's: turned, she goes on along the old line until the water has pushed her round to the
  // new one (the slip above), so she slides wide of a hard turn and loses a little speed in it.
  h.vx = fx * run - fz * slip;
  h.vz = fz * run + fx * slip;
  h.yaw += h.spin * dt;
  h.x += h.vx * dt;
  h.z += h.vz * dt;
  if (flies) { hover(h, helm, w, dt, run, empty); return; }
  ground(h, w);
  float(h, w, dt, run);
}

/** Where what is under her is felt for, in her own space; and how long before she is there what comes is, seconds. */
const KEEL: ReadonlyArray<readonly [number, number]> = [[0, -8.2], [0, 0], [0, 7.4], [-2, -2], [2, -2]];
const SOON_S = [0.6, 1.3] as const;
/** The air under her. Nothing she meets there costs her more than her way: she goes up before a hill, slows before a wall, and comes down only on water
 *  she swims in, or to a man's height over the land. */
function hover(h: Hull, helm: HelmKeys | null, w: Waters, dt: number, run: number, empty: boolean) {
  const k = helm ?? NO_KEYS, c = Math.cos(h.yaw), s = Math.sin(h.yaw), on = Math.max(0, run);
  const at = (lx: number, lz: number) => { const x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c, sea = w.face(x, z); return w.top ? Math.max(sea, w.top(x, z, h.y)) : sea; };
  let low = -Infinity, comes = -Infinity;
  for (const [lx, lz] of KEEL) low = Math.max(low, at(lx, lz));
  for (const t of SOON_S) comes = Math.max(comes, at(0, -8.2 - on * t));
  const swims = h.y - w.face(h.x, h.z) < 12 && FEELERS.every(([lx, lz]) => w.depth(h.x + lx * c + lz * s, h.z - lx * s + lz * c) > NEEDS);
  const keep = swims ? 0 : helm && !k.back ? SKY.over : SKY.laid, room = h.y - low - keep, later = h.y - comes - keep;
  let vy = k.rise ? SKY.rise : k.back ? -SKY.sink : empty ? -4 : 0;
  vy = Math.min(vy, (SKY.roof - h.y) * 0.8);
  const free = w.overhead?.(h) ?? Infinity;
  vy = Math.max(vy, room < 0 ? Math.min(20, room * -2.6) : room * -1.5);
  if (later < 0) vy = Math.max(vy, Math.min(20, later * -1.6));
  // Under a roof she stays under it, whatever would have her up, but for the floor: where the two come together she is stopped as by a wall.
  const roofed = free < 7, floor = h.y - low - 1;
  if (roofed) vy = Math.min(vy, Math.max((free - 2.5) * 2, floor < 0 ? floor * -4 : floor * -1.5));
  h.vy += (vy - h.vy) * (1 - Math.exp(-(roofed ? 9 : room < 0 || later < 0 ? 6 : 2.6) * dt));
  h.y += h.vy * dt;
  // A hill that comes faster than she rises, or a wall.
  const wall = w.ahead?.(h, 6 + on * 0.9) ?? Infinity, steep = Math.max(later < -4 ? -later / 9 : 0, wall < 6 + on * 0.9 ? 3.4 * (1 - wall / (6 + on * 0.9)) : 0);
  if (steep > 0) { const keeps = Math.exp(-steep * dt); h.vx *= keeps; h.vz *= keeps; }
  if (on > 0 && (wall < 1.2 || at(0, -8.6) > h.y + 1.5 || (free < 1.5 && floor < 2))) {
    if (on > 5) NEWS.bump = Math.max(NEWS.bump, Math.min(9, on * 0.5));
    h.x -= h.vx * dt; h.z -= h.vz * dt;
    h.vx *= 0.5; h.vz *= 0.5;
  }
  h.air = 1;
  if (swims && !k.rise && h.vy < 0.4 && room < 0.2) { h.sky = 0; h.air = 0; NEWS.splash = Math.max(2.2, -h.vy); }
  leans(h, run, dt);
}
/** How she lies on the air: her bow up as she rises, and over into a turn as a bird goes. */
function leans(h: Hull, run: number, dt: number) {
  const pitch = clamp(Math.atan2(h.vy, Math.max(10, Math.abs(run))) * 0.62, -0.3, 0.42), roll = h.spin * 0.72 * Math.min(1, Math.abs(run) / 12);
  h.pitch += (pitch - h.pitch) * (1 - Math.exp(-2.2 * dt));
  h.roll += (roll - h.roll) * (1 - Math.exp(-2.4 * dt));
}

/** The shore under her: she is put back into water she swims in and loses what way she had into it, and runs along it. */
function ground(h: Hull, w: Waters) {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  let px = 0, pz = 0;
  for (const [lx, lz] of FEELERS) {
    const rx = lx * c + lz * s, rz = -lx * s + lz * c;
    const x = h.x + rx, z = h.z + rz;
    const short = NEEDS - w.depth(x, z) - Math.max(0, h.y - 28 - 1.6); // in a leap she clears what lies just under her
    if (short <= 0) continue;
    // The way to deeper water, or, where the ground is level, back to her own middle.
    let nx = w.depth(x + 1.5, z) - w.depth(x - 1.5, z), nz = w.depth(x, z + 1.5) - w.depth(x, z - 1.5);
    let n = Math.hypot(nx, nz);
    if (n < 0.05) { nx = -rx; nz = -rz; n = Math.hypot(nx, nz) || 1; }
    nx /= n; nz /= n;
    const into = h.vx * nx + h.vz * nz;
    if (into < 0) {
      h.vx -= into * nx * 1.05; h.vz -= into * nz * 1.05;
      if (-into > NEWS.bump) NEWS.bump = -into;
      // A bow on the rocks is turned along them.
      h.spin += clamp((rz * nx - rx * nz) * -into * 0.0022, -0.05, 0.05);
    }
    const by = Math.min(0.25, short * 0.35);
    if (Math.abs(nx * by) > Math.abs(px)) px = nx * by;
    if (Math.abs(nz * by) > Math.abs(pz)) pz = nz * by;
  }
  h.x += px;
  h.z += pz;
}

const BOW = 6.6, STERN = 6.4, SIDE = 2.1;

/** The water under her: she rides the face of it, and leaves it where it falls away faster than she does. */
function float(h: Hull, w: Waters, dt: number, run: number) {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  const at = (lx: number, lz: number) => w.face(h.x + lx * c + lz * s, h.z - lx * s + lz * c);
  const bow = at(0, -BOW), stern = at(0, STERN), port = at(-SIDE, 0), star = at(SIDE, 0);
  const to = bow * 0.28 + stern * 0.28 + (port + star) * 0.22;
  const under = to - h.y;
  if (under > -0.3) {
    if (h.air > 0.3 && h.vy < -2) NEWS.splash = Math.max(NEWS.splash, -h.vy);
    if (h.vy <= SAIL.leap * 0.6 || h.air === 0) h.air = 0;
    else h.air += dt;
    h.vy += Math.max(-SAIL.gravity, under * 30 - h.vy * 7.5) * dt;
  } else {
    h.vy -= SAIL.gravity * dt;
    h.air += dt;
  }
  h.y += h.vy * dt;
  if (h.y < to - 1.3) { h.y = to - 1.3; if (h.vy < 0) h.vy = 0; } // a long fall puts her under to the rail, no further
  const flying = h.air > 0.12;
  const pitch = flying ? clamp(Math.atan2(h.vy, Math.max(8, Math.abs(run))) * 0.55, -0.3, 0.35) : Math.atan2(bow - stern, BOW + STERN) + 0.035 * Math.min(1.5, run / SAIL.top) + (h.gust > 0 ? 0.05 : 0);
  // She leans into a turn, the way whoever steers her leans.
  const roll = Math.atan2(star - port, 2 * SIDE) * 0.45 + h.spin * 0.3 * Math.min(1, Math.abs(run) / 12);
  h.pitch += (pitch - h.pitch) * (1 - Math.exp(-(flying ? 2.5 : 5) * dt));
  h.roll += (roll - h.roll) * (1 - Math.exp(-3.2 * dt));
}

// chaseField.ts: one map of the ways to a player, that every monster after them reads.
//
// A monster used to see four cells round itself and search them alone, so anything longer than that held it. The field is
// searched once for the player instead, outward from their feet over a window of columns, and each column then knows the
// next one on the way: a monster's step is a look-up, whatever stands between, and sixty of them cost what one does.
//
// THE FLOOD WALKS BACKWARD. A move is judged as the monster would make it, from the column it leaves into the one nearer
// the player: up a STEP_UP at most, down any height, across a corner only when both columns beside it can be crossed
// (the rules of game/localPath.ts), and onto the floor its feet would find there (game/mobFloor.ts). A column with several
// floors, a cave under a hill or a roof over a room, holds one place for each floor the flood walks to.
//
// NO WAY IN. When the walk ends and columns are left over, the player is walled in, up a pillar or over a ledge. The flood
// goes on through the nearest wall, counting it, so the monsters come to the wall that is nearest on foot and stand there.
//
// Pure: floors come in as a function, and nothing here reads a clock. Nothing is allocated after makeChaseField but what
// the first few floods grow the queue by.
import { STEP_UP } from './localPath.ts';
import { MOB_CLEARANCE } from './mobFloor.ts';
import type { FloorAt } from './mobFloor.ts';

/** A straight and a diagonal step, and what a deep drop adds: fifths of a metre, so the queue counts in whole numbers. */
const STRAIGHT = 5, DIAGONAL = 7, DROP = 7;
const PER_METRE = 5;
/** A drop deeper than this is taken only when it saves more than DROP. */
const DEEP = 2;
/** Every cost still to be walked lies within one step of the one being walked: this many queues in a ring hold them. */
const RING = 16;
/** What a wall costs: more than any way round it inside the window. */
const WALL = 1 << 14;
/** The most walls the flood goes through: a roofed house is two, its wall and the climb to its roof. */
const MAX_WALLS = 4;
/** A column is asked for its floor from this far over the feet, one after the other, metres. */
const LOOK_FROM = [4, STEP_UP];
/** Two answers this close are one floor. */
const SAME = 0.01;
/** A monster this far off every floor of its column that the flood reached is on another one, metres. */
const OTHER_FLOOR = 4;
/** Ground this level is crossed in a straight line, metres: a block's step, and less than STEP_UP by what a slope adds at a column's edge. */
const LEVEL = 1.01;
/** How many steps ahead a monster cuts across open ground. */
const LOOK_AHEAD = 12;

/**
 * The headroom a column on the way must have, metres: a mob's and a little over, since the floor is read at the column's
 * middle and rises toward its edge. A bough that only just clears the middle stops a monster at the edge for good.
 */
const CLEARANCE = MOB_CLEARANCE + 0.25;

const NONE = -1;
const UNREACHED = 0x7fffffff;
// The straight four first, so a tie keeps to them; a wall is only ever gone through straight.
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

const columnOf = (v: number) => Math.floor(v + 0.1);
/** Where a monster steers to in a column: localPath.ts cellCentre. */
const CENTRE = 0.4;

/** Where to walk next, in a straight line. */
export interface ChaseStep {
  x: number;
  z: number;
  /** How far the player is on foot, metres. */
  dist: number;
  /** Whether the whole way can be walked: false when it goes through a wall or up a ledge, where the monster comes to stand. */
  open: boolean;
}

/** The ways to one player. */
export interface ChaseField {
  /**
   * The player stands at (px, py, pz), py their feet. `rev`, when given, is a number that changes when the ground does:
   * with the player in the same column and the ground the same, the field stands. Left out, every call floods again.
   * Answers whether the field was made again.
   */
  update(px: number, py: number, pz: number, floorAt: FloorAt, rev?: number): boolean;
  /** Whether the field is still right for such a player and ground: `update` would answer false. */
  stands(px: number, py: number, pz: number, floorAt: FloorAt, rev: number): boolean;
  /** The same field made a piece at a time: `begin` it, then `work` it, `places` of it a call, until that answers true. Asked for a step before, it answers wrong. */
  begin(px: number, py: number, pz: number, floorAt: FloorAt, rev?: number): void;
  work(places: number): boolean;
  /**
   * Where a monster at (x, z) walks next: the point, in one object that the next call writes over. Null outside the
   * window, or where the flood never came. `feet`, its feet's height, tells the floors of one column apart; without it the
   * one nearest the player is taken.
   */
  step(x: number, z: number, feet?: number): ChaseStep | null;
}

/** `size` is the window's side in columns, the player in its middle. */
export function makeChaseField({ size = 48 }: { size?: number } = {}): ChaseField {
  const columns = size * size, half = size >> 1;
  const cap = columns * 2;
  // One place is one floor of one column. `head` and `next` list a column's places.
  const head = new Int32Array(columns).fill(NONE);
  const next = new Int32Array(cap), column = new Int32Array(cap);
  const floor = new Float64Array(cap);
  // The feet heights a place is known to be the answer for: a floor asked from f and found at h is the floor from every
  // height between, so most questions of the eight neighbours are answered here and not by the ground.
  const lo = new Float64Array(cap), hi = new Float64Array(cap);
  const cost = new Int32Array(cap), toward = new Int32Array(cap), aim = new Int32Array(cap);
  let places = 0;
  const ring: number[][] = Array.from({ length: RING }, () => []);
  // Walls met on the way, in the order they were met, which is the order of their cost.
  const wallFrom: number[] = [];
  const wallInto: number[] = [];

  let ox = 0, oz = 0, goal = NONE;
  let lastRev = NaN, lastColumnX = NaN, lastColumnZ = NaN, lastFloor = NaN;
  let ground: FloorAt = () => null;
  const out: ChaseStep = { x: 0, z: 0, dist: 0, open: true };

  /**
   * The place of floor `h` in column c, answered from `feet`; NONE when there is no room for another. From a step under
   * it the answer is the same unasked: what lies between is lower than a mob is tall.
   */
  function place(c: number, h: number, feet: number) {
    const a = Math.min(h - STEP_UP, feet), b = Math.max(h, feet);
    for (let n = head[c]; n !== NONE; n = next[n]) {
      if (Math.abs(floor[n] - h) > SAME) continue;
      if (a < lo[n]) lo[n] = a;
      if (b > hi[n]) hi[n] = b;
      return n;
    }
    if (places === cap) return NONE;
    const n = places++;
    column[n] = c; floor[n] = h; lo[n] = a; hi[n] = b;
    cost[n] = UNREACHED; toward[n] = NONE; aim[n] = NONE;
    next[n] = head[c];
    head[c] = n;
    return n;
  }

  /**
   * The place column c offers feet at height `feet`: the bottom of the gap they are in, or the lowest floor above them,
   * however far up (a wall is a floor nobody can step to). NONE where there is no ground.
   */
  function look(c: number, feet: number) {
    for (let n = head[c]; n !== NONE; n = next[n]) if (feet >= lo[n] - SAME && feet <= hi[n] + SAME) return n;
    const x = ox + (c % size) + CENTRE, z = oz + Math.floor(c / size) + CENTRE;
    // Asked from above first: a floor found from there, a step up at most, is the floor from `feet` too and from everywhere
    // between, so one question answers nearly every neighbour. Under a roof or a tree it is asked again from lower.
    for (const over of LOOK_FROM) {
      const h = ground(x, z, feet + over, CLEARANCE);
      if (h !== null && h <= feet + STEP_UP) return place(c, h, feet + over);
    }
    const h = ground(x, z, feet, CLEARANCE, Infinity);
    return h === null || !Number.isFinite(h) ? NONE : place(c, h, feet);
  }

  function reach(n: number, from: number, d: number) {
    if (d >= cost[n]) return;
    cost[n] = d;
    toward[n] = from;
    ring[d % RING].push(n);
  }

  /** Whether a monster crossing from height a to height b may brush column c on the way. */
  function cornerOk(c: number, a: number, b: number) {
    const n = look(c, a);
    return n !== NONE && floor[n] - a <= STEP_UP && b - floor[n] <= STEP_UP;
  }

  /** Every column that can step into place n. */
  function spread(n: number, d: number) {
    const c = column[n], gx = c % size, gz = (c - gx) / size, to = floor[n];
    for (let i = 0; i < 8; i++) {
      const x = gx + DX[i], z = gz + DZ[i];
      if (x < 0 || x >= size || z < 0 || z >= size) continue;
      const nc = z * size + x;
      const m = look(nc, to);
      // Reached already, and no further from the player than by way of n.
      if (m === NONE || cost[m] <= d + STRAIGHT) continue;
      const from = floor[m];
      // The step up, and the floor its feet find: from a roof's edge, the roof beside it and not the room below.
      if (to - from <= STEP_UP && look(c, from) === n) {
        const step = d + (i < 4 ? STRAIGHT : DIAGONAL) + (from - to > DEEP ? DROP : 0);
        if (step < cost[m] && (i < 4 || (cornerOk(gz * size + x, from, to) && cornerOk(z * size + gx, from, to)))) reach(m, n, step);
      } else if (i < 4 && cost[m] === UNREACHED) {
        wallFrom.push(n);
        wallInto.push(m);
      }
    }
  }

  // Where the flood stands: the cost being walked, how far into its queue, the walls gone through, and the empty queues in a row.
  let d = 0, i = 0, wall = 0, empty = 0, done = true;
  function flood(places: number) {
    let left = places;
    for (; !done; d++) {
      // A wall costs more than every open way, so it is gone through once those have all been walked.
      for (; wall < wallFrom.length && cost[wallFrom[wall]] + WALL + STRAIGHT <= d; wall++) {
        reach(wallInto[wall], wallFrom[wall], cost[wallFrom[wall]] + WALL + STRAIGHT);
      }
      const q = ring[d % RING];
      for (; i < q.length; i++) if (cost[q[i]] === d) { if (left-- <= 0) return; spread(q[i], d); }
      empty = i ? 0 : empty + 1;
      q.length = i = 0;
      if (empty < RING) continue;
      const jump = wall < wallFrom.length ? cost[wallFrom[wall]] + WALL + STRAIGHT : Infinity;
      if (jump >= WALL * (MAX_WALLS + 1)) { done = true; return; }
      d = Math.max(d, jump - 1);
    }
  }

  /** The reached place that feet at height h walk level onto in column (gx, gz), or NONE. */
  function levelPlace(gx: number, gz: number, h: number) {
    if (gx < 0 || gx >= size || gz < 0 || gz >= size) return NONE;
    for (let n = head[gz * size + gx]; n !== NONE; n = next[n]) {
      if (h >= lo[n] - SAME && h <= hi[n] + SAME) return cost[n] !== UNREACHED && Math.abs(floor[n] - h) <= LEVEL ? n : NONE;
    }
    return NONE;
  }

  /**
   * Whether a monster anywhere in place a's column can walk straight to place b's centre: every column it could cross on
   * the way is there, and no two it could step between are further apart than LEVEL. Those columns lie in the wedge from
   * the column's square to b, which is checked slice by slice along its longer axis.
   */
  function straight(a: number, b: number) {
    const ax = column[a] % size, az = Math.floor(column[a] / size);
    const dx = (column[b] % size) - ax, dz = Math.floor(column[b] / size) - az;
    const alongX = Math.abs(dx) >= Math.abs(dz);
    const n = Math.abs(alongX ? dx : dz), m = alongX ? dz : dx, way = Math.sign(alongX ? dx : dz);
    let h = floor[a], lowest = h, highest = h;
    for (let k = 0; k <= n; k++) {
      let left = Infinity, right = -Infinity;
      for (let e = 0; e < 4; e++) {
        const from = e & 1 ? 0.5 : -0.5, at = Math.min(n, Math.max(from, k + (e & 2 ? 0.5 : -0.5))), t = (at - from) / (n - from);
        left = Math.min(left, -0.5 + (m + 0.5) * t);
        right = Math.max(right, 0.5 + (m - 0.5) * t);
      }
      const middle = Math.round((m * k) / n);
      let mine = h, low = Infinity, high = -Infinity;
      for (let c = Math.floor(left + 0.5 + SAME); c <= Math.floor(right + 0.5 - SAME); c++) {
        const p = alongX ? levelPlace(ax + k * way, az + c, h) : levelPlace(ax + c, az + k * way, h);
        if (p === NONE) return false;
        low = Math.min(low, floor[p]);
        high = Math.max(high, floor[p]);
        if (c === middle) mine = floor[p];
      }
      if (Math.max(high, highest) - Math.min(low, lowest) > LEVEL) return false;
      h = mine; lowest = low; highest = high;
    }
    return Math.abs(h - floor[b]) <= SAME;
  }

  /** The furthest place on n's way that it can walk to in a straight line: open ground is crossed, not walked in eighths. */
  function aimOf(n: number) {
    if (aim[n] !== NONE) return aim[n];
    let best = toward[n];
    for (let i = 1, far = best; i < LOOK_AHEAD; i++) {
      far = toward[far];
      if (far === NONE || cost[n] - cost[far] >= WALL || !straight(n, far)) break;
      best = far;
    }
    return (aim[n] = best);
  }

  const stands = (px: number, py: number, pz: number, floorAt: FloorAt, rev: number) => {
    const x = columnOf(px), z = columnOf(pz);
    if (rev !== lastRev || x !== lastColumnX || z !== lastColumnZ) return false;
    const h = floorAt(x + CENTRE, z + CENTRE, py, 0, Infinity);
    return h !== null && Math.abs(h - lastFloor) <= SAME;
  };
  const begin = (px: number, py: number, pz: number, floorAt: FloorAt, rev = NaN) => {
    const x = columnOf(px), z = columnOf(pz);
    ground = floorAt;
    lastRev = rev; lastColumnX = x; lastColumnZ = z;
    ox = x - half; oz = z - half;
    head.fill(NONE);
    places = 0;
    wallFrom.length = wallInto.length = 0;
    for (const q of ring) q.length = 0; // one left half walked
    // Whatever headroom the player has: they are where they are.
    const h = floorAt(x + CENTRE, z + CENTRE, py, 0, Infinity);
    goal = h === null || !Number.isFinite(h) ? NONE : place(half * size + half, h, py);
    lastFloor = goal === NONE || h === null ? NaN : h;
    d = i = wall = empty = 0;
    done = goal === NONE;
    if (!done) reach(goal, NONE, 0);
  };
  const work = (most: number) => { flood(most); return done; };

  return {
    stands, begin, work,
    update(px, py, pz, floorAt, rev = NaN) {
      if (stands(px, py, pz, floorAt, rev)) return false;
      begin(px, py, pz, floorAt, rev);
      return work(Infinity);
    },
    step(x, z, feet) {
      const gx = columnOf(x) - ox, gz = columnOf(z) - oz;
      if (goal === NONE || gx < 0 || gx >= size || gz < 0 || gz >= size) return null;
      let at = NONE, off = feet === undefined ? UNREACHED : OTHER_FLOOR;
      for (let n = head[gz * size + gx]; n !== NONE; n = next[n]) {
        if (cost[n] === UNREACHED) continue;
        const by = feet === undefined ? cost[n] : Math.abs(floor[n] - feet);
        if (by < off) { off = by; at = n; }
      }
      if (at === NONE) return null;
      const to = column[at === goal ? goal : aimOf(at)];
      out.x = ox + (to % size) + CENTRE;
      out.z = oz + Math.floor(to / size) + CENTRE;
      out.open = cost[at] < WALL;
      out.dist = (cost[at] % WALL) / PER_METRE;
      return out;
    },
  };
}

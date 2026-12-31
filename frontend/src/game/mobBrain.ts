// mobBrain.ts: what every monster decides, fifteen times a second. Pure: the tick comes in as a message and the reply goes
// out as one (workers/ai.worker.js runs it off the main thread), and what a monster must remember it carries itself
// (game/mobStateSync.ts).
//
// A fight is taken in turns. A few monsters at a time may attack one player (`turns`); the others spread out round them
// and wait where their kind waits, so a crowd is a ring to be broken and not a pile to be swept. The one that has waited
// longest goes next. Every blow is a move of game/mobMoves.ts: a tell the player can read, a blow that goes where the
// tell said, and a rest in which the monster is open.
import { senseFor, archetypeFor, marching } from './mobArchetypes.ts';
import { clampMove, findLocalPath, CLIMBERS, gridOrigin, cellCentre } from './localPath.ts';
import { armsLength, kindOf, poolOf } from './mobMoves.ts';
import { AFFIX_STATS, kindFor, pounceOf } from './traits.ts';
import type { Kind, Move, Pool } from './mobMoves.ts';
import { DECOY, pickPrey } from './mobPrey.ts';
import type { Prey } from './mobPrey.ts';
import { dist3D, withinSense } from './mobSenses.ts';
import { steerGoalCell } from './mobSteering.ts';
import { rollWander } from './mobWander.ts';
import { dozes, hearsAt, isWaking, liesDown, restsAt, RISES_S, WAKES, WAKES_M, WAKING_MS } from './wildLife.ts';
import type { MindReply, MindTick, MobAttack, MobPayload } from './mobStateSync.ts';

/** A monster hunting wakes the ones this near it, metres. */
const ALERT_M = 12;
/** Two bodies nearer than this push each other apart, metres; and how hard, metres a second. */
const APART_M = 1.25;
const APART_MPS = 2.6;
/** The last part of a tell in which the aim no longer follows the player: that is when stepping aside works. */
const AIM_UNTIL = 0.66;
/** A swing lands on what is in front of it: the cosine of half its arc. */
const SWING_ARC = Math.cos(1.05);
/** Two tells never start together: at least this long apart, ms. */
const TELL_GAP: Readonly<Record<Pool, number>> = { melee: 260, swarm: 120, ranged: 420 };
/** How long a monster keeps the turn it took while it is still on its way in, ms. */
const CLOSE_MS = 2600;
/** A dash that meets nothing ends by then, ms. */
const DASH_MAX_MS = 1500;
/** Past this far off it runs, metres. */
const RUN_M = 6.5;
/** How long an archer whose arrow would have met a wall walks on toward the player. */
const FAR_WAY = 1.6;

/** The act of a monster that has a turn and is on its way in. */
const CLOSE = 'close';

/** A number in [0, 1) from a monster and a moment, the same whenever it is asked: no two browsers may roll differently. */
function chance(id: number | string, salt: number) {
  let h = typeof id === 'number' ? id | 0 : [...String(id)].reduce((s, c) => (Math.imul(s, 31) + c.charCodeAt(0)) | 0, 7);
  h = Math.imul(h ^ (salt | 0), 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

interface Mind {
  m: MobPayload;
  foe: Prey;
  dx: number; dy: number; dz: number;
  /** Across the ground, to the player. */
  flat: number;
  kind: Kind;
  up: number;
  held: boolean;
}

/** Who is attacking one player now. */
class Ring {
  readonly busy: Record<Pool, number> = { melee: 0, swarm: 0, ranged: 0 };
  readonly told: Record<Pool, number> = { melee: -Infinity, swarm: -Infinity, ranged: -Infinity };
  readonly most: Record<Pool, number>;
  readonly round: Mind[] = [];
  constructor(turns: number) { this.most = { melee: turns, swarm: turns, ranged: Math.max(1, turns - 1) }; }
  free(pool: Pool | null) { return !pool || this.busy[pool] < this.most[pool]; }
  quiet(pool: Pool | null, now: number) { return !pool || now - this.told[pool] >= TELL_GAP[pool]; }
}

const poolIn = (k: Mind): Pool | null => {
  const { act, actPhase } = k.m;
  if (!act || actPhase === 'rest') return null;
  if (act === CLOSE) return k.kind.pool;
  const move = k.kind.moves[act];
  return move ? poolOf(k.kind, move) : null;
};

function drop(m: MobPayload) {
  m.act = '';
  m.actPhase = '';
  m.windupUntil = 0;
  m.rushing = false;
}

function rest(m: MobPayload, move: Move, now: number) {
  if (move.again) m.tired = { ...m.tired, [m.act]: now + move.again };
  m.actPhase = 'rest';
  m.actAt = now;
  m.windupUntil = 0;
  m.rushing = false;
}

/** Where the player will be in `seconds`, by `lead` of their motion. */
const ahead = (foe: Prey, seconds: number, lead = 0) => ({ x: foe.x + (foe.vx || 0) * seconds * lead, z: foe.z + (foe.vz || 0) * seconds * lead });

export function think({ playerPos, players, now, shared = now, delta, mobs, wanderSeed = null, turns = 2, night = false }: MindTick): MindReply {
  const everyone: Prey[] = players?.length ? players : [{ id: 0, x: playerPos[0], y: playerPos[1], z: playerPos[2] }];
  const attacks: MobAttack[] = [];
  const asleep = new Set(mobs.filter((m) => dozes(m, shared / 1000, now, night)));

  for (const m of mobs) {
    if (m.passive || m.isAggro) continue;
    if (mobs.some((o) => !o.passive && o.isAggro && !o.siege && (o.x - m.x) ** 2 + (o.z - m.z) ** 2 < ALERT_M * ALERT_M)) m.isAggro = true;
  }

  const minds = mobs.map((m): Mind => {
    const foe: Prey = m.lure ? { id: DECOY, ...m.lure } : pickPrey(m, everyone);
    m.prey = foe.id;
    const dx = foe.x - m.x, dy = foe.y - m.y, dz = foe.z - m.z;
    const nature = archetypeFor(m.type);
    const { aggroRange, leashMult } = senseFor(nature, marching(m), m.routed), lay = asleep.has(m);
    const hears = lay ? Math.min(aggroRange, hearsAt(Math.hypot(foe.vx || 0, foe.vz || 0))) : aggroRange;
    // A tell is never carried from one fight into the next: it would land with nothing to read.
    const was = m.isAggro;
    if (foe.spared && !m.keeps) m.isAggro = false;
    else if (!m.passive && withinSense(dx, dy, dz, hears)) m.isAggro = true;
    else if (m.isAggro && dist3D(dx, dy, dz) > aggroRange * leashMult) m.isAggro = false;
    if (m.passive || !m.isAggro || !was) drop(m);
    if (lay && m.isAggro) { m.tired = { ...m.tired, [WAKES]: now + WAKING_MS }; m.readyAt = Math.max(m.readyAt, now + WAKING_MS); }
    const held = m.staggerUntil > now || m.slow === 0 || isWaking(m, now);
    if (held && m.act) { drop(m); m.readyAt = Math.max(m.readyAt, now + 250); }
    return { m, foe, dx, dy, dz, flat: Math.hypot(dx, dz), kind: kindFor(m.type, m.trait), up: nature.verticalReach, held };
  });

  const rings = new Map<number, Ring>();
  for (const k of minds) {
    if (!k.m.isAggro) continue;
    let ring = rings.get(k.foe.id);
    if (!ring) rings.set(k.foe.id, (ring = new Ring(k.foe.low ? Math.max(1, turns - 1) : turns)));
    ring.round.push(k);
    const pool = poolIn(k);
    if (!pool) continue;
    ring.busy[pool] += 1;
    if (k.m.actPhase === 'windup') ring.told[pool] = Math.max(ring.told[pool], k.m.actAt);
  }

  // Who has waited longest chooses first.
  for (const k of [...minds].sort((a, b) => a.m.lastAttackTime - b.m.lastAttackTime)) {
    const walk = new Walk(k, minds, delta);
    const ring = k.m.isAggro ? rings.get(k.foe.id) : null;
    if (k.held || k.m.still && !(k.m.act && k.m.act !== CLOSE && k.m.actPhase !== 'rest')) walk.stand();
    else if (ring) fight(k, ring, walk, now, attacks);
    else if (asleep.has(k.m)) walk.stand();
    else idle(k, walk, shared, delta, wanderSeed, night);
  }

  return {
    type: 'TICK_RESULT',
    now,
    attacks,
    updates: mobs.map(({ id, x, z, rotation, isAggro, isMoving, targetX, targetZ, lastAttackTime, windupUntil, moveTimer, wanderRoll, prey, act, actPhase, actAt, actX, actZ, actHit, readyAt, tired, windupMs, rushing }) => ({
      id, x, z, rotation, isAggro, isMoving, targetX, targetZ, lastAttackTime, windupUntil, moveTimer, wanderRoll, prey,
      act, actPhase, actAt, actX, actZ, actHit, readyAt, tired, windupMs, rushing,
    })),
  };
}

/** One monster's feet this tick. */
class Walk {
  private readonly k: Mind;
  private readonly others: Mind[];
  private readonly delta: number;
  constructor(k: Mind, others: Mind[], delta: number) {
    this.k = k;
    this.others = others;
    this.delta = delta;
  }

  stand() { this.k.m.isMoving = false; }

  /** Turn to a point, at once: the drawing eases it. */
  face(x: number, z: number) {
    const { m } = this.k;
    if (Math.hypot(x - m.x, z - m.z) > 0.05) m.rotation = Math.atan2(x - m.x, z - m.z);
  }

  /** Toward (x, z) at `mps`, round what is in the way, apart from the others. */
  to(x: number, z: number, mps: number, look = true) {
    const { m } = this.k;
    m.targetX = x;
    m.targetZ = z;
    const grid = m.heightGrid?.length === 81 ? m.heightGrid : null;
    let tx = x, tz = z;
    if (grid) {
      const goal = steerGoalCell(x, z, m.x, m.z);
      const path = findLocalPath(grid, 4, 4, goal.gx, goal.gz);
      if (path && path.length > 1) { tx = cellCentre(path[1][0], gridOrigin(m.x)); tz = cellCentre(path[1][1], gridOrigin(m.z)); }
    }
    this.step(tx, tz, mps, look);
  }

  /** To the player by the shortest way there is, however long (game/chaseField.ts), and to them straight once it is short. */
  toFoe(mps: number) {
    const { m, foe } = this.k;
    if (m.way === null || (m.way < 1.6 && m.open)) { this.to(foe.x, foe.z, mps); return; }
    m.targetX = foe.x;
    m.targetZ = foe.z;
    this.step(m.wayX, m.wayZ, mps, true);
  }

  private step(tx: number, tz: number, mps: number, look: boolean) {
    const { m } = this.k;
    const dx = tx - m.x, dz = tz - m.z;
    const far = Math.hypot(dx, dz);
    if (far < 0.12) { this.stand(); return; }
    m.isMoving = true;
    const go = Math.min(mps * this.delta, far);
    let px = (dx / far) * go, pz = (dz / far) * go;
    for (const o of this.others) {
      if (o === this.k || o.m.passive !== m.passive) continue;
      const ox = m.x - o.m.x, oz = m.z - o.m.z;
      const d = Math.hypot(ox, oz);
      if (d >= APART_M || Math.abs(o.m.y - m.y) > 2) continue;
      const push = (1 - d / APART_M) * APART_MPS * this.delta;
      // Two on one spot part by who they are, not by a direction neither has.
      const a = d > 1e-3 ? Math.atan2(oz, ox) : chance(m.id, 11) * Math.PI * 2;
      px += Math.cos(a) * push;
      pz += Math.sin(a) * push;
    }
    const got = this.shift(px, pz);
    if (got < 0.25 * go) this.stand();
    if (look) this.face(tx, tz);
  }

  /** Move by (px, pz) as far as the walls let it; how far that was. */
  shift(px: number, pz: number) {
    const { m } = this.k;
    const fromX = m.x, fromZ = m.z;
    if (m.heightGrid?.length === 81) {
      const r = clampMove(m.heightGrid, m.x, m.z, m.x + px, m.z + pz, CLIMBERS.has(m.type));
      m.x = r.x;
      m.z = r.z;
    } else {
      m.x += px;
      m.z += pz;
    }
    return Math.hypot(m.x - fromX, m.z - fromZ);
  }

  get seconds() { return this.delta; }
}

/** With nobody to fight: to where the night sent it, or for a stroll. */
function idle({ m, flat }: Mind, walk: Walk, shared: number, delta: number, wanderSeed: MindTick['wanderSeed'], night: boolean) {
  m.moveTimer -= delta;
  if (m.marchX != null && m.marchZ != null) {
    // A hunter not yet in sight of its player comes at a run; the ones bound for the fire walk to it.
    walk.to(m.marchX, m.marchZ, m.speed * (m.hunts ? kindOf(m.type).run * 0.8 : 1));
    return;
  }
  // Asleep, and then a moment to get up in.
  if (m.passive && liesDown(m.type) && flat > WAKES_M && restsAt(m.id, shared / 1000, night)) {
    m.isMoving = false;
    m.moveTimer = Math.max(m.moveTimer, RISES_S);
    walk.stand();
    return;
  }
  if (m.moveTimer <= 0) Object.assign(m, rollWander({ id: m.id, x: m.x, z: m.z, wanderRoll: m.wanderRoll, wanderSeed }));
  if (m.isMoving) walk.to(m.targetX, m.targetZ, m.speed);
}

function fight(k: Mind, ring: Ring, walk: Walk, now: number, attacks: MobAttack[]) {
  const { m, kind } = k;
  const move = m.act && m.act !== CLOSE ? kind.moves[m.act] : null;
  if (move) { perform(k, move, ring, walk, now, attacks); return; }

  // One that leaps at whoever holds a blow back does it there and then, whoever's turn it is.
  if (m.trait === 'pounce' && foeHolds(k, now)) { begin(k, pounceOf(m.type), ring, walk, now, attacks, 0.9); return; }
  if (now >= m.readyAt) {
    const next = choose(k, ring, now);
    if (next) { begin(k, next, ring, walk, now, attacks); return; }
    const pool = kind.pool;
    if (pool !== 'ranged') {
      if (m.act !== CLOSE && ring.free(pool) && inwards(k, now)) {
        ring.busy[pool] += 1;
        m.act = CLOSE;
        m.actPhase = '';
        m.actAt = now;
      }
      if (m.act === CLOSE) {
        if (now - m.actAt < CLOSE_MS) {
          if (k.flat < standsAt(k) && !m.walled) { walk.stand(); walk.face(k.foe.x, k.foe.z); } else walk.toFoe(paceOf(k));
          return;
        }
        // It could not get there: let another try.
        drop(m);
        ring.busy[pool] -= 1;
        m.readyAt = now + 700;
      }
    }
  }
  wait(k, ring, walk, now);
}

/** Whether its foe stands there with a great blow held back, near enough to be leapt at, and it is not still resting from the last time. */
const foeHolds = ({ m, foe, flat, dy, kind }: Mind, now: number) => {
  const name = pounceOf(m.type), move = kind.moves[name];
  return !!foe.holds && !tiredOf(m, name, now) && now >= m.readyAt - 600 && flat >= move.from && flat <= move.to && !m.walled && Math.abs(dy) < 5;
};
const paceOf = (k: Mind) => k.m.speed * (k.flat > RUN_M ? k.kind.run : k.kind.near);
/** How near it comes: both bodies are to be seen, so as far off as its shortest arm still lands from; or what a body too wide for that needs. */
const standsAt = (k: Mind) => k.m.standoff || armsLength(k.kind);
const tiredOf = (m: MobPayload, name: string, now: number) => now < (m.tired[name] ?? 0);
/** Whether coming closer would give it something to do: all of its moves but the ones it is tired of. */
const inwards = (k: Mind, now: number) => Object.entries(k.kind.moves).some(([name, v]) => v.how !== 'hop' && v.to < k.flat && !tiredOf(k.m, name, now));

/** The move it makes now, or null: one whose distance is right, that it is not tired of, with a turn free for it. */
function choose(k: Mind, ring: Ring, now: number): string | null {
  const { m, kind, flat, dy } = k;
  let sum = 0;
  const open: [string, number][] = [];
  for (const [name, v] of Object.entries(kind.moves)) {
    if (flat < v.from || flat > v.to + longer(m, v) || tiredOf(m, name, now)) continue;
    const far = v.how === 'shoot' || v.how === 'lob';
    if (!far && Math.abs(dy) > (v.lift ? Math.max(k.up, 5) : k.up)) continue;
    if (far && m.blind) continue;
    // Arms, teeth and a body thrown reach nobody through a wall.
    if (!far && m.walled && v.how !== 'hop') continue;
    // Nothing throws itself at a player it would have to go round a wall to reach.
    if (v.how === 'dash' && m.way !== null && (!m.open || m.way > flat * FAR_WAY + 2)) continue;
    const pool = poolOf(kind, v);
    // One on its way in already has its turn.
    const has = m.act === CLOSE && pool === kind.pool;
    if ((!has && !ring.free(pool)) || !ring.quiet(pool, now)) continue;
    open.push([name, v.weight ?? 1]);
    sum += v.weight ?? 1;
  }
  let at = chance(m.id, m.lastAttackTime + (m.readyAt | 0)) * sum;
  for (const [name, w] of open) if ((at -= w) < 0) return name;
  return null;
}

function begin(k: Mind, name: string, ring: Ring, walk: Walk, now: number, attacks: MobAttack[], quick = 1) {
  const { m, kind, foe } = k;
  const move = kind.moves[name];
  const pool = poolOf(kind, move);
  if (m.act === CLOSE) ring.busy[kind.pool] -= 1;
  if (pool) { ring.busy[pool] += 1; ring.told[pool] = now; }
  // No two tells are quite alike, and a leader now and then holds the blow a moment longer than it seemed to mean.
  const luck = chance(m.id, now | 0);
  const slow = m.leader && luck > 0.68 && !move.lane ? 1.5 : 0.92 + luck * 0.2;
  m.act = name;
  m.actPhase = 'windup';
  m.actAt = now;
  m.actHit = false;
  m.windupMs = Math.round(Math.min(1000, move.windup * slow * quick * (m.quick ? AFFIX_STATS.quick.windup : 1)));
  m.windupUntil = now + m.windupMs;
  aim(k, move, now);
  walk.stand();
  walk.face(foe.x, foe.z);
  const from: [number, number, number] = [m.x, m.y, m.z];
  const say = { id: m.id, prey: foe.id, position: from, damage: 0, warnMs: m.windupMs };
  if (move.how === 'slam') attacks.push({ ...say, type: 'slam', damage: blow(m, move), r: reachOf(m, move), at: [m.x, m.z] });
  if (move.lane) attacks.push({ ...say, type: 'line', r: move.reach, at: [m.actX, m.actZ] });
}

/** How much further than its kind this one strikes at arm's length: a mission's giant has a giant's arms. */
const longer = (m: MobPayload, move: Move) => (move.how === 'swing' || move.how === 'slam' ? Math.max(0, m.reach - (move.reach ?? 2.5)) : 0);
const reachOf = (m: MobPayload, move: Move) => (move.reach ?? 2.5) + longer(m, move);

const blow = (m: MobPayload, move: Move) => Math.round(m.damage * (move.hurt ?? 1));

/** Point the move at the player where they will be when it gets there: past them for a dash, away from them for a hop. */
function aim(k: Mind, move: Move, now: number) {
  const { m, foe } = k;
  const flight = move.how === 'lob' ? (move.air ?? 900) / 1000 : k.flat / (move.speed || 17);
  const at = ahead(foe, flight + Math.max(0, m.windupUntil - now) / 1000, move.lead);
  if (move.how !== 'dash' && move.how !== 'hop') { m.actX = at.x; m.actZ = at.z; return; }
  const dx = at.x - m.x, dz = at.z - m.z;
  const d = Math.hypot(dx, dz) || 1;
  const go = move.how === 'hop' ? -(move.past ?? 5) : Math.min(d, move.to) + (move.past ?? 0);
  // A hop goes a little to one side, so a chase after an archer is never a straight line.
  const turn = move.how === 'hop' ? (chance(m.id, m.actAt | 0) - 0.5) * 1.6 : 0;
  const c = Math.cos(turn), s = Math.sin(turn);
  m.actX = m.x + ((dx * c - dz * s) / d) * go;
  m.actZ = m.z + ((dx * s + dz * c) / d) * go;
}

function perform(k: Mind, move: Move, ring: Ring, walk: Walk, now: number, attacks: MobAttack[]) {
  const { m, kind, foe } = k;
  const t = now - m.actAt;

  if (m.actPhase === 'windup') {
    walk.stand();
    if (!move.lane && t < AIM_UNTIL * m.windupMs) aim(k, move, now);
    if (move.how === 'hop') walk.face(foe.x, foe.z);
    else if (move.how !== 'slam') walk.face(m.actX, m.actZ);
    if (now < m.windupUntil) return;
    m.windupUntil = 0;
    m.lastAttackTime = now;
    const said = { id: m.id, prey: foe.id, position: [m.x, m.y, m.z] as [number, number, number], damage: blow(m, move) };
    if (move.how === 'dash' || move.how === 'hop') {
      m.actPhase = 'go';
      m.actAt = now;
      m.rushing = true;
      const ms = (Math.hypot(m.actX - m.x, m.actZ - m.z) / (move.speed || 12)) * 1000;
      if (move.lift) attacks.push({ ...said, damage: 0, type: 'leap', lift: move.lift, ms });
      return;
    }
    if (move.how === 'swing' && lands(k, move)) attacks.push({ ...said, type: 'melee' });
    if (move.how === 'shoot') attacks.push({ ...said, type: 'projectile', at: [m.actX, m.actZ] });
    if (move.how === 'lob') attacks.push({ ...said, type: 'lob', at: [m.actX, m.actZ], r: move.reach, warnMs: move.air ?? 900, ttlMs: move.burnMs });
    const [next, often] = move.then ?? ['', 0];
    if (next && chance(m.id, (now | 0) + 5) < often && k.flat <= kind.moves[next].to + longer(m, kind.moves[next]) + 0.5) {
      const pool = poolOf(kind, move);
      if (pool) ring.busy[pool] -= 1;
      begin(k, next, ring, walk, now, attacks, 0.66);
      return;
    }
    rest(m, move, now);
    return;
  }

  if (m.actPhase === 'go') {
    const dx = m.actX - m.x, dz = m.actZ - m.z;
    const left = Math.hypot(dx, dz);
    const step = Math.min(left, (move.speed || 12) * m.slow * walk.seconds);
    const fromX = m.x, fromZ = m.z;
    const got = left > 1e-3 ? walk.shift((dx / left) * step, (dz / left) * step) : 0;
    m.isMoving = true;
    if (move.how === 'dash') {
      walk.face(m.actX, m.actZ);
      if (!m.actHit && !m.walled && passes(fromX, fromZ, m.x, m.z, foe) <= (move.reach ?? 1.1) && Math.abs(k.dy) <= k.up + 0.6) {
        m.actHit = true;
        attacks.push({ id: m.id, prey: foe.id, position: [m.x, m.y, m.z], damage: blow(m, move), type: 'melee' });
      }
    }
    if (left - step < 0.1 || got < 0.4 * step || t > DASH_MAX_MS) rest(m, move, now);
    return;
  }

  // Open: it stands and gets its breath.
  walk.stand();
  if (t < move.rest) return;
  drop(m);
  m.readyAt = now + move.cool * (0.75 + chance(m.id, now | 0) * 0.6);
}

/** Whether a swing that comes down now meets the player: near enough, in front, and no wall between. */
function lands({ m, dx, dy, dz, flat, up }: Mind, move: Move) {
  if (m.walled || flat > reachOf(m, move) || Math.abs(dy) > up) return false;
  return flat < 0.6 || (dx * Math.sin(m.rotation) + dz * Math.cos(m.rotation)) / flat >= SWING_ARC;
}

/** How near the way from a to b comes to `p`, across the ground. */
function passes(ax: number, az: number, bx: number, bz: number, p: Prey) {
  const x = bx - ax, z = bz - az;
  const n = x * x + z * z;
  const u = n > 0 ? Math.min(1, Math.max(0, ((p.x - ax) * x + (p.z - az) * z) / n)) : 0;
  return Math.hypot(p.x - ax - x * u, p.z - az - z * u);
}

/** Between moves: on the ring its kind keeps, spread out from the others on it, going slowly round. */
function wait(k: Mind, ring: Ring, walk: Walk, now: number) {
  const { m, foe, kind, flat } = k;
  const hold = Math.max(kind.hold * (0.88 + chance(m.id, 3) * 0.24), standsAt(k) + 0.4);
  // Too far, or with a wall between: come by the way there is.
  if (flat > hold + 2.5 || m.blind || m.walled || (m.way !== null && (!m.open || m.way > flat * FAR_WAY + 2))) {
    walk.toFoe(paceOf(k));
    return;
  }
  const at = Math.atan2(m.z - foe.z, m.x - foe.x);
  let turn = chance(m.id, Math.floor(now / 3800)) < 0.5 ? -kind.sway : kind.sway;
  for (const o of ring.round) {
    if (o === k || o.flat > 11) continue;
    let off = at - Math.atan2(o.m.z - foe.z, o.m.x - foe.x);
    off = Math.atan2(Math.sin(off), Math.cos(off));
    if (Math.abs(off) < 1.1) turn += (off === 0 ? chance(m.id, 9) - 0.5 : Math.sign(off)) * (1.1 - Math.abs(off)) * 1.5;
  }
  const a = at + Math.max(-0.6, Math.min(0.6, turn * 0.5));
  const x = foe.x + Math.cos(a) * hold, z = foe.z + Math.sin(a) * hold;
  if (Math.hypot(x - m.x, z - m.z) < 0.35) walk.stand();
  else walk.to(x, z, m.speed * kind.near, false);
  walk.face(foe.x, foe.z);
}

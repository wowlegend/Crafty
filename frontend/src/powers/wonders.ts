// wonders.ts: what each wonder in the weapon in hand does (game/wonders.ts says where each is found and what a weapon holds). Each answers what a rune answers
// and is made of the same few things: whom a blow met, a place on the ground, a body thrown. None is a number: each is something a player sees happen
// and can set up. What they leave standing is `left`, drawn by fx/solids.ts.
import type { Mob } from '../ecs/entity.ts';
import { spillPurse } from '../drops/spill.ts';
import { deeds as feet } from '../game/playerDeeds.ts';
import { bodyRadius, slideMob } from '../game/mobSlide.ts';
import { isMighty } from '../game/eliteRank.ts';
import { WONDER_MOST, type Wonder } from '../game/wonders.ts';
import { worldNow } from '../game/worldClock.ts';
import { act, onAct, worldHears } from '../net/role.ts';
import { isInt } from '../net/messages.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { fling, hang, heightOf } from './bodies.ts';
import { carried, carryTo } from './carry.ts';
import { breakIt, inOpen, lightUp, mayStrike, nearest, world } from './deeds.ts';
import { eye } from './eye.ts';
import { S, ahead, flat, me, onFloor, shake, wave, type Blow, type Deed } from './runes/kit.ts';
import { swingGreat } from './runes/steel.ts';
import { aimed } from './spells.ts';
import { aside, flights, later, lay, middle, show, type Mirrored } from './stage.ts';
import { NOTE } from './notes.ts';
import { bites, goesOff, pounds, slash, sound } from './weight.ts';

/** What a wonder leaves for a while: a blade out of the ground, a bubble round a body, a bomb on one, a wave on its way. */
export const LEFTS = ['blade', 'bubble', 'bomb', 'wave'] as const;
export interface Left extends Point, Mirrored { kind: (typeof LEFTS)[number]; /** The way it goes, of a wave, and where it is to be next. */ dx?: number; dz?: number; to?: Point; from: number; until: number; seed: number; size: number; on?: Mob }
export const left: Left[] = [];
const MOST_LEFT = 60;
/** How fast a wave runs: a step of so many metres each so many ms. */
const WAVE_STEP_M = 1.15, WAVE_STEP_MS = 62, WAVE_MPS = WAVE_STEP_M * 1000 / WAVE_STEP_MS;
function leave(kind: Left['kind'], at: Point, ms: number, size: number, on?: Mob) {
  const now = worldNow(), it: Left = { kind, x: at.x, y: at.y, z: at.z, from: now, until: now + ms, seed: Math.random(), size, on };
  if (left.length >= MOST_LEFT) left.shift();
  left.push(it);
  return it;
}
/** One frame: what is over goes, and what is on a body goes with it. */
export function stepLeft(dt: number) {
  const now = worldNow();
  for (let i = left.length - 1; i >= 0; i--) {
    const l = left[i];
    // A friend's wave runs here by itself.
    if (l.theirs !== undefined && l.kind === 'wave') l.to = onFloor({ x: l.x + l.dx! * WAVE_MPS / 14, y: l.y + 0.6, z: l.z + l.dz! * WAVE_MPS / 14 });
    if (now > l.until || (l.on?.dyingUntil && l.kind === 'bubble')) { left.splice(i, 1); continue; }
    if (l.to) { const k = 1 - Math.exp(-dt * 14); l.x += (l.to.x - l.x) * k; l.y += (l.to.y - l.y) * k; l.z += (l.to.z - l.z) * k; }
    if (l.on) { const p = l.on.position; l.x = p.x; l.y = p.y - 0.5 + heightOf(l.on) * (l.kind === 'bomb' ? 1.02 : 0.5); l.z = p.z; }
  }
}
export function clearLeft() { left.length = 0; }

const low = (e: Mob): Point => ({ x: e.position.x, y: e.position.y - 0.45, z: e.position.z });
const mid = (e: Mob) => middle(e, heightOf(e));
const over = (p: Point, up: number): Point => ({ x: p.x, y: p.y + up, z: p.z });
const lives = (e: Mob) => !e.dyingUntil && e.health > 0;
const hurt = (e: Mob, worth: number, more: Partial<Parameters<typeof world.hurt>[2]> = {}) => world.hurt(e, world.blow('player') * worth, { el: null, by: 'player', ...more });

/** What answers the string's last blow, or a great one: where it met the first, whom it met, and which it was. `air`: it answers one that met nobody too. */
function after(which: 'last' | 'great', does: (at: Point, all: Mob[], b: Blow, n: number) => void, air = false): Deed {
  let all: Mob[] = [];
  const is = (b: Blow) => (which === 'great' ? b.heavy : b.finisher && !b.heavy);
  return {
    met(e, _way, b) { if (is(b)) all.push(e); },
    done(b, landed, n) {
      const met = all, p = me();
      all = [];
      if (is(b) && (landed || air) && p) does(met.length ? low(met[0]) : ahead(p, b.dir, 2.6), met, b, n);
    },
    clear() { all = []; },
  };
}

/** A light falls out of the sky onto `e`, or where they were, and lands `ms` later. */
function falls(e: Mob, ms: number, lands: (at: Point) => void) {
  const to = low(e), v = 34, up = (v * ms) / 1000, side = Math.random() * Math.PI * 2, lean = 0.22;
  flights.push({ kind: 'spear', el: 'gold', x: to.x + Math.cos(side) * up * lean, y: to.y + up, z: to.z + Math.sin(side) * up * lean, vx: -Math.cos(side) * v * lean, vy: -v, vz: -Math.sin(side) * v * lean,
    born: worldNow(), life: ms, r: 0.3, hit: new Set([e.id]), worth: 0, by: 'player', size: 1.5 });
  later(ms, () => lands(onFloor(lives(e) ? low(e) : to)));
}

// ---- the string's last blow
const moonfall = after('last', (_at, all, _b, n) => {
  const p = me(), e = all[0] ?? (p && nearest(p, 6)[0]);
  if (!e) return;
  falls(e, 430, (at) => {
    show('flash', 'gold', over(at, 0.8), 170, 2.4);
    show('ring', 'gold', at, 620, 3.4 + 0.6 * n);
    show('burst', 'gold', over(at, 0.4), 480, 2.2 + 0.4 * n);
    goesOff('gold', 1 + 0.4 * n, at);
    pounds(at, 4);
    wave(at, 2.8 + 0.6 * n, 0.8 + 0.3 * n, null, { force: 4, toss: 1.6, stagger: 700 });
  });
});

const skyhook = after('last', (_at, all, b, n) => {
  const up = all.filter((e) => lives(e) && hang(e, 760, 'player', true, 5 + n)).slice(0, 2 + n);
  if (!up.length) return;
  for (const e of up) show('ring', 'gold', low(e), 420, 1.6);
  sound('hookShot', up[0].position, 1.3, 30);
  later(720, () => up.forEach((e, i) => {
    if (!lives(e)) return;
    const to = nearest(e.position, 11, e, 12).find((o) => !up.includes(o));
    fling(e, to ? { x: to.position.x - e.position.x, z: to.position.z - e.position.z, y: -0.75 } : { x: b.dir.x + (i - 1) * 0.3, z: b.dir.z, y: -0.75 }, 'player', 1.1 + 0.2 * n);
    show('burst', 'gold', mid(e), 260, 1.1);
    sound('hurl', e.position, 1.4, 30);
  }));
});

const EVERY_ARM_MS = 1800;
let armed = -Infinity;
const longarm: Deed = {
  down(b, n) {
    if (!b.finisher || b.heavy || worldNow() < armed) return;
    armed = worldNow() + EVERY_ARM_MS;
    swingGreat('gold', n, 0.55);
  },
  clear() { armed = -Infinity; },
};

const CLOUD_M = 3.7;
const clouds: { e: Mob; at: Point; until: number; next: number; n: number }[] = [];
const thunderhead: Deed = {
  ...after('last', (_at, all, _b, n) => {
    const e = all.find(lives), now = worldNow();
    if (!e) return;
    const same = clouds.find((c) => c.e === e);
    if (same) { same.until = now + 3000 + 600 * n; return; }
    if (clouds.length >= 2 + n) clouds.shift();
    clouds.push({ e, at: over(low(e), CLOUD_M), until: now + 3000 + 600 * n, next: now + 420, n });
    show('steam', 'dust', over(low(e), CLOUD_M - 0.4), 3000, 1.2);
    sound('thunder', e.position, 1.6, 40);
  }),
  step(dt) {
    const now = worldNow();
    for (let i = clouds.length - 1; i >= 0; i--) {
      const c = clouds[i];
      // The one it was over has fallen: it goes to the next.
      if (!lives(c.e)) { const next = nearest(c.at, 9, c.e, 12)[0]; if (next) c.e = next; else c.until = 0; }
      if (now > c.until) { clouds.splice(i, 1); continue; }
      const to = over(low(c.e), CLOUD_M), k = 1 - Math.exp(-dt * 3);
      c.at.x += (to.x - c.at.x) * k; c.at.y += (to.y - c.at.y) * k; c.at.z += (to.z - c.at.z) * k;
      if (now < c.next) continue;
      c.next = now + 640;
      show('steam', 'dust', over(c.at, -0.4), 1200, 1.1);
      const all = [c.e, ...nearest(low(c.e), 2.6 + 0.4 * c.n, c.e)].slice(0, 1 + c.n);
      for (const e of all) { show('bolt', 'storm', { ...c.at }, 240, 0.8, mid(e)); hurt(e, 0.3 + 0.08 * c.n, { el: 'storm', force: 1, stagger: 260 }); lightUp(e, 'storm', 'player', 0.5); }
      sound('zap', c.at, 0.9, 35);
    }
  },
  clear() { clouds.length = 0; },
};

// The chained: what one takes, the others feel.
export const chain: { all: Mob[]; until: number; next: number; n: number } = { all: [], until: 0, next: 0, n: 1 };
let feels = false;
const ties = after('last', (at, all, _b, n) => {
  const now = worldNow(), near = nearest(at, 6 + n, undefined, 4).filter((e) => !all.includes(e));
  const them = [...all.filter(lives), ...near].slice(0, 2 + n);
  if (them.length < 2) return;
  Object.assign(chain, { all: them, until: now + 4200 + 900 * n, next: 0, n });
  for (const e of them) show('burst', 'gold', mid(e), 260, 0.9);
  sound('clang', at, 0.7, 30);
});
const shackle: Deed = {
  met(e, way, b, n) {
    ties.met!(e, way, b, n);
    if (feels || worldNow() > chain.until || !chain.all.includes(e)) return;
    feels = true;
    for (const o of chain.all) if (o !== e && lives(o)) { hurt(o, (b.heavy ? 0.9 : 0.35) + 0.08 * n, { force: 1, stagger: 250 }); show('burst', 'gold', mid(o), 200, 0.6); }
    feels = false;
  },
  done(b, landed, n) { ties.done!(b, landed, n); },
  step() {
    const now = worldNow();
    if (now > chain.until || now < chain.next) return;
    chain.next = now + 260;
    chain.all = chain.all.filter(lives);
    if (chain.all.length < 2) { chain.until = 0; return; }
    // Nobody in it gets far from the rest.
    const [first] = chain.all;
    for (const e of chain.all) { const x = first.position.x - e.position.x, z = first.position.z - e.position.z, d = Math.hypot(x, z); if (e !== first && d > 4) slideMob(e, x, z, Math.min(1.2, d - 4), now); }
  },
  clear() { ties.clear!(); chain.until = 0; chain.all = []; },
};

// ---- a great blow
const riptide = after('great', (_at, _all, b, n) => {
  const p = me();
  if (!p) return;
  const dir = { x: b.dir.x, z: b.dir.z }, met = new Set<Mob>(), far = 8 + 2 * n;
  const crest = Object.assign(leave('wave', ahead(p, b.dir, 1.2), far * 54 + 260, 1), { dx: dir.x, dz: dir.z });
  sound('splash', p, 0.6, 45);
  shake(0.9);
  for (let m = 1.5, i = 0; m <= far; m += WAVE_STEP_M, i++) {
    const at = ahead(p, b.dir, m, true);
    if (!at) { later(i * WAVE_STEP_MS, () => { crest.until = Math.min(crest.until, worldNow() + 160); }); break; }
    later(i * WAVE_STEP_MS, () => {
      crest.to = at;
      for (const side of [-1.6, 1.6]) show('splash', 'water', { x: at.x - dir.z * side, y: at.y, z: at.z + dir.x * side }, 520, 1.5);
      if (i % 2 === 0) show('ring', 'water', at, 520, 2.2);
      for (const e of nearest(at, 2.1, undefined, 2.5, mayStrike)) {
        if (!isMighty(e)) slideMob(e, dir.x, dir.z, 1.5, worldNow(), 0.35);
        if (met.has(e)) continue;
        met.add(e);
        hurt(e, 0.7 + 0.25 * n, { el: 'water', force: 1, stagger: 900 });
        lightUp(e, 'water');
      }
    });
  }
}, true);

const bellringer = after('great', (_at, _all, b, n) => {
  const p = me();
  if (!p) return;
  const at = ahead(p, b.dir, 1.6);
  for (let i = 0; i < 3; i++) later(i * 420, () => {
    const r = 3 + i * 2 + 0.4 * n;
    show('ring', 'gold', at, 640, r);
    show('burst', 'gold', over(at, 0.3), 260, 0.7);
    sound('greatBell', at, 1.5 - 0.14 * i, 55);
    wave(at, r, 0.42 + 0.14 * n, null, { force: 2.5, toss: 0.4, stagger: 700 });
    shake(0.5);
  });
}, true);

const dragonbreath = after('great', (_at, _all, b, n) => {
  const p = me();
  if (!p) return;
  const from = { x: p.x + b.dir.x * 0.8, y: p.y + 0.35, z: p.z + b.dir.z * 0.8 }, far = 6.5 + n, d = b.dir;
  sound('dragonBreath', p, 1.25, 45);
  shake(1.1);
  for (let i = 0; i < 6; i++) later(i * 85, () => {
    const m = 1.4 + (far - 1.4) * (i / 5), wide = 0.5 + m * 0.3;
    for (const k of [-1, 0, 1]) show('burst', 'fire', { x: from.x + d.x * m - d.z * k * wide, y: from.y - 0.35 * (m / far), z: from.z + d.z * m + d.x * k * wide }, 380, 0.9 + 0.12 * m);
    if (i > 1) lay('fire', ahead(p, d, m), 1.1 + 0.15 * m, 2600, 'player');
    for (const e of inOpen(p, m + 1.2, 4)) {
      const x = e.position.x - p.x, z = e.position.z - p.z, off = Math.hypot(x, z) || 1;
      if ((x * d.x + z * d.z) / off < 0.8 && off > 1.8) continue;
      hurt(e, 0.2 + 0.06 * n, { el: 'fire', quiet: true });
      lightUp(e, 'fire', 'player', 0.5);
    }
  });
}, true);

const small = new Set<Mob>();
function growsBack(e: Mob) { small.delete(e); delete e.smallUntil; }
/** `e` is small for `ms`, on this page: each friend's makes it so for itself (mirror.ts), and it hits as hard as it is large wherever it is led from. */
export function makeSmall(e: Mob, ms: number): boolean {
  if (!lives(e) || isMighty(e) || e.missionBoss || e.elite || e.missionSize || e.smallUntil) return false;
  small.add(e);
  e.smallUntil = worldNow() + ms;
  return true;
}
/** One frame, whoever wears what: a friend may have made one small. */
export function stepSmall() { const now = worldNow(); for (const e of small) if (now > (e.smallUntil ?? 0) || !lives(e)) growsBack(e); }
const shrinks = after('great', (_at, all, _b, n) => {
  const ms = 5000 + 2000 * n;
  for (const e of all) {
    if (!makeSmall(e, ms)) continue;
    aside(() => [NOTE.small, Number(e.id) || 0, ms / 100]);
    show('burst', 'gold', mid(e), 320, 1.5); show('ring', 'gold', low(e), 420, 1.3);
    sound('rune', e.position, 2.1, 26);
  }
});
const smallwonder: Deed = {
  ...shrinks,
  // One that small is over with a kick.
  met(e, way, b, n) { shrinks.met!(e, way, b, n); if (small.has(e) && lives(e)) { hurt(e, 1.4 + 0.3 * n, { force: 5, toss: 2.4 }); show('burst', 'gold', mid(e), 240, 0.9); } },
  clear() { shrinks.clear!(); for (const e of [...small]) growsBack(e); },
};

const bombs = new Map<Mob, { it: Left; n: number; tick: number }>();
const bombed = after('great', (_at, all, _b, n) => {
  for (const e of all.filter((o) => lives(o) && !bombs.has(o)).slice(0, n)) {
    bombs.set(e, { it: leave('bomb', mid(e), 1700, 1, e), n, tick: 0 });
    sound('ignite', e.position, 1.8, 24);
  }
});
const tickingbomb: Deed = {
  ...bombed,
  step() {
    const now = worldNow();
    for (const [e, b] of bombs) {
      const gone = !lives(e), at = gone ? { x: b.it.x, y: b.it.y, z: b.it.z } : mid(e);
      if (now < b.it.until && !gone) {
        if (now > b.tick) { b.tick = now + 90 + (b.it.until - now) * 0.18; show('motes', 'fire', over(at, 0.3), 260, 0.35); sound('rune', at, 2.4, 16); }
        continue;
      }
      bombs.delete(e);
      b.it.until = 0;
      const down = onFloor(at), r = 3.2 + 0.6 * b.n;
      show('flash', 'fire', at, 180, r * 0.7);
      show('ring', 'fire', down, 560, r);
      show('burst', 'fire', at, 620, r * 0.8);
      goesOff('fire', 2, at);
      wave(down, r, 1.3 + 0.4 * b.n, 'fire', { force: 5, toss: 2, stagger: 800 });
    }
  },
  clear() { bombed.clear!(); for (const b of bombs.values()) b.it.until = 0; bombs.clear(); },
};

const broadside = after('great', (_at, _all, b, n) => {
  const p = me();
  if (!p) return;
  const foes = nearest(ahead(p, b.dir, 6), 9, undefined, 6), shots = 3 + n;
  sound('thunder', p, 0.9, 60);
  for (let i = 0; i < shots; i++) later(260 + i * 170, () => {
    const e = foes.filter(lives)[i % Math.max(1, foes.length)], line = ahead(p, b.dir, 4 + i * 1.8), to = e ? onFloor(low(e)) : line, ms = 420, v = 30;
    flights.push({ kind: 'rock', el: 'dust', x: to.x + b.dir.z * 7, y: to.y + v * ms / 1000, z: to.z - b.dir.x * 7, vx: -b.dir.z * 7000 / ms, vy: -v, vz: b.dir.x * 7000 / ms, born: worldNow(), life: ms, r: 0.3, hit: new Set(e ? [e.id] : []), worth: 0, by: 'player', size: 0.55 });
    sound('slam', p, 0.7, 60);
    later(ms, () => {
      show('burst', 'fire', over(to, 0.4), 460, 2.1); show('burst', 'dust', to, 420, 2.2); show('ring', 'dust', to, 460, 2.8);
      goesOff('fire', 1, to);
      wave(to, 2.4 + 0.2 * n, 0.75 + 0.2 * n, null, { force: 4, toss: 1.6, stagger: 700 });
    });
  });
}, true);

// ---- a kill
const GARDEN_MS = 4200, GARDEN_M = 2;
const gardens: { at: Point; until: number; next: number; n: number }[] = [];
const irongarden: Deed = {
  killed(e, n) {
    const at = onFloor(low(e)), now = worldNow();
    if (gardens.length >= 4) gardens.shift();
    gardens.push({ at, until: now + GARDEN_MS, next: now + 200, n });
    for (let i = 0; i < 4 + n; i++) { const a = (i / (4 + n)) * Math.PI * 2 + e.id, r = i % 2 ? 1.5 : 0.7; leave('blade', onFloor({ x: at.x + Math.cos(a) * r, y: at.y + 0.4, z: at.z + Math.sin(a) * r }), GARDEN_MS, 0.95 + 0.35 * ((i * 7) % 3)); }
    show('ring', 'steel', at, 420, GARDEN_M);
    sound('clang', at, 0.9, 26);
  },
  step() {
    const now = worldNow();
    for (let i = gardens.length - 1; i >= 0; i--) {
      const g = gardens[i];
      if (now > g.until) { gardens.splice(i, 1); continue; }
      if (now < g.next) continue;
      g.next = now + 450;
      for (const e of nearest(over(g.at, 0.5), GARDEN_M, undefined, 2.5, mayStrike)) { hurt(e, 0.24 + 0.1 * g.n, { quiet: true, stagger: 300 }); show('burst', 'steel', mid(e), 180, 0.6); }
    }
  },
  clear() { gardens.length = 0; for (const l of left) if (l.kind === 'blade') l.until = 0; },
};

let lit = -Infinity;
const firework: Deed = {
  killed(e, n) {
    const now = worldNow(), at = mid(e);
    if (now < lit) return;
    lit = now + 500;
    flights.push({ kind: 'spear', el: 'gold', x: at.x, y: at.y, z: at.z, vx: 0, vy: 9, vz: 0, born: now, life: 330, r: 0.2, hit: new Set(), worth: 0, by: 'player', size: 0.9 });
    sound('hookShot', at, 1.9, 40);
    later(340, () => {
      const top = over(at, 2.9);
      show('burst', 'gold', top, 900, 5); show('burst', 'storm', { ...top, x: top.x + 1.2 }, 800, 4); show('burst', 'fire', { ...top, x: top.x - 1.1, y: top.y + 0.7 }, 900, 4.4); show('flash', 'gold', top, 160, 3);
      sound('magicExplosion', top, 1.5, 70);
      const foes = nearest(at, 11, undefined, 8).slice(0, 2 + n);
      foes.forEach((o, i) => later(120 + i * 90, () => falls(o, 230, (to) => { show('burst', 'gold', over(to, 0.4), 420, 1.9); show('ring', 'gold', to, 420, 1.8); wave(to, 1.5, 0.55 + 0.15 * n, null, { force: 2.5, toss: 0.6, stagger: 400 }); })));
    });
  },
  clear() { lit = -Infinity; },
};

const PIG_EVERY = 4;
let fell = 0;
const piggybank: Deed = {
  killed(e, n) {
    if (++fell % PIG_EVERY) return;
    const at = mid(e);
    show('burst', 'gold', at, 520, 2); show('ring', 'gold', low(e), 420, 2);
    for (let i = 0; i < 4; i++) later(i * 60, () => sound('coin', at, 1 + i * 0.14, 30));
    spillPurse(6 + 4 * n, 8, [at.x, at.y, at.z]);
  },
};

const KEEPS_M = 30, FIRE = { ...HEARTH_BRAZIER, y: HEARTH_Y + 1.1 };
/** The fire is the leader's: a friend's page asks. One blow may fell several there, but nobody fells more than so many in a second. */
const A_SECOND = 8, fed = new Map<number, number[]>();
onAct('wonders.feeds', (a, by) => {
  const { hearthFlame, isDay } = S(), n = a?.n, now = worldNow(), lately = (fed.get(by.id) ?? []).filter((t) => Math.abs(now - t) < 1000);
  if (!isInt(n) || n < 1 || n > WONDER_MOST || isDay || !(hearthFlame > 0) || lately.length >= A_SECOND || Math.hypot(by.x - HEARTH_BRAZIER.x, by.z - HEARTH_BRAZIER.z) > 2 * KEEPS_M) return;
  fed.set(by.id, [...lately, now]);
  useGameStore.setState({ hearthFlame: Math.min(1, hearthFlame + 0.015 + 0.01 * n) });
});
const keeper: Deed = {
  killed(e, n) {
    const s = S(), far = Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z);
    if (far > KEEPS_M || s.isDay || !worldHears('wonders.feeds') || !(s.hearthFlame > 0)) return;
    const from = mid(e), ms = 260 + far * 22;
    flights.push({ kind: 'spear', el: 'gold', x: from.x, y: from.y + 0.5, z: from.z, vx: (HEARTH_BRAZIER.x - from.x) * 1000 / ms, vy: (FIRE.y - from.y) * 1000 / ms, vz: (HEARTH_BRAZIER.z - from.z) * 1000 / ms, born: worldNow(), life: ms, r: 0.2, hit: new Set(), worth: 0, by: 'player', size: 0.8 });
    later(ms, () => {
      if (!(S().hearthFlame > 0)) return;
      act('wonders.feeds', { n });
      show('burst', 'gold', FIRE, 320, 1);
      sound('ignite', FIRE, 1.5, 24);
    });
  },
};

// ---- feet and guard
let springs = -Infinity;
const comet: Deed = {
  rolled() { springs = worldNow() + 1100; },
  down(b, n, taken) {
    const p = me();
    if (b.heavy || taken || !p || carried() || worldNow() > springs) return false;
    const e = aimed(9 + 2 * n, 0.55, mayStrike);
    if (!e || flat(e.position, p) < 3 + bodyRadius(e)) return false;
    if (!carryTo(e, 170, 0.6, () => {
      const at = onFloor(low(e));
      show('burst', 'gold', mid(e), 360, 1.8); show('ring', 'gold', at, 460, 2.8 + 0.3 * n);
      bites(e, 'edge', 4);
      pounds(at, 3);
      wave(at, 2.4 + 0.3 * n, 1.1 + 0.35 * n, null, { force: 4, toss: 1, stagger: 800 });
      shake(1.4, true);
    })) return false;
    springs = -Infinity;
    show('depart', 'gold', { ...p }, 320, 1.3);
    slash(2, p);
    return true;
  },
  clear() { springs = -Infinity; },
};

/** How far down a fall has to be to count: a hop on the spot does not. */
const BOOTS_M = 1.05;
const air = { top: -Infinity, on: false };
let landed = -Infinity;
const heavyboots: Deed = {
  step(_dt, n) {
    const p = me();
    if (!p) return;
    if (!feet.grounded) { air.top = air.on ? Math.max(air.top, p.y) : p.y; air.on = true; return; }
    if (!air.on) return;
    air.on = false;
    const drop = air.top - p.y, now = worldNow();
    if (drop < BOOTS_M || now < landed || carried()) return;
    landed = now + 600;
    const at = { x: p.x, y: p.y - 0.88, z: p.z }, k = Math.min(4, drop), r = 2.2 + 0.4 * k + 0.35 * n;
    show('ring', 'gold', at, 460, r); show('burst', 'dust', at, 420, r * 0.7);
    pounds(at, k > 2.5 ? 5 : 3);
    wave(at, r, 0.3 + 0.16 * k + 0.12 * n, null, { force: 3, toss: 1.2 + 0.4 * k, stagger: 800 });
  },
  clear() { air.on = false; landed = -Infinity; },
};

const RUN_MPS = 5.2, RUN_S = 1.3;
const run: { was: { x: number; z: number } | null; for: number; puffs: number; mps: number } = { was: null, for: 0, puffs: 0, mps: 0 };
const runup: Deed = {
  step(dt) {
    const p = me(), now = worldNow();
    if (!p || !(dt > 0)) return;
    // Evened out: the body goes in steps of its own, and past sixty frames a second some have none in them.
    const mps = run.mps += ((run.was ? Math.hypot(p.x - run.was.x, p.z - run.was.z) / dt : 0) - run.mps) * (1 - Math.exp(-dt * 12));
    run.was = { x: p.x, z: p.z };
    run.for = mps > RUN_MPS ? Math.min(RUN_S + 0.45, run.for + dt) : Math.max(0, run.for - dt * 3);
    if (run.for >= RUN_S && now > run.puffs) { run.puffs = now + 160; show('motes', 'gold', { x: p.x, y: p.y - 0.8, z: p.z }, 320, 0.5); }
  },
  down(b, n) {
    const p = me();
    if (run.for < RUN_S || !p) return;
    run.for = 0;
    later(60, () => {
      const at = ahead(p, b.dir, 2.2), r = 3 + 0.5 * n;
      show('ring', 'gold', at, 480, r); show('burst', 'gold', over(at, 0.6), 340, 1.6); show('burst', 'dust', at, 420, r * 0.7);
      pounds(at, 4);
      wave(at, r, 0.9 + 0.35 * n, null, { force: 6, toss: 1.8, stagger: 900 });
    });
  },
  clear() { run.for = run.mps = 0; run.was = null; },
};

const porcupine: Deed = {
  parried(_by, n) {
    const p = me();
    if (!p) return;
    const at = { x: p.x, y: p.y - 0.88, z: p.z };
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; leave('blade', onFloor({ x: at.x + Math.cos(a) * 1.9, y: at.y + 0.5, z: at.z + Math.sin(a) * 1.9 }), 1300, 1.35); }
    show('ring', 'gold', at, 420, 3);
    sound('clang', p, 1.2, 30);
    wave(at, 2.9 + 0.2 * n, 0.8 + 0.3 * n, null, { force: 3, toss: 0.8, stagger: 1000 });
  },
  clear() { for (const l of left) if (l.kind === 'blade') l.until = 0; },
};

const bubbles = new Map<Mob, Left>();
const pop = (e: Mob, l: Left, n: number) => {
  bubbles.delete(e);
  l.until = 0;
  show('splash', 'water', mid(e), 420, 1.5); show('burst', 'water', mid(e), 320, 1.8);
  sound('splash', e.position, 1.5, 30);
  for (const o of nearest(low(e), 2.6, undefined, 5)) { hurt(o, 0.6 + 0.2 * n, { el: 'water', force: 2, stagger: 500 }); lightUp(o, 'water'); }
};
const bubble: Deed = {
  parried(by, n) {
    if (!by || !lives(by) || bubbles.has(by)) return;
    const ms = 2000 + 500 * n;
    if (!hang(by, ms, 'player', false, 2.1)) { by.staggerUntil = Math.max(by.staggerUntil ?? 0, worldNow() + 1200); by.windupUntil = 0; show('splash', 'water', mid(by), 420, 1.5); return; }
    bubbles.set(by, leave('bubble', mid(by), ms, Math.max(1, heightOf(by) * 0.75), by));
    sound('splash', by.position, 1.9, 26);
  },
  met(e, _way, _b, n) { const l = bubbles.get(e); if (l) pop(e, l, n); },
  step(_dt, n) { const now = worldNow(); for (const [e, l] of bubbles) if (!lives(e)) { bubbles.delete(e); l.until = 0; } else if (now > l.until - 30) pop(e, l, n); },
  clear() { for (const l of bubbles.values()) l.until = 0; bubbles.clear(); },
};

/** Under this share of their life a player is nearly down. */
export const CORNERED = 1 / 3;
let growls = -Infinity;
const isCornered = () => { const s = S(); return s.isAlive && s.playerHealth > 0 && s.playerHealth < s.maxHealth * CORNERED; };
const cornered: Deed = {
  met(e, way, b, n) {
    if (b.heavy || !isCornered() || !lives(e)) return;
    breakIt(e, { ...way, y: 0.12 });
    hurt(e, 0.5 + 0.2 * n, { force: 4, toss: 0.6, stagger: 600 });
    show('burst', 'gold', mid(e), 260, 1.2);
  },
  step() {
    const p = me(), now = worldNow();
    if (!p || !isCornered() || now < growls) return;
    growls = now + 700;
    show('ring', 'gold', { x: p.x, y: p.y - 0.85, z: p.z }, 620, 1.7); show('motes', 'gold', eye.hand, 520, 0.8);
  },
};

export const WONDER_DEEDS: Readonly<Record<Wonder, Deed>> = {
  moonfall, skyhook, longarm, thunderhead, shackle, riptide, bellringer, dragonbreath, smallwonder, tickingbomb, broadside, irongarden, firework, piggybank, keeper,
  comet, heavyboots, runup, porcupine, bubble, cornered,
};

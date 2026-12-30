// fields.ts: what the runes leave standing for a while: a pillar of an element, a hole that gathers, orbs that circle the
// player, the mantle they wear, a shade that stands in for them, an idol that casts. Records and what each does; fx/ draws them.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { worldNow } from '../game/worldClock.ts';
import { spreadsTo } from '../world/onTheGround.ts';
import { slideMob } from '../game/mobSlide.ts';
import { hang, isLoose, nudge } from './bodies.ts';
import { inOpen, lightUp, nearDragon, nearest, opens, ringsRound, TOUCH, woundDragon, world } from './deeds.ts';
import { bossCombat } from '../game/bossCombat.ts';
import type { Cast, Element, Tint } from './elements.ts';
import { clearOwn, later, middle, show, stage, stand, type Mirrored } from './stage.ts';
import { heightOf } from './bodies.ts';
import { QUICK, floorAt, playerBody } from './spells.ts';
import { goesOff, sound } from './weight.ts';

/** `n`: how great the rune that made it is. */
export interface Pillar extends Point, Mirrored { el: Tint; from: number; until: number; next: number; n: number; seed: number }
export const pillars: Pillar[] = [];
export function raise(el: Tint, at: Point, ms: number, n: number) {
  const now = worldNow();
  stand(pillars, 6, { x: at.x, y: at.y, z: at.z, el, from: now, until: now + ms, next: now + 350, n, seed: Math.random() });
  show('ring', el, at, 480, 2.6);
  show('burst', el === 'steel' ? 'dust' : el, { ...at, y: at.y + 0.5 }, 380, 1.8);
  sound(el === 'steel' ? 'slam' : 'rune', at, 0.8, 35);
}
const PILLAR_M = 3.4;
const isElement = (t: Tint): t is Element => t !== 'steel' && t !== 'dust';

export interface Hole extends Point, Mirrored { r: number; from: number; until: number; power: number; end: number; seed: number }
export const holes: Hole[] = [];
/** A hole in the air at `at` that draws in everyone within `r` for `ms`; when it closes it hurts them for `end` of a light blow. */
export function open(at: Point, r: number, ms: number, power = 1, end = 0) {
  const now = worldNow();
  stand(holes, 4, { x: at.x, y: at.y, z: at.z, r, from: now, until: now + ms, power, end, seed: Math.random() });
  show('ring', 'void', { x: at.x, y: at.y - 0.9, z: at.z }, 700, r);
  sound('rune', at, 0.55, 40);
}

export interface Orb { el: Cast; rock?: boolean; since: number; touched: Map<Mob, number>; x: number; y: number; z: number }
export const orbs: Orb[] = [];
const ORB_M = 2.3;
/** Where the `i`th of `n` that circle a body is. A stone goes round at the knee: at the chest it stood before whoever looks from behind them, each time round. */
export function orbit(body: Point, i: number, n: number, since: number, now: number, rock = false): Point {
  const a = now * 0.0032 + (i / n) * Math.PI * 2, out = ORB_M * Math.min(1, (now - since) / 260);
  return { x: body.x + Math.cos(a) * out, y: body.y + (rock ? -0.4 : 0.35) + Math.sin(now * 0.004 + i * 2) * (rock ? 0.1 : 0.18), z: body.z + Math.sin(a) * out };
}

export const mantle: { el: Cast | null; until: number; next: number; n: number; /** When it may ring a bell again. */ rings: number } = { el: null, until: 0, next: 0, n: 1, rings: 0 };

/** A likeness of the player: it stands, strikes or casts, and is gone. `act` is what it does with its body (fx/shades.tsx). */
export interface Shade extends Point, Mirrored { id: number; act: 'stand' | 'strike' | 'cast' | 'leap'; yaw: number; from: number; until: number; el: Tint; to?: Point; end?: () => void; bait?: boolean }
export const shades: Shade[] = [];
let shadeId = 0;
export function shade(s: Omit<Shade, 'id' | 'from' | 'until'> & { ms: number }) {
  const now = worldNow(), { ms, ...rest } = s;
  const it: Shade = { ...rest, id: ++shadeId, from: now, until: now + ms };
  stand(shades, 4, it, (o) => !!o.bait); // monsters are striking at a decoy, and it has a burst to give
  show('motes', it.el, { x: it.x, y: it.y + 0.4, z: it.z }, 420, 1.2);
  return it;
}

/** A blow meant for the player has met the likeness that stood in for them, near `at`: it bursts there and then. */
export function fooled(at: readonly [number, number, number]) {
  const s = shades.filter((it) => it.bait).sort((a, b) => Math.hypot(a.x - at[0], a.z - at[2]) - Math.hypot(b.x - at[0], b.z - at[2]))[0];
  if (s) s.until = Math.min(s.until, worldNow());
}

export interface Idol extends Point, Mirrored { el: Cast; from: number; until: number; next: number; n: number }
export const idols: Idol[] = [];

/** A whirlwind of an element, that goes from one body to the next and takes them up. */
export interface Twister extends Point, Mirrored { el: Cast; from: number; until: number; next: number; vx: number; vz: number; seed: number }
export const twisters: Twister[] = [];
export function whirl(el: Cast, at: Point, ms: number) {
  const now = worldNow();
  stand(twisters, 2, { x: at.x, y: at.y, z: at.z, el, from: now, until: now + ms, next: now + 250, vx: 0, vz: 0, seed: Math.random() });
  show('ring', el, at, 520, 3);
  sound('rune', at, 0.6, 40);
}
const TWISTER_MPS = 6.5, TAKEN_MS = 2600;
/** When one last took each up: it goes on to whoever it has not had. */
const taken = new WeakMap<Mob, number>();
/** It goes to whom it can get to: at a wall it would stand and whirl before one it cannot. A friend's walks here as it does there, near enough,
 *  and harms nobody. */
function stepTwisters(dt: number, now: number) {
  for (let i = twisters.length - 1; i >= 0; i--) {
    const w = twisters[i], own = w.theirs === undefined;
    if (now > w.until) { twisters.splice(i, 1); ends(w, () => show('burst', w.el, { ...w, y: w.y + 1 }, 420, 2)); continue; }
    const near = nearest(w, 16, undefined, 5), gets = (e: Mob) => spreadsTo(w, e);
    const to = near.find((e) => now - (taken.get(e) ?? -Infinity) > TAKEN_MS && gets(e)) ?? near.find(gets);
    const x = to ? to.position.x - w.x : Math.cos(now / 900 + w.seed * 9), z = to ? to.position.z - w.z : Math.sin(now / 700 + w.seed * 9), d = Math.hypot(x, z) || 1, k = 1 - Math.exp(-dt * 3.5), v = to ? Math.min(TWISTER_MPS, 1.5 + d * 2) : 2;
    w.vx += ((x / d) * v - w.vx) * k; w.vz += ((z / d) * v - w.vz) * k;
    const nx = w.x + w.vx * dt, nz = w.z + w.vz * dt, g = floorAt(nx, nz, w.y + 0.8);
    if (g === null || Math.abs(g - w.y) > 1.4) { w.vx *= -0.6; w.vz *= -0.6; } else { w.x = nx; w.z = nz; w.y += (g + 0.03 - w.y) * Math.min(1, dt * 10); }
    if (!own || now < w.next) continue;
    w.next = now + 420;
    for (const e of nearest(w, 2, undefined, 3.5).filter(gets)) {
      world.hurt(e, world.blow('player') * 0.26, { el: w.el, by: 'player', quiet: true });
      lightUp(e, w.el, 'player', 0.7);
      taken.set(e, now);
      if (!isLoose(e)) hang(e, 900, 'player', false, 2.4);
    }
    sound('swing:heavy', w, 0.6, 22);
  }
}

/** Everyone within `r` of a place whom it `gets` to comes nearer, faster the nearer, `dt` world seconds. */
export function gather(at: Point, r: number, power: number, dt: number, gets: (e: Mob) => boolean) {
  const now = worldNow();
  for (const e of nearest(at, r, undefined, 6)) {
    const x = at.x - e.position.x, z = at.z - e.position.z, d = Math.hypot(x, z);
    if (d < 0.8 || !gets(e)) continue;
    const k = power * (0.6 + 0.4 * (1 - d / r));
    if (isLoose(e)) nudge(e, (x / d) * 15 * k * dt, 0, (z / d) * 15 * k * dt);
    else { slideMob(e, x, z, Math.min(d - 0.6, 1.4) * 0.55 * k, now); e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + 260); }
  }
}

/** The end of what a field was, which each page shows for itself. */
function ends({ theirs }: Mirrored, f: () => void) { const was = { ...stage }; stage.hush = true; stage.theirs = theirs !== undefined; f(); Object.assign(stage, was); }

export function stepFields(dt: number) {
  const now = worldNow(), me = playerBody()?.translation();
  for (let i = pillars.length - 1; i >= 0; i--) {
    const p = pillars[i];
    if (now > p.until) { pillars.splice(i, 1); ends(p, () => show('burst', p.el === 'steel' ? 'dust' : p.el, { ...p, y: p.y + 0.6 }, 320, 1.4)); continue; }
    if (p.theirs !== undefined) continue;
    const gets = (e: Mob) => spreadsTo(p, e);
    if (p.el === 'void') gather({ ...p, y: p.y + 1 }, PILLAR_M + 2, 0.8, dt, gets);
    if (now < p.next || !isElement(p.el)) continue;
    p.next = now + 620;
    const el = p.el, near = nearest(p, PILLAR_M, undefined, 4).filter(gets);
    show('ring', el, p, 560, PILLAR_M);
    for (const e of near) {
      world.hurt(e, world.blow('player') * (0.18 + 0.1 * p.n), { el, by: 'player', quiet: true });
      if (el === 'storm') { show('bolt', 'storm', { x: p.x, y: p.y + 2.2, z: p.z }, 220, 0.8, middle(e, heightOf(e))); sound('zap', p, 1.4, 20); }
      lightUp(e, el, 'player', 0.7);
    }
  }
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i];
    if (now > h.until) {
      holes.splice(i, 1);
      ends(h, () => { show('implode', 'void', h, 380, 2.6); if (h.end) goesOff('void', 2, h); });
      if (h.end && h.theirs === undefined) {
        for (const e of inOpen(h, 3.2, 5)) { world.hurt(e, world.blow('player') * h.end, { el: 'void', by: 'player', force: 3, stagger: 600 }); lightUp(e, 'void'); }
      }
      continue;
    }
    if (h.theirs === undefined) gather(h, h.r, h.power, dt, (e) => opens(h, e));
  }
  if (twisters.length) stepTwisters(dt, now);
  if (me) {
    orbs.forEach((o, i) => {
      Object.assign(o, orbit(me, i, orbs.length, o.since, now, o.rock));
      for (const e of nearest(o, o.rock ? 1 : 0.9, undefined, 2)) {
        if (now - (o.touched.get(e) ?? -Infinity) < 700 || !opens(me, e)) continue; // it goes round through a wall, and is of the one it circles
        o.touched.set(e, now);
        world.hurt(e, world.blow('player') * (o.rock ? 0.3 : 0.22), { el: o.rock ? null : o.el, by: 'player', force: 1 });
        if (!o.rock) lightUp(e, o.el, 'player', 0.8);
        show('burst', o.rock ? 'dust' : o.el, o, 220, 0.8);
      }
    });
    if (mantle.el && now < mantle.until && now >= mantle.next) {
      mantle.next = now + 380;
      if (now >= mantle.rings) { mantle.rings = now + 1500; ringsRound({ x: me.x, y: me.y - 0.9, z: me.z }, 2.6, 3, TOUCH); }
      for (const e of inOpen(me, 2.7 + 0.3 * mantle.n, 3)) { world.hurt(e, world.blow('player') * 0.22, { el: mantle.el, by: 'player', quiet: true }); lightUp(e, mantle.el, 'player', 0.7); }
      woundDragon(me, 2.7 + 0.3 * mantle.n, world.blow('player') * 0.22, mantle.el, true);
    }
    if (mantle.el && now >= mantle.until) mantle.el = null;
  }
  for (let i = shades.length - 1; i >= 0; i--) if (now > shades[i].until) { const [s] = shades.splice(i, 1); s.end?.(); }
  for (let i = idols.length - 1; i >= 0; i--) {
    const d = idols[i];
    if (now > d.until) { idols.splice(i, 1); ends(d, () => show('burst', d.el, { ...d, y: d.y + 1 }, 420, 1.8)); continue; }
    if (now < d.next || d.theirs !== undefined) continue;
    const e = nearest(d, 15, undefined, 7)[0] ?? (nearDragon(d, 22) ? { ...bossCombat.hitPoints[1] ?? bossCombat.position } : null);
    if (!e) {
      const near = ringsRound(d, 3.5, 4, TOUCH);
      if (near) show('ring', d.el, d, 480, 3.5);
      d.next = now + (near ? 1500 - 250 * d.n : 300);
      continue;
    }
    d.next = now + 1500 - 250 * d.n;
    QUICK[d.el](0.5 + 0.1 * d.n, e, { x: d.x, y: d.y + 1.9, z: d.z });
  }
}
export { hang, later };
export function clearFields() { for (const list of [pillars, holes, shades, idols, twisters]) clearOwn(list); orbs.length = 0; mantle.el = null; }

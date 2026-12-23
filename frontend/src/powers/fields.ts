// fields.ts: what the runes leave standing for a while: a pillar of an element, a hole that gathers, orbs that circle the
// player, the mantle they wear, a shade that stands in for them, an idol that casts. Records and what each does; fx/ draws them.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { worldNow } from '../game/worldClock.ts';
import { slideMob } from '../game/mobSlide.ts';
import { hang, isLoose, nudge } from './bodies.ts';
import { lightUp, nearest, ringsRound, TOUCH, world } from './deeds.ts';
import type { Cast, Element, Tint } from './elements.ts';
import { later, middle, show } from './stage.ts';
import { heightOf } from './bodies.ts';
import { QUICK, playerBody } from './spells.ts';
import { goesOff, sound } from './weight.ts';

/** `n`: how great the rune that made it is. */
export interface Pillar extends Point { el: Tint; from: number; until: number; next: number; n: number; seed: number }
export const pillars: Pillar[] = [];
export function raise(el: Tint, at: Point, ms: number, n: number) {
  const now = worldNow();
  if (pillars.length >= 6) pillars.shift();
  pillars.push({ x: at.x, y: at.y, z: at.z, el, from: now, until: now + ms, next: now + 350, n, seed: Math.random() });
  show('ring', el, at, 480, 2.6);
  show('burst', el === 'steel' ? 'dust' : el, { ...at, y: at.y + 0.5 }, 380, 1.8);
  sound(el === 'steel' ? 'slam' : 'rune', at, 0.8, 35);
}
const PILLAR_M = 3.4;
const isElement = (t: Tint): t is Element => t !== 'steel' && t !== 'dust';

export interface Hole extends Point { r: number; from: number; until: number; power: number; end: number; seed: number }
export const holes: Hole[] = [];
/** A hole in the air at `at` that draws in everyone within `r` for `ms`; when it closes it hurts them for `end` of a light blow. */
export function open(at: Point, r: number, ms: number, power = 1, end = 0) {
  const now = worldNow();
  if (holes.length >= 4) holes.shift();
  holes.push({ x: at.x, y: at.y, z: at.z, r, from: now, until: now + ms, power, end, seed: Math.random() });
  show('ring', 'void', { x: at.x, y: at.y - 0.9, z: at.z }, 700, r);
  sound('rune', at, 0.55, 40);
}

export interface Orb { el: Cast; rock?: boolean; since: number; touched: Map<Mob, number>; x: number; y: number; z: number }
export const orbs: Orb[] = [];
export const ORB_M = 2.3;

export const mantle: { el: Cast | null; until: number; next: number; n: number; /** When it may ring a bell again. */ rings: number } = { el: null, until: 0, next: 0, n: 1, rings: 0 };

/** A likeness of the player: it stands, strikes or casts, and is gone. `act` is what it does with its body (fx/shades.tsx). */
export interface Shade extends Point { id: number; act: 'stand' | 'strike' | 'cast' | 'leap'; yaw: number; from: number; until: number; el: Tint; to?: Point; end?: () => void; bait?: boolean }
export const shades: Shade[] = [];
let shadeId = 0;
export function shade(s: Omit<Shade, 'id' | 'from' | 'until'> & { ms: number }) {
  const now = worldNow(), { ms, ...rest } = s;
  if (shades.length >= 4) shades.shift();
  const it: Shade = { ...rest, id: ++shadeId, from: now, until: now + ms };
  shades.push(it);
  show('motes', it.el, { x: it.x, y: it.y + 0.4, z: it.z }, 420, 1.2);
  return it;
}

/** A blow meant for the player has met the likeness that stood in for them, near `at`: it bursts there and then. */
export function fooled(at: readonly [number, number, number]) {
  const s = shades.filter((it) => it.bait).sort((a, b) => Math.hypot(a.x - at[0], a.z - at[2]) - Math.hypot(b.x - at[0], b.z - at[2]))[0];
  if (s) s.until = Math.min(s.until, worldNow());
}

export interface Idol extends Point { el: Cast; from: number; until: number; next: number; n: number }
export const idols: Idol[] = [];

/** Everyone within `r` of a place comes nearer, faster the nearer, `dt` world seconds. */
export function gather(at: Point, r: number, power: number, dt: number) {
  const now = worldNow();
  for (const e of nearest(at, r, undefined, 6)) {
    const x = at.x - e.position.x, z = at.z - e.position.z, d = Math.hypot(x, z);
    if (d < 0.8) continue;
    const k = power * (0.6 + 0.4 * (1 - d / r));
    if (isLoose(e)) nudge(e, (x / d) * 15 * k * dt, 0, (z / d) * 15 * k * dt);
    else { slideMob(e, x, z, Math.min(d - 0.6, 1.4) * 0.55 * k, now); e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + 260); }
  }
}

export function stepFields(dt: number) {
  const now = worldNow(), me = playerBody()?.translation();
  for (let i = pillars.length - 1; i >= 0; i--) {
    const p = pillars[i];
    if (now > p.until) { pillars.splice(i, 1); show('burst', p.el === 'steel' ? 'dust' : p.el, { ...p, y: p.y + 0.6 }, 320, 1.4); continue; }
    if (p.el === 'void') gather({ ...p, y: p.y + 1 }, PILLAR_M + 2, 0.8, dt);
    if (now < p.next || !isElement(p.el)) continue;
    p.next = now + 620;
    const el = p.el, near = nearest(p, PILLAR_M, undefined, 4);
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
      show('implode', 'void', h, 380, 2.6);
      if (h.end) {
        goesOff('void', 2, h);
        for (const e of nearest(h, 3.2, undefined, 5)) { world.hurt(e, world.blow('player') * h.end, { el: 'void', by: 'player', force: 3, stagger: 600 }); lightUp(e, 'void'); }
      }
      continue;
    }
    gather(h, h.r, h.power, dt);
  }
  if (me) {
    orbs.forEach((o, i) => {
      const a = now * 0.0032 + (i / orbs.length) * Math.PI * 2, out = ORB_M * Math.min(1, (now - o.since) / 260);
      o.x = me.x + Math.cos(a) * out; o.y = me.y + 0.35 + Math.sin(now * 0.004 + i * 2) * 0.18; o.z = me.z + Math.sin(a) * out;
      for (const e of nearest(o, 0.9, undefined, 2)) {
        if (now - (o.touched.get(e) ?? -Infinity) < 700) continue;
        o.touched.set(e, now);
        world.hurt(e, world.blow('player') * (o.rock ? 0.5 : 0.35), { el: o.rock ? null : o.el, by: 'player', force: 1 });
        if (!o.rock) lightUp(e, o.el, 'player', 0.8);
        show('burst', o.rock ? 'dust' : o.el, o, 220, 0.8);
      }
    });
    if (mantle.el && now < mantle.until && now >= mantle.next) {
      mantle.next = now + 380;
      if (now >= mantle.rings) { mantle.rings = now + 1500; ringsRound({ x: me.x, y: me.y - 0.9, z: me.z }, 2.6, 3, TOUCH); }
      for (const e of nearest(me, 2.7 + 0.3 * mantle.n, undefined, 3)) { world.hurt(e, world.blow('player') * 0.22, { el: mantle.el, by: 'player', quiet: true }); lightUp(e, mantle.el, 'player', 0.7); }
    }
    if (mantle.el && now >= mantle.until) mantle.el = null;
  }
  for (let i = shades.length - 1; i >= 0; i--) if (now > shades[i].until) { const [s] = shades.splice(i, 1); s.end?.(); }
  for (let i = idols.length - 1; i >= 0; i--) {
    const d = idols[i];
    if (now > d.until) { idols.splice(i, 1); show('burst', d.el, { ...d, y: d.y + 1 }, 420, 1.8); continue; }
    if (now < d.next) continue;
    const e = nearest(d, 15, undefined, 7)[0];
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
export function clearFields() { pillars.length = holes.length = orbs.length = shades.length = idols.length = 0; mantle.el = null; }

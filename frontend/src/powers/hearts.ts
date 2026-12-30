// hearts.ts: what the player becomes when the fire is full, but for the beast (player/roar.ts turns into it) and the blade, whose slashes
// are the crescent every swing throws (moments.ts). Each answers what a rune answers, for as long as it is awake.
import { GameMethods } from '../GameMethods.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { raiseFallen } from '../world/squadPersistence.ts';
import type { Ally, Mob } from '../ecs/entity.ts';
import { bodyRadius } from '../game/mobSlide.ts';
import { feetOf } from '../combat/blowPath.ts';
import { worldNow } from '../game/worldClock.ts';
import { asks, fling, grip, heightOf, heldAt, inFlight } from './bodies.ts';
import { awake } from './build.ts';
import { bladeHolds, lightBlade } from './caster.ts';
import { grow, inOpen, lightUp, mayHold, nearest, opens, world } from './deeds.ts';
import { CAST } from './elements.ts';
import { eye } from './eye.ts';
import { orbs, shade } from './fields.ts';
import type { Heart } from './runes.ts';
import { S, ahead, flat, me, onFloor, wave, type Deed } from './runes/kit.ts';
import { crescent } from './runes/steel.ts';
import { nextOf } from './runes/weave.ts';
import { QUICK, aimed } from './spells.ts';
import { flights, later, middle, show } from './stage.ts';
import { dragon, giant } from './titan.ts';
import { bites, pounds, slash, sound } from './weight.ts';

interface Woken extends Deed { wakes?(): void }

// ---- prism: all four at once
let beat = 0;
const prism: Woken = {
  down(b) {
    const el = nextOf(bladeHolds() ?? 'fire');
    lightBlade(el, 15000);
    if (b.finisher || b.heavy) crescent(b, 2.6, 0.9, el);
  },
  // Every spell brings the next two with it, for nothing.
  thrown(el) { const a = nextOf(el), b = nextOf(a); later(90, () => QUICK[a](0.85)); later(180, () => QUICK[b](0.7)); return false; },
  step(dt) {
    beat += dt;
    const p = me();
    if (!p || beat < 0.45) return;
    beat = 0;
    const el = CAST[Math.floor(worldNow() / 450) % CAST.length], at = onFloor(p);
    show('ring', el, at, 620, 4.6);
    for (const e of inOpen(p, 4.8, 4).slice(0, 3)) {
      show('bolt', el, { x: p.x, y: p.y + 0.4, z: p.z }, 200, 0.5, middle(e, heightOf(e)));
      world.hurt(e, world.blow('player') * 0.35, { el, by: 'player', force: 1 });
      lightUp(e, el, 'player', 0.8);
    }
  },
  wakes() { beat = 1; },
};

// ---- void: everything near circles you, and each swing throws one
const round: Mob[] = [];
const ROUND_M = 3.1, MOST = 7;
const take = (e: Mob) => {
  if (round.length >= MOST || round.includes(e) || !mayHold(e) || e.elite || e.dyingUntil || inFlight(e)) return; // what was thrown is gone, though it is still near
  if (!grip(e)) { asks(e); return; }
  round.push(e);
  lightUp(e, 'void', 'player', 0.5);
  show('ring', 'void', { x: e.position.x, y: e.position.y - 0.45, z: e.position.z }, 480, 1.7);
};
const voidHeart: Woken = {
  wakes() {
    round.length = 0;
    const p = me();
    if (!p) return;
    for (const e of inOpen(p, 10)) take(e);
    // Stones too, so there is always something to throw.
    for (let i = 0; i < 3; i++) orbs.push({ el: 'void', rock: true, since: worldNow(), touched: new Map(), x: p.x, y: p.y, z: p.z });
    pounds(onFloor(p), 4);
  },
  step(dt) {
    const p = me(), now = worldNow();
    if (!p) return;
    // The first second reaches as far as the waking did, for those a friend's browser has to send over.
    for (const e of inOpen(p, now - awake.from < 1000 ? 10 : 4.6, 4)) take(e);
    round.forEach((e, i) => {
      const a = now * 0.0021 + (i / round.length) * Math.PI * 2, r = ROUND_M + bodyRadius(e);
      if (e.dyingUntil || !heldAt(e, p.x + Math.cos(a) * r, p.y + 0.5 + 0.35 * Math.sin(now * 0.002 + i * 1.7), p.z + Math.sin(a) * r, 1 - Math.exp(-dt * 7))) round.splice(i, 1);
    });
  },
  down(b, _n, taken) {
    const p = me();
    if (!p || taken) return false;
    const to = aimed(26, 0.35), dir = to && !round.includes(to) ? { x: to.position.x - p.x, y: to.position.y - p.y, z: to.position.z - p.z } : { x: eye.dir.x, y: eye.dir.y, z: eye.dir.z }, d = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const way = { x: dir.x / d, y: dir.y / d, z: dir.z / d }, n = b.heavy ? round.length : 1;
    // Those already ahead go first: thrown from behind they would cross the view.
    const ahead = [...round].sort((x, y) => (y.position.x - x.position.x) * way.x + (y.position.z - x.position.z) * way.z);
    for (const e of ahead.slice(0, n)) { round.splice(round.indexOf(e), 1); fling(e, way, 'player', 2); }
    if (!ahead.length || b.heavy) {
      const k = orbs.findIndex((o) => o.rock);
      if (k < 0 && !ahead.length) return false;
      for (const o of b.heavy ? orbs.filter((x) => x.rock) : k >= 0 && !ahead.length ? [orbs[k]] : []) {
        orbs.splice(orbs.indexOf(o), 1);
        flights.push({ kind: 'rock', el: 'dust', x: o.x, y: o.y, z: o.z, vx: way.x * 28, vy: way.y * 28 + 1.5, vz: way.z * 28, born: worldNow(), life: 1500, r: 0.8, hit: new Set(), worth: 1.6, by: 'player', size: 0.9 });
      }
    }
    sound('hurl', p, 0.9, 30);
    slash(b.heavy ? 3 : 1.6, p);
    return true;
  },
  clear() { for (const e of round) if (!e.dyingUntil) fling(e, { x: e.position.x - (me()?.x ?? 0), y: 0.3, z: e.position.z - (me()?.z ?? 0) }, 'player', 1); round.length = 0; for (let i = orbs.length - 1; i >= 0; i--) if (orbs[i].rock) orbs.splice(i, 1); },
};

// ---- pack: all you ever bound, as giants; with none yet, shades of you
const HUGE = 2.3, PACK = 5, REST_MS = 850;
interface Beast { a: Ally; raised: boolean; was: number | undefined; next: number }
let beasts: Beast[] = [];
function callPack() {
  const p = me();
  if (!p) return;
  const now = worldNow();
  for (const a of alliesQuery.entities) if (beasts.length < PACK && a.health > 0 && flat(a.position, p) < 40) beasts.push({ a, raised: false, was: a.missionSize, next: now + 700 });
  // Those that are not beside the player come too, for as long as the Heart is awake.
  const here = new Set(beasts.map((b) => b.a.type)), els = [...CAST];
  for (const type of S().fieldGuide.bound) {
    if (beasts.length >= PACK || here.has(type)) continue;
    const n = beasts.length, turn = Math.atan2(eye.dir.x, eye.dir.z) + (n % 2 ? 1 : -1) * (0.7 + 0.55 * Math.floor(n / 2));
    const a = raiseFallen(type, ahead(p, { x: Math.sin(turn), z: Math.cos(turn) }, 3.4), awake.until);
    if (a) { a.position.y += 0.5; beasts.push({ a, raised: true, was: undefined, next: now + 700 }); }
  }
  beasts.forEach(({ a }, i) => {
    a.missionSize = HUGE;
    const at = { x: a.position.x, y: a.position.y - 0.45, z: a.position.z };
    show('ring', els[i % 4], at, 700, 3.6); show('burst', els[i % 4], { ...at, y: at.y + 1.2 }, 480, 2.4); pounds(at, 3);
  });
}
/** One of them comes down on `e`. */
function pounce(b: Beast, e: Mob) {
  const { a } = b, el = bladeHolds(), from = a.position.clone(), d = flat(from, e.position) || 1, stop = Math.max(0, d - bodyRadius(e) - 1.1);
  const to = { x: from.x + ((e.position.x - from.x) / d) * stop, z: from.z + ((e.position.z - from.z) / d) * stop };
  a.rotation = Math.atan2(e.position.x - from.x, e.position.z - from.z);
  a.lastAttackTime = worldNow();
  b.next = worldNow() + REST_MS + Math.random() * 200;
  for (let i = 1; i <= 9; i++) later(i * 26, () => { const u = i / 9; a.position.set(from.x + (to.x - from.x) * u, from.y + (e.position.y - from.y) * u + Math.sin(u * Math.PI) * 1.8, from.z + (to.z - from.z) * u); });
  later(240, () => {
    const at = { x: to.x, y: e.position.y - 0.45, z: to.z };
    show('ring', el ?? 'dust', at, 460, 3.4); show('burst', 'dust', at, 420, 1.8); pounds(at, 4);
    wave(at, 3, 0.5, el, { by: 'ally', force: 4, toss: 1.2, stagger: 700, but: e });
    world.hurt(e, world.blow('ally') * 1.5, { el, by: 'ally', force: 5, from, toss: 1.6, stagger: 900 });
    if (el) lightUp(e, el, 'ally');
    grow(e, 'ally');
  });
}
let turn = 0, nextAt = 0;
const pack: Woken = {
  wakes() { nextAt = 0; turn = 0; beasts = []; callPack(); sound('aggroGrowl', me() ?? eye.at, 0.6, 50); },
  clear() {
    for (const { a, raised, was } of beasts) if (raised && alliesQuery.has(a)) { show('burst', 'void', { ...a.position }, 460, 2); ecs.remove(a); } else a.missionSize = was;
    beasts = [];
  },
  step() {
    const now = worldNow(), p = me();
    if (!p) return;
    const up = beasts.filter((b) => alliesQuery.has(b.a) && b.a.health > 0);
    if (up.length) {
      const foes = nearest(p, 18, undefined, 6);
      up.forEach((b, i) => {
        if (now < b.next || !foes.length) return;
        const { a } = b, gets = foes.filter((e) => opens(a.position, e, feetOf(a)));
        if (gets.length) pounce(b, gets[i % gets.length]); else b.next = now + 250; // a wall is in its way: it looks again
      });
      return;
    }
    if (now < nextAt) return;
    const near = inOpen(p, 15, 5);
    nextAt = now + (near.length ? 210 : 300);
    const e = near[turn++ % Math.max(1, near.length)];
    if (!e) return;
    const el = bladeHolds(), a = Math.random() * Math.PI * 2, r = 1.35 + bodyRadius(e), at = { x: e.position.x + Math.cos(a) * r, y: e.position.y - 0.5, z: e.position.z + Math.sin(a) * r };
    shade({ ...at, act: 'strike', yaw: Math.atan2(at.x - e.position.x, at.z - e.position.z), el: el ?? 'steel', ms: 560 });
    later(200, () => {
      if (e.dyingUntil || flat(e.position, at) > r + 2) return;
      world.hurt(e, world.blow('player') * 0.6, { el, by: 'player', force: 3, from: at, stagger: 400 });
      bites(e, 'edge', 3);
      if (el) lightUp(e, el, 'player', 0.8);
      grow(e);
    });
  },
};

export const HEARTS_DO: Partial<Record<Heart, Woken>> = { prism, void: voidHeart, pack, dragon, giant };
/** The beast is a body of its own, and turning into it is the game's (player/roar.ts, on the roar). */
export const becomesBeast = (h: Heart) => h === 'beast' && !!GameMethods.roar;

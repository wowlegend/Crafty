// bondDeeds.ts: what each bond does (bonds.ts says which are awake). Each answers what a rune answers, and is made of what its two families
// do already: a blade that flies, a body that is thrown, a shade that strikes. None is a number.
import type { Mob } from '../ecs/entity.ts';
import { slideMob, bodyRadius } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import { fling, grip, heldAt, heightOf, inFlight, isLoose, putDown, throws } from './bodies.ts';
import type { Bond } from './bonds.ts';
import { carried, carryTo } from './carry.ts';
import { bladeHolds, inHand, lightBlade } from './caster.ts';
import { breakIt, grow, lightUp, mayStrike, nearest, world } from './deeds.ts';
import { CAST, type Cast, type Element } from './elements.ts';
import { eye } from './eye.ts';
import { shade, whirl } from './fields.ts';
import { flat, me, onFloor, shake, type Blow, type Deed } from './runes/kit.ts';
import { holding, nextOf } from './runes/weave.ts';
import { claw } from './runes/wild.ts';
import { QUICK, aimed } from './spells.ts';
import { flights, later, middle, show, type Flight } from './stage.ts';
import { bites, slash, sound } from './weight.ts';

const facing = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(from.x - to.x, from.z - to.z);
const cast = (el: Element | null | undefined): Cast | null => (el === 'water' ? 'frost' : (CAST as readonly unknown[]).includes(el) ? (el as Cast) : null);

// ---- steel and weave: the blade's light leaves it, goes round everyone, and comes home
const OUT_MS = 400, WHEEL_MPS = 24;
let blows = 0;
const wheels: { f: Flight; home: boolean }[] = [];
function letsFly(el: Cast) {
  const p = me();
  if (!p || wheels.length > 1) return;
  const to = aimed(16, 0.5), x = to ? to.position.x - p.x : eye.dir.x, z = to ? to.position.z - p.z : eye.dir.z, d = Math.hypot(x, z) || 1;
  const f: Flight = { kind: 'wheel', el, x: p.x + (x / d) * 0.8, y: p.y + 0.15, z: p.z + (z / d) * 0.8, vx: (x / d) * WHEEL_MPS, vy: 0, vz: (z / d) * WHEEL_MPS, born: worldNow(), life: 1500, r: 1.5, hit: new Set(), worth: 0.8, by: 'player', size: 1 };
  flights.push(f);
  wheels.push({ f, home: false });
  sound('hurl', p, 1.5, 26);
  slash(1.6, p);
}
const wheel: Deed = {
  done(b, landed) { if (landed && !b.heavy && ++blows % 3 === 0) letsFly(bladeHolds() ?? inHand()); },
  step(dt) {
    const p = me(), now = worldNow();
    for (let i = wheels.length - 1; i >= 0; i--) {
      const w = wheels[i], { f } = w;
      if (!p || f.over || !flights.includes(f)) { wheels.splice(i, 1); continue; }
      const age = now - f.born;
      if (!w.home && age > OUT_MS) { w.home = true; f.hit.clear(); }
      if (!w.home) { const k = Math.exp(-dt * 3.2); f.vx *= k; f.vz *= k; continue; }
      const x = p.x - f.x, y = p.y + 0.1 - f.y, z = p.z - f.z, d = Math.hypot(x, y, z) || 1, k = 1 - Math.exp(-dt * 9);
      f.vx += ((x / d) * WHEEL_MPS - f.vx) * k; f.vy += ((y / d) * WHEEL_MPS - f.vy) * k; f.vz += ((z / d) * WHEEL_MPS - f.vz) * k;
      if (d > 1.3) continue;
      f.over = true;
      flights.splice(flights.indexOf(f), 1);
      if (f.el !== 'steel' && f.el !== 'dust' && f.el !== 'water') lightBlade(f.el);
      show('motes', f.el, eye.hand, 320, 1);
      sound('parry', p, 1.6, 16);
    }
  },
  clear() { for (const { f } of wheels) f.life = 0; wheels.length = blows = 0; },
};

// ---- steel and pull: the blade has a line on it
const REEL_M = 17, REEL_MS = 190;
let reeled: { e: Mob; at: number } | null = null;
const strikeHome = (e: Mob) => {
  const p = me(), el = bladeHolds();
  if (!p || e.dyingUntil) return;
  const way = { x: e.position.x - p.x, z: e.position.z - p.z, y: 0.1 };
  show('burst', el ?? 'steel', middle(e, heightOf(e)), 300, 1.6);
  bites(e, 'edge', 4);
  shake(1.6, true);
  e.liftedUntil = 0; // it was the line that held it up: that is no void to burst
  breakIt(e, way);
  world.hurt(e, world.blow('player') * 1.9, { el, by: 'player', arm: true, force: 4, from: p, stagger: 1100 });
};
const reel: Deed = {
  down(b, _n, taken) {
    const p = me(), e = b.heavy && !taken && !carried() && !reeled ? aimed(REEL_M, 0.22, mayStrike) : null;
    if (!p || !e || flat(e.position, p) < 3.4 + bodyRadius(e)) return false;
    show('bolt', 'void', { ...eye.hand }, 260, 0.7, middle(e, heightOf(e)));
    sound('hookShot', p, 0.8, 34);
    // It comes to the blade; one too great to be moved is a wall to pull on, and the player goes to it.
    if (grip(e)) { reeled = { e, at: worldNow() }; slash(2.4, p); return true; }
    return carryTo(e, REEL_MS, 0.5, () => strikeHome(e));
  },
  step(dt) {
    const p = me();
    if (!reeled || !p) return;
    const { e, at } = reeled, u = (worldNow() - at) / REEL_MS, d = Math.hypot(eye.dir.x, eye.dir.z) || 1, r = 1.5 + bodyRadius(e);
    const near = heldAt(e, p.x + (eye.dir.x / d) * r, p.y - 0.3, p.z + (eye.dir.z / d) * r, 1 - Math.exp(-dt * 17));
    if (near && u < 1.25) return;
    putDown(e);
    reeled = null;
    if (near) strikeHome(e);
  },
  clear() { if (reeled) putDown(reeled.e); reeled = null; },
};

// ---- steel and wild: one string ends and the next begins at another's throat
const HOPS = 3;
let hopping = 0;
function hop(left: number, been: Set<Mob>) {
  const p = me();
  if (!left || !p) return;
  const all = nearest(p, 10, undefined, 4).filter((e) => !e.dyingUntil && e.health > 0), e = all.find((o) => !been.has(o)) ?? (been.size === 1 ? all[0] : undefined);
  if (!e) return;
  been.add(e);
  hopping = worldNow() + 500;
  show('depart', bladeHolds() ?? 'steel', { ...p }, 260, 0.9);
  if (!carryTo(e, 120, 0.7, () => {
    const el = bladeHolds();
    claw(e);
    slash(2, e.position);
    bites(e, 'claw', 3);
    world.hurt(e, world.blow('player') * 0.8, { el, by: 'player', force: 3, stagger: 500 });
    grow(e);
    if (el) lightUp(e, el, 'player', 0.6);
    later(70, () => hop(left - 1, been));
  })) return;
  sound('swing:heavy', p, 1.5, 22);
}
const rampage: Deed = { done(b, landed) { if (landed && b.finisher && !b.heavy && worldNow() >= hopping) hop(HOPS, new Set()); }, clear() { hopping = 0; } };

// ---- steel and many: there was nobody there
const THERE_MS = 9000;
let gone = 0;
/** A blow is about to land: a shade takes it, and gives it back. */
export function nobodyThere(): boolean {
  const now = worldNow(), p = me();
  if (!p || now < gone) return false;
  gone = now + THERE_MS;
  const e = nearest(p, 7, undefined, 5)[0] ?? null, el = bladeHolds(), at = { x: p.x, y: p.y - 0.9, z: p.z }, to = e ? e.position : { x: p.x + eye.dir.x, z: p.z + eye.dir.z };
  shade({ ...at, act: 'strike', yaw: facing(at, to), el: el ?? 'steel', ms: 760 });
  show('ring', el ?? 'steel', at, 460, 2.6);
  sound('parry', p, 0.7, 26);
  const x = p.x - to.x, z = p.z - to.z, d = Math.hypot(x, z) || 1;
  if (!carried()) carryTo({ x: p.x + (x / d) * 2.6, y: p.y, z: p.z + (z / d) * 2.6 }, 130, 0.1, () => {});
  if (e) {
    e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + 1700);
    e.windupUntil = 0;
    later(230, () => { if (e.dyingUntil) return; world.hurt(e, world.blow('player') * 1.6, { el, by: 'player', force: 3, from: at, stagger: 1500 }); bites(e, 'edge', 4); show('burst', el ?? 'steel', middle(e, heightOf(e)), 280, 1.2); if (el) lightUp(e, el); });
  }
  return true;
}
const nobody: Deed = { clear() { gone = 0; } };
/** Whether the next blow finds a shade, for the look of it. */
export const slipReady = () => worldNow() >= gone;

// ---- weave and pull: what bursts gets up and walks
let held: Cast | null = null;
const twister: Deed = {
  meets(e, _way, b, burst) { if (!b.heavy) return; if (!burst) held ??= cast(holding(e)); else if (held) { whirl(held, onFloor(e.position), 5200); held = null; } },
  done() { held = null; },
  clear() { held = null; },
};

// ---- weave and wild: it catches, and so do they
const COAT_MS = 5000;
/** What the player has caught of what they struck, until when. */
export const coat: { el: Cast | null; until: number } = { el: null, until: 0 };
const bowled = new Map<Mob, number>();
let was: { x: number; z: number } | null = null;
function catchFrom(e: Mob) {
  const el = cast(holding(e)), p = me();
  if (!el || !p) return;
  if (coat.el !== el || worldNow() > coat.until) { show('burst', el, { x: p.x, y: p.y + 0.1, z: p.z }, 380, 1.6); sound(el === 'fire' ? 'ignite' : 'rune', p, 0.8, 24); }
  Object.assign(coat, { el, until: worldNow() + COAT_MS });
}
const wildfire: Deed = {
  // A heavy takes it out of them, so it is caught before.
  meets(e, _w, b, burst) { if (b.heavy && !burst) catchFrom(e); },
  met(e, _w, b) { if (!b.heavy) catchFrom(e); },
  step(dt) {
    const p = me(), now = worldNow(), { el } = coat;
    if (!p || !el) return;
    if (now > coat.until) { coat.el = null; bowled.clear(); was = null; return; }
    const mps = was && dt > 0 ? Math.hypot(p.x - was.x, p.z - was.z) / dt : 0;
    was = { x: p.x, z: p.z };
    if (mps < 4) return;
    for (const e of nearest(p, 1.7, undefined, 2.5)) {
      if (now - (bowled.get(e) ?? -Infinity) < 1300) continue;
      bowled.set(e, now);
      world.hurt(e, world.blow('player') * 0.7, { el, by: 'player', force: 4, stagger: 1200 });
      slideMob(e, e.position.x - p.x, e.position.z - p.z, 3.4, now, 1.6);
      lightUp(e, el);
      show('burst', el, middle(e, heightOf(e)), 320, 1.5);
      bites(e, 'blunt', 3);
    }
  },
  clear() { coat.el = null; bowled.clear(); was = null; },
};

// ---- weave and many: every spell is answered
const ANSWERS_MS = 1000;
let answered = 0;
const duet: Deed = {
  thrown(el) {
    const p = me(), now = worldNow();
    if (!p || now < answered) return false;
    answered = now + ANSWERS_MS;
    const el2 = nextOf(el), on = aimed(34, 0.5), side = Math.random() < 0.5 ? 1 : -1, at = { x: p.x - eye.dir.z * side * 1.7, y: p.y - 0.9, z: p.z + eye.dir.x * side * 1.7 };
    shade({ ...at, act: 'cast', yaw: facing(at, { x: at.x + eye.dir.x, z: at.z + eye.dir.z }), el: el2, ms: 800 });
    // Late enough for the first to have landed: the two meet in the body.
    const far = on ? flat(on.position, p) : 12;
    later(260 + far * 18, () => QUICK[el2](0.6, on && !on.dyingUntil ? on : null, { x: at.x, y: at.y + 1.4, z: at.z }));
    return false;
  },
  clear() { answered = 0; },
};

// ---- pull and wild: they come along, and go on without you
const dragged: Mob[] = [];
let raked = 0;
/** Where the roll began, and which way it goes. */
const roll = { x: 0, z: 0, way: 0 };
const landslide: Deed = {
  rolls() {
    const p = me();
    dragged.length = 0;
    if (!p) return;
    for (const e of nearest(p, 3.6, undefined, 3)) if (dragged.length < 5 && !isLoose(e) && grip(e)) dragged.push(e);
    raked = worldNow();
    Object.assign(roll, { x: p.x, z: p.z, way: Math.atan2(eye.dir.z, eye.dir.x) });
    if (dragged.length) { show('ring', 'void', { x: p.x, y: p.y - 0.85, z: p.z }, 420, 3.6); sound('hurl', p, 0.6, 30); }
  },
  rolling() {
    const p = me();
    if (!p || !dragged.length) return;
    const u = Math.min(1, (worldNow() - raked) / 130), x = p.x - roll.x, z = p.z - roll.z;
    if (x * x + z * z > 0.1) roll.way = Math.atan2(z, x);
    dragged.forEach((e, i) => { const a = roll.way + (i - (dragged.length - 1) / 2) * 0.75, r = 1.25 + bodyRadius(e); heldAt(e, p.x + Math.cos(a) * r, p.y + 0.1 + (i % 2) * 0.35, p.z + Math.sin(a) * r, 0.25 + 0.5 * u); });
  },
  rolled() {
    const p = me(), a = roll.way, n = dragged.length;
    if (p && n) { show('burst', 'dust', { x: p.x + Math.cos(a), y: p.y - 0.3, z: p.z + Math.sin(a) }, 360, 2.4); shake(1.2); }
    dragged.splice(0).forEach((e, i) => { const b = a + (i - (n - 1) / 2) * 0.22; if (!e.dyingUntil) fling(e, { x: Math.cos(b), z: Math.sin(b), y: 0.05 }, 'player', 1.3); });
  },
  clear() { for (const e of dragged.splice(0)) putDown(e); },
};

// ---- pull and many: nobody you throw comes down
const CATCHES = 2;
let caught = new WeakMap<Mob, { n: number; at: number }>();
function catches(e: Mob) {
  const c = caught.get(e), now = worldNow(), n = c && now - c.at < 4000 ? c.n : 0;
  if (n >= CATCHES) { caught.delete(e); return; }
  caught.set(e, { n: n + 1, at: now });
  later(300, () => {
    const p = me();
    if (!p || e.dyingUntil || !(e.health > 0) || !inFlight(e)) return;
    const to = nearest(e.position, 14, e, 6).find((o) => flat(o.position, e.position) > 2.4), at = { x: e.position.x, y: (onFloor(e.position)).y, z: e.position.z };
    // With nobody left to be thrown at, back to the hand that threw it.
    const aim = to?.position ?? p;
    shade({ ...at, act: 'strike', yaw: facing(at, aim), el: bladeHolds() ?? 'void', ms: 560 });
    show('ring', 'void', { ...at, y: e.position.y - 0.3 }, 360, 1.8);
    sound('hurl', e.position, 1.3, 30);
    fling(e, { x: aim.x - e.position.x, z: aim.z - e.position.z, y: 0.06 }, 'player', 1.2);
  });
}
const catching: Deed = { step() { throws.told = catches; }, clear() { throws.told = null; caught = new WeakMap(); } };

// ---- wild and many: they run with you
const HUNT_MS = 6000, MOST = 3, HOUND_MPS = 13;
const hounds: { f: Flight; to: Mob | null; bit: Map<Mob, number> }[] = [];
let loosed = 0;
function looses(b: Blow) {
  const p = me(), now = worldNow();
  if (!p || now < loosed || hounds.length >= MOST) return;
  loosed = now + 900;
  const side = hounds.length % 2 ? 1 : -1, el = bladeHolds() ?? inHand();
  const f: Flight = { kind: 'beast', el, x: p.x - b.dir.z * side * 1.1, y: p.y - 0.4, z: p.z + b.dir.x * side * 1.1, vx: b.dir.x * HOUND_MPS, vy: 0, vz: b.dir.z * HOUND_MPS, born: now, life: HUNT_MS, r: 0.85, hit: new Set(), worth: 0.4, by: 'player', size: 0.8 };
  flights.push(f);
  hounds.push({ f, to: null, bit: new Map() });
  sound('aggroGrowl', p, 1.5, 26);
}
const hunt: Deed = {
  done(b, landed) { if (landed && (b.finisher || b.heavy)) looses(b); },
  step(dt) {
    const p = me(), now = worldNow();
    for (let i = hounds.length - 1; i >= 0; i--) {
      const h = hounds[i], { f } = h;
      if (!p || f.over || !flights.includes(f)) { hounds.splice(i, 1); continue; }
      for (const id of f.hit) { const e = h.to; if (e?.id === id) { h.bit.set(e, now); h.to = null; } }
      f.hit.clear();
      for (const [e, at] of h.bit) if (now - at < 1300 && !e.dyingUntil) f.hit.add(e.id); else h.bit.delete(e);
      if (!h.to || h.to.dyingUntil || !(h.to.health > 0) || h.bit.has(h.to)) h.to = nearest(f, 14, undefined, 5).find((e) => !h.bit.has(e)) ?? null;
      // With nobody to hunt it runs round its master.
      const a = now * 0.0022 + i * 2.1, x = (h.to ? h.to.position.x : p.x + Math.cos(a) * 3.2) - f.x, z = (h.to ? h.to.position.z : p.z + Math.sin(a) * 3.2) - f.z, d = Math.hypot(x, z) || 1, k = 1 - Math.exp(-dt * 6);
      f.vx += ((x / d) * HOUND_MPS - f.vx) * k; f.vz += ((z / d) * HOUND_MPS - f.vz) * k;
    }
  },
  clear() { for (const { f } of hounds) f.life = 0; hounds.length = 0; loosed = 0; },
};

export const BOND_DEEDS: Readonly<Record<Bond, Deed>> = {
  'steel-weave': wheel, 'steel-pull': reel, 'steel-wild': rampage, 'steel-many': nobody, 'weave-pull': twister,
  'weave-wild': wildfire, 'weave-many': duet, 'pull-wild': landslide, 'pull-many': catching, 'wild-many': hunt,
};

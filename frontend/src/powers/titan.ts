// titan.ts: the two Hearts won from the bosses, and what the player does while one is awake: the giant's every step and blow strikes the
// ground, and the dragon flies, breathes fire and throws it. The body itself is form.ts.
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { getInput } from '../input/inputState.ts';
import { isHeavyHeld } from '../game/heavyAttack.ts';
import { bodyRadius, slideMob } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Point } from '../types/place.ts';
import { fling, heightOf } from './bodies.ts';
import { awake, cursed, woken } from './build.ts';
import { bladeHolds } from './caster.ts';
import { along, breakIt, grow, inOpen, lightUp, mayStrike, nearest, onOpenGround, opens, rings, woundDragon, world } from './deeds.ts';
import { eye } from './eye.ts';
import { ownHero } from '../game/heroes.ts';
import { TALL, THIMBLE, flight, form } from './form.ts';
import { soar, wingsOff } from './soar.ts';
import { S, ahead, me, onFloor, shake, wave, type Blow, type Deed } from './runes/kit.ts';
import { GREAT_MS, great } from './runes/steel.ts';
import { QUICK, aimed, floorAt } from './spells.ts';
import { later, lay, middle, show } from './stage.ts';
import { pounds, slash, sound } from './weight.ts';

const under = (p: Point) => { const g = floorAt(p.x, p.z, p.y); return g === null ? null : p.y - 0.9 - g; };

// ---- the giant
/** How high the roof is over the feet: 99 under the sky, and under a tree, which hides no more than one side. */
function roofOver(p: Point) {
  const hits = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].map(([x, z]) => GameMethods.castWorldRay?.({ x: p.x + x, y: p.y + 0.5, z: p.z + z }, { x: 0, y: 1, z: 0 }, TALL * 1.9)?.toi ?? Infinity).sort((a, b) => a - b);
  return hits[3] < Infinity ? hits[0] + 1.4 : 99;
}
const STRIDE_M = 4.6, REACH_M = 10, OVER_M = 2.1;
let walked = 0, foot = 1, fell = 0, lastX = 0, lastZ = 0, room = 99, looked = 0;
/** A foot comes down at `at`: `k` 1 for a step, 3 for a landing. */
function stamp(at: Point, k: number) {
  const r = 2.6 + 1.7 * k;
  show('ring', 'dust', at, 420 + 90 * k, r);
  show('burst', 'dust', at, 420 + 120 * k, r * 0.55);
  pounds(at, k > 2 ? 5 : 2);
  wave(at, r, 0.35 + 0.5 * k, null, { force: 2 + k, toss: 0.5 + 0.5 * k, stagger: 400 + 200 * k });
  if (k > 2) shake(2.4);
}
export const giant: Deed & { wakes?(): void } = {
  wakes() { walked = fell = 0; const p = me(); if (p) { lastX = p.x; lastZ = p.z; later(420, () => { const at = me(); if (at) stamp(onFloor(at), 3); }); } },
  step() {
    const p = me();
    if (!p) return;
    const now = worldNow(), up = under(p) ?? 0, went = Math.hypot(p.x - lastX, p.z - lastZ);
    if (went < 6 && up < 0.6) walked += went;
    lastX = p.x; lastZ = p.z;
    if (walked > STRIDE_M) {
      walked = 0; foot = -foot;
      const f = Math.hypot(eye.dir.x, eye.dir.z) || 1;
      stamp(ahead(p, { x: (-eye.dir.z / f) * foot, z: (eye.dir.x / f) * foot }, 0.8), 1);
    }
    // From a leap it comes down on them.
    if (up > 1.6) fell = Math.max(fell, up); else if (up < 0.4 && fell) { if (form.tall > 2) stamp(onFloor(p), 3); fell = 0; }
    // Under a roof it stands as tall as the roof lets it.
    if (now > looked) { looked = now + 250; room = roofOver(p); }
  },
  /** The blade goes round at the height of their chests; a great one comes down, and the ground opens before it. */
  down(b: Blow, _n: number, taken: boolean) {
    const p = me();
    if (!p || taken) return false;
    const el = bladeHolds(), blow = world.blow('player'), k = form.tall / TALL, reach = Math.max(4, REACH_M * k), at = onFloor(p);
    slash(3, p);
    if (b.heavy) {
      const line = 7 + 11 * k;
      const seen = new Set<Mob>();
      let open: Point | null = at; // how far it has come, until a wall ends it
      shake(3);
      for (let m = 2.5, i = 0; m < line; m += 1.9, i++) later(i * 34, () => {
        const to = open &&= ahead(open, b.dir, i ? 1.9 : m, true);
        if (!to) return;
        show('burst', 'dust', to, 560, 3.6); show('ring', el ?? 'dust', to, 520, 4.6);
        if (el) show('burst', el, { ...to, y: to.y + 1 }, 460, 3.4);
        if (i % 2 === 0) show('flash', el ?? 'steel', { ...to, y: to.y + 0.8 }, 180, 2.4);
        if (i % 3 === 0) pounds(to, 4);
        for (const e of onOpenGround(to, 2.8, undefined, undefined, mayStrike)) {
          if (seen.has(e)) continue;
          seen.add(e);
          breakIt(e, { x: b.dir.x, z: b.dir.z, y: 0.5 });
          world.hurt(e, blow * 3.2, { el, by: 'player', arm: true, force: 6, from: { x: to.x - b.dir.x * 2, y: to.y, z: to.z - b.dir.z * 2 }, toss: 2.4, stagger: 1300 });
        }
        if (woundDragon(to, 2.4, blow * 1.1, el ?? 'steel')) GameMethods.powers?.onDragon();
      });
      return true;
    }
    Object.assign(great, { el: el ?? 'steel', at: worldNow(), side: great.side === 1 ? -1 : 1, reach, over: OVER_M * k - 0.5 });
    great.dir.copy(b.dir);
    for (const e of inOpen(p, reach, 6, mayStrike)) {
      const x = e.position.x - p.x, z = e.position.z - p.z, d = Math.hypot(x, z) || 1, ahead = (x * b.dir.x + z * b.dir.z) / d, side = ((x * -b.dir.z + z * b.dir.x) / d) * great.side;
      if (ahead < -0.1 && d > 2 + bodyRadius(e)) continue;
      later(GREAT_MS * (0.25 + 0.25 * (1 - side)), () => {
        world.hurt(e, blow * (b.finisher ? 2.1 : 1.4), { el, by: 'player', arm: true, force: 5, from: p, toss: 1.7, stagger: 900 });
        grow(e);
        if (el) lightUp(e, el);
      });
    }
    woundDragon({ x: p.x + b.dir.x * 6, y: p.y + 2, z: p.z + b.dir.z * 6 }, 5, blow * 1.8, el ?? 'steel', false, p);
    later(GREAT_MS * 0.5, () => { shake(1.4); show('ring', 'dust', at, 380, reach * 0.8); });
    return true;
  },
  thrown(el) { later(70, () => QUICK[el](2)); return false; },
  rolled() { const p = me(); if (p) stamp(onFloor(p), 2); },
};

// ---- the dragon
const BREATH = { m: 24, wide: 0.27, everyMs: 110, worth: 0.42, forMs: 700 }, GUST_M = 7;
let burnt = 0, rang = 0;
const _way = new THREE.Vector3(), _to = new THREE.Vector3(), _c = new THREE.Vector3(), _mouth = new THREE.Vector3();
/** The breath as it is drawn (fx/held.ts): out of the mouth, the way of the look, and how far off it meets the ground. */
export const breath = { on: false, from: _mouth, dir: _way, lands: Infinity };
/** And those of friends, said anew each frame by whoever draws one (fx/WornDragon.tsx). */
export const breaths: { from: THREE.Vector3; dir: THREE.Vector3 }[] = [];
/** The mouth, and from it to where the look ends. */
function aim() {
  const p = me();
  if (!p) return false;
  const m = form.mouth ?? { x: p.x + eye.dir.x * 2, y: p.y + 0.8, z: p.z + eye.dir.z * 2 };
  _mouth.set(m.x, m.y, m.z);
  // Whom the look is near, for they are far below it; else where it ends.
  const on = aimed(30, 0.62);
  if (on) { const c = middle(on, heightOf(on)); _to.set(c.x, c.y, c.z); } else {
    const hit = GameMethods.castWorldRay?.(eye.at, eye.dir, 40);
    _to.copy(eye.dir).multiplyScalar(Math.max(7, hit?.toi ?? 40)).add(eye.at);
  }
  _way.subVectors(_to, _mouth).normalize();
  return true;
}
export const dragon: Deed & { wakes?(): void } = {
  wakes() { form.vx = form.vz = 0; form.vy = 13; form.breathesUntil = 0; form.threwAt = -Infinity; sound('aggroGrowl:dragon', me() ?? eye.at, 1.15, 70); },
  step() {
    const now = worldNow();
    if (isHeavyHeld()) form.breathesUntil = Math.max(form.breathesUntil, now + 90);
    breath.on = now < form.breathesUntil && form.dragon > 0.5 && aim();
    if (!breath.on || now < burnt) return;
    burnt = now + BREATH.everyMs;
    const blow = world.blow('player') * BREATH.worth;
    for (const e of nearest(_mouth, BREATH.m, undefined, 14)) {
      const c = middle(e, heightOf(e));
      _c.set(c.x - _mouth.x, c.y - _mouth.y, c.z - _mouth.z);
      if (_c.length() > BREATH.m || _c.angleTo(_way) - Math.atan(bodyRadius(e) / Math.max(0.5, _c.length())) > BREATH.wide || !opens(_mouth, e)) continue;
      world.hurt(e, blow, { el: 'fire', by: 'player', quiet: true });
      lightUp(e, 'fire', 'player', 0.5);
      slideMob(e, _way.x, _way.z, 0.16, now);
    }
    woundDragon(_c.copy(_way).multiplyScalar(8).add(_mouth), 6, blow, 'fire', true, _mouth);
    const hit = GameMethods.castWorldRay?.(_mouth, _way, BREATH.m);
    breath.lands = hit?.toi ?? Infinity;
    if (now >= rang && along(_mouth, _way, hit?.toi ?? BREATH.m, rings) !== null) rang = now + 600; // a mission's own thing in it takes a blow now and then
    if (hit) lay('fire', _c.copy(_way).multiplyScalar(hit.toi).add(_mouth), 2.6, 3200, 'player');
  },
  thrown(el) { later(70, () => QUICK[el](1.8, null, form.mouth ?? undefined)); return false; },
  /** A beat of the wings throws back everyone round it. */
  rolls() {
    const p = me();
    if (!p) return;
    const at = onFloor(p);
    show('ring', 'dust', at, 520, GUST_M); show('burst', 'dust', at, 520, 3);
    sound('hurl', p, 0.6, 40);
    for (const e of nearest(at, GUST_M, undefined, 6).filter((m) => opens(p, m))) {
      const x = e.position.x - p.x, z = e.position.z - p.z, d = Math.hypot(x, z) || 1;
      world.hurt(e, world.blow('player') * 0.7, { el: null, by: 'player', force: 5, from: at, stagger: 700 });
      if (!e.dyingUntil) fling(e, { x: x / d, y: 0.35, z: z / d }, 'player', 1.2);
    }
  },
  clear() { breath.on = false; },
};
/** The attack key, while the player is a dragon: a press breathes, for as long as it is held, and what was held long is let go as one great ball. */
export function strikes(heavy: boolean): boolean {
  if (!woken('dragon')) return false;
  const now = worldNow(), p = me();
  if (p) GameMethods.strikeCrates?.(p.x, p.z, Math.atan2(eye.dir.x, eye.dir.z), 6);
  if (!heavy) { form.breathesUntil = now + BREATH.forMs; sound('dragonBreath', eye.at, 1.15, 45); return true; }
  form.threwAt = now;
  form.breathesUntil = 0;
  later(120, () => { if (!aim()) return; QUICK.fire(4, aimed(38, 0.62), { x: _mouth.x, y: _mouth.y, z: _mouth.z }); shake(1.6); });
  return true;
}

/** Whether the dragon, or a beast with wings, has the player in the air, and the way it carries them this frame, m/s. */
export function flies(yaw: number, pitch: number, live: boolean, wet: boolean, dt: number): Point | null {
  const s = S(), beast = s.beastFormActive && !wet ? s.activeBeastForm : null, p = beast || woken('dragon') ? me() : null;
  if (!beast) wingsOff();
  if (!p) return null;
  const i = getInput(), on = live ? 1 : 0, keys = { ahead: on * (+i.moveF - +i.moveB), side: on * (+i.moveR - +i.moveL), up: live && i.kite };
  if (beast) return soar(keys, yaw, pitch, { element: beast, under: under(p), first: !!s.coach, beats: (rate) => sound('wingFlap', p, rate, 30) }, dt);
  return flight(keys, yaw, pitch, under(p), { tires: awake.until - worldNow() < 1500, wet }, dt);
}

/** A giant in a tunnel two metres high: still a giant to whoever draws one (fight/FightHero.tsx), and his head out of the rock. */
const LEAST = 1.15;
/** The body goes to what the Heart makes of it, and comes back. A beast's is its own, whatever the hero's was. */
export function stepForm(dt: number) {
  const own = S().beastFormActive ? 1 : ownHero().tall, tall = woken('giant') ? Math.max(LEAST, Math.min(TALL, room / 1.9)) : cursed('small') && !S().beastFormActive ? THIMBLE * own : own, winged = woken('dragon') ? 1 : 0;
  form.tall += (tall - form.tall) * (1 - Math.exp(-dt * (tall > form.tall ? 5.5 : 7)));
  if (Math.abs(tall - form.tall) < 0.01) form.tall = tall;
  form.dragon += (winged - form.dragon) * (1 - Math.exp(-dt * 7));
  if (Math.abs(winged - form.dragon) < 0.01) form.dragon = winged;
  if (!winged) breath.on = false;
}
export function clearForm() { form.tall = ownHero().tall; form.dragon = 0; form.mouth = null; breath.on = false; }

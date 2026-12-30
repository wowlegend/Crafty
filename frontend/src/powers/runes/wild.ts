// wild.ts: the family of the beast: you bite, you leap, you knock them down, and you take back what they cost you.
import type { Mob } from '../../ecs/entity.ts';
import { mobsQuery } from '../../ecs/world.ts';
import { bossCombat, type BossCombat } from '../../game/bossCombat.ts';
import { slideMob } from '../../game/mobSlide.ts';
import type { Point } from '../../types/place.ts';
import { worldNow } from '../../game/worldClock.ts';
import { carried, carryTo } from '../carry.ts';
import { MANA, bladeHolds, emptyBlade, feed, inHand } from '../caster.ts';
import { breakIt, breaks, lightUp, mayStrike, nearest, woundDragon, world } from '../deeds.ts';
import type { Cast } from '../elements.ts';
import type { Place } from '../runes.ts';
import { eye } from '../eye.ts';
import { aimed } from '../spells.ts';
import { flights, later, show, stage } from '../stage.ts';
import { S, flat, me, onFloor, shake, wave, type Deed } from './kit.ts';
import { bites, goesOff, pounds, sound } from '../weight.ts';

let row = 0, rowAt = 0;
let rush = 0;
const rammed = new Set<Mob>();
/** Seeds: what sticks to a body, the dragon's too, until something breaks. */
export const seeds = new Map<Mob | BossCombat, { el: Cast; n: number }[]>();
export const plant = (e: Mob | BossCombat, el: Cast, n: number) => { const l = seeds.get(e) ?? []; if (l.length < 3 + n) l.push({ el, n }); seeds.set(e, l); };
/** Where the `i`th on it is: on the dragon, in the part of it that is nearest the player. */
function seedAt(e: Mob | BossCombat, i: number): Point {
  if (e !== bossCombat) return { x: e.position.x, y: e.position.y + 0.3, z: e.position.z };
  const p = me() ?? e.position, [at] = [...bossCombat.hitPoints].sort((a, b) => flat(a, p) - flat(b, p)), a = i * 2.4;
  return { x: at.x + Math.cos(a) * 0.9, y: at.y + 0.5 * Math.sin(a * 1.7), z: at.z + Math.sin(a) * 0.9 };
}

let glowed = 0;
/** What sticks to a body falls with it. Until then it glows there now and then. */
export function stepSeeds() {
  const now = worldNow(), glows = now - glowed > 650, was = stage.hush;
  if (glows) glowed = now;
  for (const [e, l] of seeds) {
    if (e === bossCombat ? !bossCombat.active || !(bossCombat.health > 0) : (e as Mob).dyingUntil || !mobsQuery.entities.includes(e as Mob)) { seeds.delete(e); continue; }
    if (!glows) continue;
    stage.hush = true; // for the one who has to break it
    l.forEach((s, i) => show('motes', s.el, seedAt(e, i), 520, 0.6));
    stage.hush = was;
  }
}

/** Something broke: every seed there is goes off, one after another. */
export function burstSeeds() {
  let i = 0;
  for (const [e, l] of [...seeds]) for (const [k, s] of l.entries()) later(60 + i++ * 70, () => {
    const at = seedAt(e, k);
    show('burst', s.el, at, 420, 2);
    show('ring', s.el, onFloor(at), 420, 2.8);
    goesOff(s.el, 1 + 0.3 * s.n, at);
    wave(at, 2.8, 0.7 + 0.15 * s.n, s.el, { force: 3, toss: 0.5, stagger: 400 });
  });
  seeds.clear();
}
// Whichever rune or Heart strikes the blow: the leap, the slam and the giant's arm break too. One on a body with seeds in it sets them off though it breaks nothing.
breaks.hear = (e, any) => { if (any ? seeds.size : seeds.has(e)) burstSeeds(); };

export const claw = (e: Mob) => {
  const p = me();
  if (!p) return;
  const dx = e.position.x - p.x, dz = e.position.z - p.z;
  for (const [i, t] of [-0.9, -0.6, -0.3].entries()) later(i * 25, () => show('crescent', bladeHolds() ?? 'steel', { x: e.position.x - dx * 0.12, y: e.position.y + 0.65 - i * 0.22, z: e.position.z - dz * 0.12 }, 240, 1, { x: dx, y: t, z: dz }));
};

export const wild: Record<Place, Deed> = {
  /** Bite: every fourth blow in a row is a leaping bite that heals, and sets off the seeds it meets. */
  blow: {
    done(b, landed, n) {
      const now = worldNow();
      if (!landed || b.heavy) return;
      row = now - rowAt < 2600 ? row + 1 : 1;
      rowAt = now;
      if (row < 4) return;
      row = 0;
      const e = aimed(8, 0.8) ?? nearest(eye.at, 6)[0];
      if (!e) return;
      carryTo(e, 130, 0.5, () => {
        claw(e);
        sound('aggroGrowl', e.position, 0.75, 30);
        bites(e, 'bite', 4);
        if (seeds.has(e)) burstSeeds();
        world.hurt(e, world.blow('player') * (1.7 + 0.35 * n), { el: bladeHolds(), by: 'player', force: 4, stagger: 700 });
        S().healPlayer?.(Math.round(S().maxHealth * (0.05 + 0.02 * n)));
        shake(1.4, true);
      });
    },
    clear() { row = 0; },
  },
  /** Pounce: a heavy with nobody in reach leaps ten metres onto whoever is in view. */
  heavy: {
    down(b, n, taken) {
      if (!b.heavy || taken || carried()) return false;
      const e = aimed(10 + n, 0.3, mayStrike), p = me();
      if (!e || !p || flat(e.position, p) < 3.6) return false;
      const from = { ...p };
      if (!carryTo(e, 300, 2.2, () => {
        const q = me();
        if (!q) return;
        const at = { x: q.x, y: q.y - 0.85, z: q.z }, el = bladeHolds();
        show('burst', 'dust', at, 420, 3);
        show('ring', el ?? 'steel', at, 520, 4.5);
        claw(e);
        pounds(at, 5);
        bites(e, 'claw', 4);
        let any = breakIt(e, { x: e.position.x - from.x, z: e.position.z - from.z, y: 0.1 });
        world.hurt(e, world.blow('player') * (2 + 0.35 * n), { el, by: 'player', arm: true, force: 5, from: at, toss: 1, stagger: 1000 });
        for (const o of nearest(at, 3.2, e, 3, mayStrike)) { if (breakIt(o, { x: o.position.x - at.x, z: o.position.z - at.z })) any = true; world.hurt(o, world.blow('player') * 1.1, { el, by: 'player', arm: true, force: 4, from: at, toss: 1.2, stagger: 800 }); }
        if (any) { feed(MANA.burst); emptyBlade(); }
      })) return false;
      sound('aggroGrowl', p, 0.9, 30);
      return true;
    },
  },
  /** Seed: the spell sticks to a body, and a break sets off every one. */
  spell: {
    thrown(el, n) {
      const v = 34;
      flights.push({ kind: 'seed', el, x: eye.hand.x, y: eye.hand.y, z: eye.hand.z, vx: eye.dir.x * v, vy: eye.dir.y * v + 1, vz: eye.dir.z * v, born: worldNow(), life: 1300, r: 0.7, hit: new Set(), worth: 0.4, by: 'player', size: n });
      const e = aimed(34, 0.09);
      if (e) { const f = flights[flights.length - 1], x = e.position.x - f.x, y = e.position.y + 0.5 - f.y, z = e.position.z - f.z, d = Math.hypot(x, y, z) || 1; f.vx = (x / d) * v; f.vy = (y / d) * v + 0.8; f.vz = (z / d) * v; }
      sound('ignite', eye.hand, 1.6, 16);
      return true;
    },
    onDragon() { if (seeds.has(bossCombat)) burstSeeds(); },
    clear() { seeds.clear(); },
  },
  /** Stampede: it runs ahead of you as a herd. */
  great: {
    replaces: () => true,
    sent(el, _on, n) {
      const p = me(), d = Math.hypot(eye.dir.x, eye.dir.z) || 1, dx = eye.dir.x / d, dz = eye.dir.z / d;
      if (!p) return;
      sound('slam', p, 1.4, 40);
      shake(1.2);
      for (let i = 0; i < 3 + n; i++) {
        const side = (i - (2 + n) / 2) * 1.35;
        later(Math.abs(side) * 45, () => flights.push({ kind: 'beast', el, x: p.x - dz * side + dx * 1.2, y: p.y - 0.4, z: p.z + dx * side + dz * 1.2, vx: dx * 17, vy: 0, vz: dz * 17, born: worldNow(), life: 1150, r: 0.95, hit: new Set(), worth: 0.9 + 0.2 * n, by: 'player', size: 1 }));
      }
    },
  },
  /** Ram: you knock down what you roll into. */
  dodge: {
    rolls() { rammed.clear(); },
    rolling(n) {
      const p = me();
      if (!p) return;
      for (const e of nearest(p, 1.5, undefined, 2, mayStrike)) {
        if (rammed.has(e)) continue;
        rammed.add(e);
        world.hurt(e, world.blow('player') * (0.65 + 0.2 * n), { el: null, by: 'player', force: 4, stagger: 1100 + 200 * n });
        slideMob(e, e.position.x - p.x, e.position.z - p.z, 3 + n, worldNow(), 1.4);
        show('burst', 'dust', { x: e.position.x, y: e.position.y, z: e.position.z }, 320, 1.6);
        bites(e, 'blunt', 4);
      }
    },
  },
  /** Hide: what strikes you takes your element. */
  guard: {
    hurt(by, amount, n) {
      if (!by) return;
      const el = bladeHolds() ?? inHand(), dealt = amount * (0.6 + 0.4 * n);
      show('burst', el, { x: by.position.x, y: by.position.y + 0.5, z: by.position.z }, 280, 1);
      if (by === bossCombat) { woundDragon(by.position, 9, dealt, el, true); return; }
      world.hurt(by as Mob, dealt, { el, by: 'player', force: 2, stagger: 500 });
      lightUp(by as Mob, el);
    },
    parried(by, n) { if (by) { const el = bladeHolds() ?? inHand(); lightUp(by, el); world.hurt(by, world.blow('player') * (0.4 + 0.2 * n), { el, by: 'player', force: 3, stagger: 800 }); } },
  },
  /** Blood Rush: after a kill, the next dodge finds the next one, unless it goes away from everybody: that one is an escape. */
  kill: {
    killed() { rush = worldNow() + 5000; },
    rolls(n, way) {
      if (worldNow() > rush) return;
      const from = me() ?? eye.at, towards = (e: Mob) => {
        const x = e.position.x - from.x, z = e.position.z - from.z;
        return !way || x * way.x + z * way.z > -0.3 * Math.hypot(x, z);
      };
      const ahead = aimed(13, 1.1), e = ahead && towards(ahead) ? ahead : nearest(eye.at, 11).find(towards);
      if (!e || !carryTo(e, 160, 0.2, () => {
        claw(e);
        world.hurt(e, world.blow('player') * (1.3 + 0.3 * n), { el: bladeHolds(), by: 'player', force: 3, stagger: 700 });
        const el = bladeHolds();
        if (el) lightUp(e, el);
        bites(e, 'claw', 4);
      })) return;
      rush = 0;
      const p = me();
      if (p) show('depart', bladeHolds() ?? 'steel', { ...p }, 320, 1.2);
    },
    clear() { rush = 0; },
  },
};

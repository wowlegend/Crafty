// pull.ts: the family of gravity: everyone comes to you, hangs there, and is thrown at the rest.
import type { Mob } from '../../ecs/entity.ts';
import { worldNow } from '../../game/worldClock.ts';
import { slideMob } from '../../game/mobSlide.ts';
import { again, hang, isLoose } from '../bodies.ts';
import { bladeHolds } from '../caster.ts';
import { nearest, ringsRound, world } from '../deeds.ts';
import { mantle, open, orbs, type Orb } from '../fields.ts';
import type { Place } from '../runes.ts';
import { eye } from '../eye.ts';
import { aimed } from '../spells.ts';
import { flights, later, show } from '../stage.ts';
import { early, me, onFloor, shake, type Deed } from './kit.ts';
import { sound } from '../weight.ts';

const lift = (e: Mob, ms: number) => {
  if (!hang(e, ms, 'player')) return false;
  e.liftedUntil = worldNow() + ms;
  show('ring', 'void', { x: e.position.x, y: e.position.y - 0.45, z: e.position.z }, 520, 1.4);
  return true;
};

/** Send one that circles away, at whom the player looks. */
function send(o: Orb, i: number) {
  const at = aimed(30, 0.5), to = at ? { x: at.position.x, y: at.position.y + 0.4, z: at.position.z } : { x: eye.at.x + eye.dir.x * 20, y: eye.at.y + eye.dir.y * 20, z: eye.at.z + eye.dir.z * 20 };
  later(i * 70, () => {
    const x = to.x - o.x, y = to.y - o.y, z = to.z - o.z, d = Math.hypot(x, y, z) || 1, v = o.rock ? 27 : o.el === 'frost' ? 44 : 30;
    flights.push({ kind: o.rock ? 'rock' : o.el === 'frost' ? 'spear' : 'ball', el: o.rock ? 'dust' : o.el, x: o.x, y: o.y, z: o.z, vx: (x / d) * v, vy: (y / d) * v + (o.rock ? 1.5 : 0.4), vz: (z / d) * v, born: worldNow(), life: 1500, r: 0.6, hit: new Set(), worth: o.rock ? 1.3 : 0.9, by: 'player', size: o.rock ? 1 : 0.85 });
    sound('hurl', o, 1.1, 24);
  });
}

export const pull: Record<Place, Deed> = {
  /** Undertow: each blow drags them in, the last one lifts them. */
  blow: {
    met(e, _way, b, n) {
      const p = me();
      if (!p || b.heavy) return;
      if (isLoose(e)) { again(e, 700 + 200 * n, p.x - e.position.x, p.z - e.position.z); return; }
      if (b.finisher) lift(e, 1300 + 350 * n);
    },
    done(b, landed, n) {
      const p = me();
      if (!p || !landed || b.heavy) return;
      const now = worldNow();
      for (const e of nearest(p, 5.5 + n, undefined, 3)) {
        const x = p.x - e.position.x, z = p.z - e.position.z, d = Math.hypot(x, z);
        if (d > 2.4) slideMob(e, x, z, Math.min(d - 1.9, 1.6 + 0.4 * n), now);
      }
      show('ring', 'void', { x: p.x, y: p.y - 0.85, z: p.z }, 420, 5);
    },
  },
  /** Sinkhole: a heavy leaves a hole that gathers them. */
  heavy: {
    done(b, _landed, n) {
      const p = me();
      if (!p || !b.heavy) return;
      const at = onFloor({ x: p.x + b.dir.x * 3.6, y: p.y - 0.6, z: p.z + b.dir.z * 3.6 });
      open({ ...at, y: at.y + 1.1 }, 6.5 + 0.7 * n, 1900 + 400 * n, 1.1, 0.5 + 0.25 * n);
      shake(1);
    },
  },
  /** Orbit: the spell circles you and burns whom it meets; a heavy sends them all. */
  spell: {
    thrown(el, n) {
      if (orbs.length >= 3 + n) send(orbs.shift()!, 0);
      orbs.push({ el, since: worldNow(), touched: new Map(), x: eye.hand.x, y: eye.hand.y, z: eye.hand.z });
      sound('rune', eye.hand, 1.1, 16);
      return true;
    },
    down(b) { if (b.heavy) orbs.splice(0).forEach(send); },
    clear() { orbs.splice(0, orbs.length, ...orbs.filter((o) => o.rock)); },
  },
  /** Mantle: you wear it, and whoever comes close is touched. */
  great: {
    replaces: () => true,
    alone: early,
    sent(el, _on, n) {
      const p = me();
      Object.assign(mantle, { el, until: worldNow() + 6000 + 2000 * n, next: 0, n });
      if (p) { show('ring', el, { x: p.x, y: p.y - 0.85, z: p.z }, 700, 4); show('burst', el, p, 400, 1.4); ringsRound({ x: p.x, y: p.y - 0.9, z: p.z }, 2.6, 3); }
      sound('rune', eye.hand, 0.7, 24);
    },
    clear() { mantle.el = null; },
  },
  /** Slip: where you were, a hole pulls in whoever struck. */
  dodge: { rolls(n) { const p = me(); if (p) open({ x: p.x, y: p.y, z: p.z }, 4.5 + 0.5 * n, 1100 + 200 * n, 1.2, 0.3 + 0.15 * n); } },
  /** Stillness: a parry stops everything near. */
  guard: {
    parried(_by, n) {
      const p = me(), now = worldNow();
      if (!p) return;
      const ms = 1500 + 500 * n;
      for (const e of nearest(p, 8, undefined, 5)) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + ms); e.windupUntil = 0; }
      show('ring', 'void', { x: p.x, y: p.y - 0.85, z: p.z }, 800, 8);
      sound('rune', p, 0.4, 40);
      world.show('grow', p, { size: 2 });
    },
  },
  /** Debris: a stone torn out of it circles you; a heavy sends it. */
  kill: {
    killed(e, n) {
      if (orbs.filter((o) => o.rock).length >= 2 + n) return;
      orbs.push({ el: 'void', rock: true, since: worldNow(), touched: new Map(), x: e.position.x, y: e.position.y, z: e.position.z });
      sound('blockBreak', e.position, 0.7, 24);
    },
    down(b) { if (b.heavy) for (const [i, o] of orbs.splice(0).entries()) send(o, i); },
    clear() { orbs.splice(0, orbs.length, ...orbs.filter((o) => !o.rock)); },
  },
};
export { bladeHolds };

// weave.ts: the family of meetings: one element after another, and everything is where two of them touch.
import type { Mob } from '../../ecs/entity.ts';
import { startCataclysm } from '../../arms/cataclysm.ts';
import { GameMethods } from '../../GameMethods.ts';
import { worldNow } from '../../game/worldClock.ts';
import { heightOf } from '../bodies.ts';
import { build } from '../build.ts';
import { bladeHolds, inHand, lightBlade } from '../caster.ts';
import { lightUp, nearest, onOpenGround, world } from '../deeds.ts';
import { CAST, type Cast, type Element } from '../elements.ts';
import { raise } from '../fields.ts';
import type { Place } from '../runes.ts';
import { eye } from '../eye.ts';
import { QUICK, aimed } from '../spells.ts';
import { later, lay, middle, show } from '../stage.ts';
import { burning, charged, hanging, iced, wet } from '../states.ts';
import { ahead, flat, me, onFloor, shake, wave, type Deed } from './kit.ts';
import { goesOff, sound } from '../weight.ts';

/** What one holds, the strongest first; what a pillar or a passing takes of it. */
export function holding(e: Mob): Element | null {
  const now = worldNow();
  return charged(e, now) ? 'storm' : burning(e, now) ? 'fire' : iced(e, now) ? 'frost' : hanging(e, now) && !e.thrownUp ? 'void' : wet(e, now) ? 'water' : null;
}
/** The order that always meets something: ice, then fire on it, then storm on what is left wet. */
const NEXT: Record<Cast, Cast> = { frost: 'fire', fire: 'storm', storm: 'void', void: 'frost' };
const known = (el: Cast) => build.open.includes(el);
export function nextOf(el: Cast): Cast {
  let to = NEXT[el];
  for (let i = 0; i < CAST.length && !known(to); i++) to = NEXT[to];
  return to;
}
const ZONE: Record<Cast, string> = { fire: 'burning', frost: 'frozen', storm: 'conductive', void: 'resonant' };
const held = new Map<Mob, Element>();
let trailAt: { x: number; z: number } | null = null;

export const weave: Record<Place, Deed> = {
  /** Turning Blade: the string's last blow turns the blade to the next element. */
  blow: {
    done(b, landed, n) {
      if (!b.finisher || !landed) return;
      const el = nextOf(bladeHolds() ?? inHand());
      lightBlade(el, 7000 + 1500 * n);
      show('motes', el, eye.hand, 420, 1.2);
      sound('rune', eye.hand, 1.2 + CAST.indexOf(el) * 0.15, 16);
    },
  },
  /** Pillar: what bursts stays standing. With nothing lit, it is stone, and it throws them off their feet. */
  heavy: {
    meets(e, _way, b) { if (b.heavy) { const el = held.get(e) ?? holding(e); if (el) held.set(e, el); } },
    done(b, landed, n) {
      if (!b.heavy) { held.clear(); return; }
      const [one] = held;
      held.clear();
      if (one) { raise(one[1] === 'water' ? 'frost' : one[1], onFloor(one[0].position), 4200 + 900 * n, n); return; }
      if (!landed) return;
      const p = me();
      if (!p) return;
      const at = ahead(p, b.dir, 3);
      raise('steel', at, 3200, n);
      wave(at, 2.6, 0.7 + 0.2 * n, null, { force: 4, toss: 2.4, stagger: 900 });
      shake(1.2);
    },
    clear() { held.clear(); },
  },
  /** Split: three smaller ones, each at another body. */
  spell: {
    thrown(el, n) {
      const first = aimed(34, 0.5), all = first ? [first, ...nearest(first.position, 12, first, 6)] : [];
      for (let i = 0; i < 3; i++) later(i * 70, () => QUICK[el](0.42 + 0.1 * n, all.length ? all[i % all.length] : null));
      return true;
    },
  },
  /** Cataclysm: from the sky, onto where you look. */
  great: {
    replaces: () => true,
    sent(el, on, n) {
      const p = me();
      if (!p) return;
      const far = on ? 0 : GameMethods.castWorldRay?.(eye.at, eye.dir, 28)?.toi ?? 11;
      const at = on ? { ...on.position } : { x: p.x + eye.dir.x * far, y: p.y, z: p.z + eye.dir.z * far };
      // The dragon in the air is met up there.
      const low = onFloor(at), to = on && at.y - low.y > 3 ? at : low;
      startCataclysm(ZONE[el], to);
      later(el === 'fire' ? 640 : 60, () => { wave(to, 6, 0, el, { touch: 1 }); if (el === 'fire') lay('fire', low, 2.6, 5000, 'player'); });
      if (n > 1) for (let i = 1; i < n; i++) later(500 * i, () => {
        // The next ones come down on others in the open, or beside the first, and never beyond a wall.
        const q = onOpenGround(to, 14, undefined, 7)[i]?.position ?? ahead(to, { x: Math.cos(i * 2.4), z: Math.sin(i * 2.4) }, 5);
        startCataclysm(ZONE[el], onFloor(q));
        later(640, () => wave(onFloor(q), 5, 0, el));
      });
    },
  },
  /** Trail: it leaves the element where you went. */
  dodge: {
    rolls() { trailAt = null; },
    rolling(n) {
      const p = me();
      if (!p || (trailAt && Math.hypot(p.x - trailAt.x, p.z - trailAt.z) < 1.1)) return;
      trailAt = { x: p.x, z: p.z };
      const el = bladeHolds() ?? inHand();
      lay(el, onFloor({ x: p.x, y: p.y - 0.8, z: p.z }), 1.1 + 0.15 * n, 3200 + 700 * n, 'player');
    },
  },
  /** Bloom: a parry bursts your element all round. */
  guard: {
    parried(_by, n) {
      const p = me(), el = bladeHolds() ?? inHand();
      if (!p) return;
      const at = { x: p.x, y: p.y - 0.85, z: p.z }, r = 4.5 + 0.7 * n;
      show('ring', el, at, 620, r);
      show('burst', el, { ...at, y: p.y + 0.1 }, 480, 2.4);
      goesOff(el, 2, at);
      wave(at, r, 0.7 + 0.25 * n, el, { force: 4, toss: 0.8 });
    },
  },
  /** Passing: what it held goes to the nearest three. */
  kill: {
    killed(e, n) {
      const el = holding(e) ?? bladeHolds();
      if (!el) return;
      const from = middle(e, heightOf(e));
      nearest(e.position, 9, e, 5).filter((o) => flat(o.position, e.position) > 0.1).slice(0, 2 + n).forEach((o, i) => later(90 + i * 60, () => {
        show('bolt', el === 'storm' ? 'storm' : el, from, 280, 0.7, middle(o, heightOf(o)));
        world.hurt(o, world.blow('player') * 0.3, { el, by: 'player', quiet: true });
        lightUp(o, el, 'player', 3); // all of it, and no mere spark: a brute burns of it too
      }));
    },
  },
};

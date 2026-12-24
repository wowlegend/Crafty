// many.ts: the family of never being alone: beasts at your side, shades of yourself, a statue that casts.
import type { Mob } from '../../ecs/entity.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../../ecs/world.ts';
import { isBindable } from '../../game/allegiance.ts';
import { worldNow } from '../../game/worldClock.ts';
import { bladeHolds, inHand } from '../caster.ts';
import { breakIt, grow, lightUp, nearest, ringsRound, world } from '../deeds.ts';
import { idols, shade } from '../fields.ts';
import type { Place } from '../runes.ts';
import { eye } from '../eye.ts';
import { aimed } from '../spells.ts';
import { clearOwn, flights, later, middle, show, stand } from '../stage.ts';
import { heightOf } from '../bodies.ts';
import { early, flat, me, onFloor, wave, type Blow, type Deed } from './kit.ts';
import { bites, goesOff, pounds, slash, sound } from '../weight.ts';
import { raiseFallen } from '../../world/squadPersistence.ts';

/** How long what has fallen lies there before it gets up. */
const LIES_MS = 650;
/** How long a decoy stands, if nobody strikes it: a step and a blow. */
const DECOY_MS = 1700;

const beside = (e: Mob, back = 1.4) => {
  const p = me() ?? e.position, x = e.position.x - p.x, z = e.position.z - p.z, d = Math.hypot(x, z) || 1, side = Math.random() < 0.5 ? 1 : -1;
  return { at: { x: e.position.x - (x / d) * back * 0.5 - (z / d) * back * side, y: e.position.y - 0.5, z: e.position.z - (z / d) * back * 0.5 + (x / d) * back * side }, yaw: 0 };
};
const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(from.x - to.x, from.z - to.z);
/** One of yours goes at `e`: a beast that is near leaps, else a shade of you strikes. */
function sent(e: Mob, worth: number) {
  const el = bladeHolds(), pet = [...alliesQuery.entities].filter((a) => a.health > 0 && flat(a.position, e.position) < 16).sort((a, b) => flat(a.position, e.position) - flat(b.position, e.position))[0];
  if (pet && worldNow() - (pet.leaptAt ?? -Infinity) > 1100) {
    pet.leaptAt = worldNow();
    const from = pet.position.clone(), to = beside(e, 1.2).at;
    for (let i = 1; i <= 8; i++) later(i * 24, () => { pet.position.x = from.x + (to.x - from.x) * i / 8; pet.position.z = from.z + (to.z - from.z) * i / 8; pet.position.y = from.y + (e.position.y - from.y) * i / 8 + Math.sin(i / 8 * Math.PI) * 1.1; });
    later(200, () => { world.hurt(e, world.blow('ally') * worth * 1.2, { el, by: 'ally', force: 3, from, stagger: 500 }); if (el) lightUp(e, el, 'ally', 0.8); show('burst', el ?? 'dust', middle(e, heightOf(e)), 260, 1); sound('aggroGrowl', e.position, 1.2, 24); });
    return;
  }
  const { at } = beside(e);
  shade({ ...at, act: 'strike', yaw: face(at, e.position), el: el ?? 'steel', ms: 520 });
  later(190, () => { world.hurt(e, world.blow('player') * worth, { el, by: 'player', force: 2, from: at, stagger: 350 }); grow(e); if (el) lightUp(e, el, 'player', 0.6); show('burst', el ?? 'steel', middle(e, heightOf(e)), 240, 0.8); bites(e, 'edge', 2); });
}

let again: { hit: Mob[]; b: Blow } | null = null;

export const many: Record<Place, Deed> = {
  /** Point: whoever you strike, one of yours strikes too. */
  blow: { met(e, _w, b, n) { if (!b.heavy && (b.finisher || b.step === 1) && e.health > 0) sent(e, 0.35 + 0.15 * n); } },
  /** Echo: a shade does your heavy again. */
  heavy: {
    meets(e, _w, b, burst) { if (b.heavy && !burst) (again ??= { hit: [], b }).hit.push(e); }, // one that bursts is told twice
    done(b, landed, n) {
      const it = again, p = me(), el = bladeHolds() ?? inHand();
      again = null;
      if (!b.heavy || !landed || !it || !p) return;
      const at = { x: p.x + b.dir.x * 0.6 - b.dir.z * 1.1, y: p.y - 0.9, z: p.z + b.dir.z * 0.6 + b.dir.x * 1.1 };
      later(260, () => shade({ ...at, act: 'strike', yaw: face(at, { x: at.x + b.dir.x, z: at.z + b.dir.z }), el, ms: 700 }));
      later(520, () => {
        show('ring', el, { ...at }, 420, 4);
        slash(2.2, at);
        for (const e of it.hit.slice(0, 2)) bites(e, 'edge', 4);
        for (const e of it.hit) {
          if (e.dyingUntil || e.health <= 0) continue;
          const any = breakIt(e, { x: b.dir.x, z: b.dir.z });
          world.hurt(e, world.blow('player') * (0.8 + 0.3 * n), { el, by: 'player', force: 3, from: at, stagger: 500 });
          if (!any) lightUp(e, el);
        }
      });
    },
    clear() { again = null; },
  },
  /** Chorus: two of yours cast it too, only to light, and one more for each time it is greater. */
  spell: {
    thrown(el, n) {
      const near = aimed(34, 0.5), all = near ? [near, ...nearest(near.position, 12, near, 6)] : [];
      const pets = [...alliesQuery.entities].filter((a) => a.health > 0).slice(0, 1 + n).map((a) => a.position as { x: number; y: number; z: number }), p = me();
      while (p && pets.length < 1 + n) {
        const side = (pets.length % 2 ? 1 : -1) * (pets.length > 1 ? 2.9 : 1.6), x = p.x - eye.dir.z * side, z = p.z + eye.dir.x * side;
        const at = { x, y: p.y - 0.9, z };
        shade({ ...at, act: 'cast', yaw: face(at, { x: at.x + eye.dir.x, z: at.z + eye.dir.z }), el, ms: 620 });
        pets.push(at);
      }
      pets.forEach((at, i) => { const e = all[(i + 1) % Math.max(1, all.length)]; if (e) later(150 + i * 80, () => { show('bolt', el, { x: at.x, y: at.y + 1.3, z: at.z }, 240, 0.6, middle(e, heightOf(e))); lightUp(e, el, 'player', 0.8); }); });
      return false;
    },
  },
  /** Idol: a statue that casts it for you. */
  great: {
    replaces: () => true,
    alone: early,
    sent(el, on, n) {
      const p = me();
      if (!p) return;
      const at = onFloor(on ? { x: (p.x + on.position.x) / 2, y: p.y, z: (p.z + on.position.z) / 2 } : { x: p.x + eye.dir.x * 4, y: p.y, z: p.z + eye.dir.z * 4 });
      stand(idols, 1, { ...at, el, from: worldNow(), until: worldNow() + 9000 + 3000 * n, next: worldNow() + 500, n });
      show('ring', el, at, 620, 3);
      show('burst', 'dust', at, 420, 2);
      pounds(at, 3);
      ringsRound(at, 3, 3);
    },
    clear() { clearOwn(idols); },
  },
  /** Decoy: a shade stays where you were; they strike it, and it bursts. */
  dodge: {
    rolls(n) {
      const p = me(), el = bladeHolds() ?? inHand();
      if (!p) return;
      const at = { x: p.x, y: p.y - 0.9, z: p.z };
      for (const e of nearest(p, 9, undefined, 5)) { e.lureUntil = worldNow() + DECOY_MS; e.lureAt = { x: p.x, y: p.y + EYE_HEIGHT_M, z: p.z }; }
      shade({ ...at, act: 'stand', yaw: Math.atan2(-eye.dir.x, -eye.dir.z), el, ms: DECOY_MS, bait: true, end: () => {
        show('burst', el, { ...at, y: at.y + 0.9 }, 460, 3);
        show('ring', el, at, 520, 4);
        goesOff(el, 2, at);
        wave(at, 3.6, 0.8 + 0.3 * n, el, { force: 4, toss: 1 });
      } });
    },
  },
  /** Bearers: blades of light go round you, and a parry fires them. */
  guard: {
    parried(by, n) {
      const p = me(), el = bladeHolds();
      if (!p) return;
      const at = by ? [by, ...nearest(by.position, 10, by, 5)] : nearest(p, 14, undefined, 5);
      for (let i = 0; i < 3 + 2 * n; i++) later(i * 45, () => {
        const e = at[i % Math.max(1, at.length)], a = (i / (3 + 2 * n)) * Math.PI * 2, from = { x: p.x + Math.cos(a) * 1.4, y: p.y + 0.9, z: p.z + Math.sin(a) * 1.4 };
        const to = e ? middle(e, heightOf(e)) : { x: from.x + Math.cos(a) * 8, y: from.y, z: from.z + Math.sin(a) * 8 }, x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, d = Math.hypot(x, y, z) || 1;
        flights.push({ kind: 'spear', el: el ?? 'steel', ...from, vx: x / d * 38, vy: y / d * 38, vz: z / d * 38, born: worldNow(), life: 700, r: 0.6, hit: new Set(), worth: 0.45, by: 'player', size: 0.9 });
      });
      sound('hookShot', p, 1.2, 26);
    },
  },
  /** Rise: it gets up and fights for you a while. */
  kill: {
    killed(e, n) {
      if (e.missionBoss || e.mission || !isBindable(e.type)) return;
      const el = bladeHolds() ?? 'steel', ms = 9000 + 3000 * n;
      later(LIES_MS, () => {
        if ([...alliesQuery.entities].filter((a) => a.riseFor).length >= 1 + n) return;
        const body = raiseFallen(e.type, e.position, worldNow() + ms);
        if (!body) return;
        e.dyingUntil = 1; // the one that lay there is the one that stands
        const at = () => ({ x: body.position.x, y: body.position.y - 0.45, z: body.position.z });
        show('ring', el, at(), 620, 2.6); show('burst', el, { ...at(), y: at().y + 0.8 }, 420, 1.4); sound('aggroGrowl', body.position, 0.75, 26);
        later(ms, () => {
          if (!alliesQuery.has(body)) return; // another world has been loaded
          show('burst', el, { ...at(), y: at().y + 0.7 }, 460, 1.4);
          ecs.remove(body);
        });
      });
    },
  },
};

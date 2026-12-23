// deeds.ts: what the three rules (states.ts) ask of the world, answered by the game: who is near, how a wound lands, what is
// drawn and heard. Every wound goes through GameMethods.damageMob, so the kill, its pay and its quests are any other blow's.
import * as THREE from 'three';
import type { VoiceName } from '../audio/voiceNames.ts';
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods, type DamageSource } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { isHostile } from '../combat/targeting.ts';
import { worldNow } from '../game/worldClock.ts';
import { slideMob } from '../game/mobSlide.ts';
import { HITSTOP } from '../game/trauma.js';
import { bossCombat, BOSS_TARGET_ID, BOSS_BODY_RADIUS } from '../game/bossCombat.js';
import { playerBlow } from '../utils/combat.js';
import { bodyRadius } from '../game/mobSlide.ts';
import { KIND, type Element, type Tint } from './elements.ts';
import { fling, hang, heightOf } from './bodies.ts';
import { later, lay, middle, show } from './stage.ts';
import { burst, struck, touch, type By, type Hurt, type Meeting, type Way, type World } from './states.ts';

const SOURCE: Record<By, [blow: DamageSource, tick: DamageSource]> = { player: ['player', 'player-dot'], ally: ['ally', 'ally'], friend: ['friend', 'friend'], world: ['hazard', 'hazard'] };

const sound = (name: VoiceName, p: Point, rate = 1, m = 40) => useGameStore.getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, m);
const juice = () => useGameStore.getState().juiceIntensity ?? 1;

/** Whether the rules may take hold of it: not the village's people, a crusted guardian or an animal minding its own. */
export const mayHold = (e: Mob) => isHostile(e) && !e.crusted && !e.isStatic;

const _near: { e: Mob; d: number }[] = [];
/** Hostile bodies within `r` metres (flat) of a place and no more than `up` above or below it, the nearest first. */
export function nearest(at: Point, r: number, but?: Mob, up = 4.5): Mob[] {
  _near.length = 0;
  for (const e of mobsQuery.entities) {
    if (e === but || !mayHold(e) || Math.abs(e.position.y - at.y) > up) continue;
    const d = Math.hypot(e.position.x - at.x, e.position.z - at.z);
    if (d <= r + bodyRadius(e) * 0.5) _near.push({ e, d });
  }
  return _near.sort((a, b) => a.d - b.d).map((n) => n.e);
}

// The Heart fills from what the player makes happen: the same thing again gives half, something new double.
const lastFilled: { what: string | null; n: number } = { what: null, n: 0 };
const FILL: Partial<Record<Meeting, number>> = { steam: 3, thaw: 5, ice: 4, run: 6, blast: 7, 'burst:fire': 3, 'burst:frost': 4, 'burst:storm': 4, 'burst:void': 4, 'burst:water': 1 };
let wokenUntil = 0;
export const setWoken = (until: number) => { wokenUntil = until; };
function fillHeart(what: Meeting) {
  const n = FILL[what];
  if (!n || worldNow() < wokenUntil) return;
  const share = lastFilled.what === what ? 0.5 ** Math.min(3, ++lastFilled.n) : 2;
  if (lastFilled.what !== what) { lastFilled.what = what; lastFilled.n = 0; }
  useGameStore.getState().gainEmber?.(n * share);
}

const feet = (e: Mob | Point): Point => ('position' in e ? { x: e.position.x, y: e.position.y - 0.45, z: e.position.z } : e);
const heart = (e: Mob | Point): Point => ('position' in e ? middle(e, heightOf(e)) : e);

export const world: World = {
  now: worldNow,
  blow: () => playerBlow(useGameStore.getState()),
  near: (at, r, but) => nearest(at, r, but),
  hurt(e: Mob, damage: number, h: Hurt) {
    const [blow, tick] = SOURCE[h.by];
    if (!(damage > 0)) return;
    const hurt = GameMethods.damageMob?.(e.id, Math.max(1, Math.round(damage)), h.el ? KIND[h.el] : 'physical', h.quiet || (h.force ?? 1) < 3 ? tick : blow, false);
    if (!hurt || e.dyingUntil && !h.from) return;
    const now = worldNow();
    if (h.stagger && e.health > 0) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, now + h.stagger); e.windupUntil = 0; }
    if (h.from && !e.gripped) slideMob(e, e.position.x - h.from.x, e.position.z - h.from.z, 0.5 * (h.force ?? 1), now, h.toss ?? 0);
  },
  later,
  lift: hang,
  fling(e: Mob, way: Way, by: By, size: number) { fling(e, way, by, size); sound('hurl', e.position, 0.9); },
  ground: (el, at, r, ms, by) => { lay(el, at, r, ms, by); },
  show(what, on, info = {}) {
    const s = useGameStore.getState();
    const at = heart(on), low = feet(on);
    const mine = info.by === undefined || info.by === 'player';
    if (mine && info.by) fillHeart(what as Meeting);
    switch (what) {
      case 'bolt': if (info.to) { show('bolt', 'storm', at, 240, 0.5 + 0.25 * (info.size ?? 1), heart(info.to)); sound('zap', at, 0.9 + Math.random() * 0.4, 25); } break;
      case 'run': show('motes', 'storm', at, 400, 1); show('ring', 'storm', low, 380, 1.8); break;
      case 'catch': show('motes', info.el ?? 'fire', at, 500, info.size ?? 1); if (info.el === 'fire') sound('ignite', at, 1.4, 18); break;
      case 'soak': show('motes', 'water', at, 500, 0.7); break;
      case 'grow': show('grow', 'storm', at, 260, info.size ?? 1); break;
      case 'freeze': show('burst', 'frost', at, 420, 1.2); show('motes', 'frost', at, 600, 1.4); sound('freeze', at, 1.3, 30); break;
      case 'lift': show('ring', 'void', low, 600, 1.5); show('motes', 'void', at, 700, 1); sound('rune', at, 1.3, 20); break;
      case 'steam': case 'thaw': {
        show('steam', 'water', low, 3600, info.r ?? 3);
        show('burst', 'fire', at, 260, 1.4);
        sound('splash', at, 1.6, 30);
        sound('ignite', at, 0.7, 30);
        break;
      }
      case 'ice': show('burst', 'frost', at, 420, 1.6); sound('freeze', at, 1.5, 35); break;
      case 'blast': {
        const r = info.r ?? 5;
        show('flash', 'fire', at, 200, r * 0.8);
        show('ring', 'fire', low, 620, r);
        show('burst', 'fire', at, 700, r);
        show('burst', 'storm', at, 460, r * 0.7);
        sound('magicExplosion', at, 0.75, 60);
        sound('thunder', at, 1.6, 60);
        s.triggerCameraShake?.(2.2);
        s.triggerHitstop?.(HITSTOP.heavy * juice());
        s.triggerBloomSpike?.(110);
        break;
      }
      case 'burst:fire': show('ring', 'fire', low, 560, info.r ?? 4); show('burst', 'fire', at, 560, info.r ?? 4); sound('ignite', at, 0.8, 40); sound('magicExplosion', at, 1.25, 40); s.triggerCameraShake?.(1.4); break;
      case 'burst:frost': show('shards', 'frost', at, 900, info.r ?? 4); show('ring', 'frost', low, 460, info.r ?? 4); sound('freezeShatter', at, 1, 45); s.triggerCameraShake?.(1.4); break;
      case 'burst:storm': show('flash', 'storm', at, 160, 2.4 + (info.size ?? 1)); show('ring', 'storm', low, 420, 3 + (info.size ?? 1)); show('burst', 'storm', at, 380, 2 + (info.size ?? 1)); sound('thunder', at, 1.35 - 0.15 * (info.size ?? 1), 55); s.triggerCameraShake?.(1.5); s.triggerBloomSpike?.(70); break;
      case 'burst:void': if ('id' in on && on.thrownUp) { show('burst', 'steel', at, 300, 1.4); break; } show('implode', 'void', at, 360, 2.2); show('burst', 'void', at, 420, 2); break;
      case 'burst:water': show('splash', 'water', low, 600, info.r ?? 3); sound('splash', at, 1, 25); break;
    }
  },
};

/** An element touches it: nothing for what the rules leave alone. */
export const lightUp = (e: Mob, el: Element, by: By = 'player', amount = 1) => (mayHold(e) && !e.dyingUntil ? touch(e, el, world, by, amount) : null);
/** A light blow landed on it. */
export const grow = (e: Mob, by: By = 'player') => { if (mayHold(e) && !e.dyingUntil) struck(e, world, by); };
/** A breaking blow lands on it, the way of `way`: whether anything burst. */
export const breakIt = (e: Mob, way: Way, by: By = 'player') => mayHold(e) && !e.dyingUntil && burst(e, world, way, by).length > 0;

/** The dragon, when its body comes within `r` of a place: it takes the wound and holds nothing yet. */
export function woundDragon(at: Point, r: number, damage: number, el: Tint) {
  if (!bossCombat.active || !(bossCombat.health > 0)) return false;
  const pts = bossCombat.hitPoints.length ? bossCombat.hitPoints : [bossCombat.position];
  if (!pts.some((p) => Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) <= r + BOSS_BODY_RADIUS)) return false;
  GameMethods.damageMob?.(BOSS_TARGET_ID, Math.round(damage), KIND[el], 'player', false);
  return true;
}
export const v3 = (p: Point) => new THREE.Vector3(p.x, p.y, p.z);
export { sound };

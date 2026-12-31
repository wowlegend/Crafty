// borne.ts: this browser's player and the shoulders (net/carry.ts): they go with whoever has them up, fly when they are thrown and come down on whoever is there; and
// they carry, set down and throw. It is lent to the keys below as GameMethods.shoulders.
import { Vector3 } from 'three';
import { playerBlow } from '../combat/damage.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { isHostile } from '../combat/targeting.ts';
import { mobsQuery } from '../ecs/world.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { bearerOf, borneBy, mateInReach, seat } from '../net/carry.ts';
import { nameText } from '../net/names.ts';
import { me, players } from '../net/players.ts';
import { act } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { tossPlayer } from '../travel/travel.ts';
import type { Point } from '../types/place.ts';

/** Farther behind than this they are set where they belong, and not drawn there; and no faster than this else. */
const LOST_M = 5, FASTEST = 42;
/** How a throw leaves the hand: along the look, and up. */
const THROW = { along: 18, up: 6.5 };
/** Who is thrown at somebody hits them so hard, in light blows, this wide; and who comes down among them, this far round. */
const MEETS = { blows: 3, r: 1.7 }, LANDS = { blows: 2.2, r: 4.4 };
/** What the walk keeps with a friend up there. */
const WALKS = 0.8;
const EYE_OVER_SOLES_M = EYE_HEIGHT_M + 0.95;

const S = useGameStore.getState, look = new Vector3();
const way = () => S().gameCamera?.getWorldDirection(look) ?? look.set(0, 0, -1);
/** Somebody has this player up. */
const bearer = () => { const id = bearerOf(me().id); return id === null ? null : players().find((p) => p.id === id) ?? null; };

let flying = 0, met = new Set<number>();
/** Everybody hostile within `r` of the eyes at `p` takes `blows`; how many that were. */
function strikes(p: Point, r: number, blows: number, once: boolean) {
  let n = 0;
  for (const e of [...mobsQuery.entities]) {
    if (!isHostile(e) || !(e.health > 0) || (once && met.has(e.id)) || Math.hypot(e.position.x - p.x, e.position.z - p.z) > r || Math.abs(e.position.y - p.y) > 3) continue;
    met.add(e.id); n += 1;
    GameMethods.damageMob?.(e.id, Math.round(playerBlow(S()) * blows), 'physical', 'player');
  }
  return n;
}
function flies() {
  const p = me(), t = performance.now() - flying, soles = p.y - EYE_OVER_SOLES_M;
  if (strikes(p, MEETS.r, MEETS.blows, true)) { S().playSpatialSound?.('slam', [p.x, p.y, p.z], 1.2, 40); S().triggerCameraShake?.(0.7); }
  const floor = S().getMobFloor?.(p.x, p.z, p.y) ?? null;
  if (!p.alive || t > 6000) { flying = 0; return; }
  if (t < 260 || floor === null || soles - floor > 0.3) return;
  flying = 0; met = new Set();
  strikes(p, LANDS.r, LANDS.blows, false);
  S().playSpatialSound?.('slam', [p.x, soles, p.z], 0.8, 60);
  S().triggerGPUSparks?.({ x: p.x, y: soles + 0.2, z: p.z }, '#FFD98A', 60, 'arcane');
  S().triggerCameraShake?.(1.1);
}

/** What the player's frame does of it before anything else has a say in where they go (stride.ts stepTrip): the way to the shoulders they sit on, or null. `at` is the
 *  body's middle, `jumps` a press of the jump key: that gets them off. */
export function borneTrip(at: Point, dt: number, jumps: boolean): { on: true; vel: Point } | null {
  if (flying) flies();
  const b = S().carries && bearer();
  if (!b) return null;
  if (jumps) { act('coop.letGo'); tossPlayer({ x: 0, y: 6, z: 0 }); return null; }
  const to = seat(b), d = { x: to.x - at.x, y: to.y - EYE_HEIGHT_M - at.y, z: to.z - at.z }, far = Math.hypot(d.x, d.y, d.z);
  if (far > LOST_M) { GameMethods.carry?.({ x: to.x, y: to.y - EYE_HEIGHT_M, z: to.z }); return { on: true, vel: { x: 0, y: 0, z: 0 } }; }
  const k = Math.min(dt > 0 ? 1 / dt : 0, FASTEST / (far || 1));
  return { on: true, vel: { x: d.x * k, y: d.y * k, z: d.z * k } };
}

/** Lends the keys what they do with a friend. Returns what takes it back. */
export function lendShoulders(): () => void {
  const lent: NonNullable<typeof GameMethods.shoulders> = {
    offer() {
      const { carries, locale } = S(), id = me().id;
      if (carries && bearerOf(id) !== null) return { line: 'coop.carry.off' };
      const has = borneBy(id);
      const other = has !== null ? players().find((p) => p.id === has) : mateInReach(way());
      return other ? { line: has !== null ? 'coop.carry.down' : 'coop.carry.up', who: nameText(other.name, locale) } : null;
    },
    full: () => { const { carries } = S(); return !!carries && (borneBy(me().id) !== null || bearerOf(me().id) !== null); },
    use() {
      if (lent.full()) { act('coop.letGo'); return true; }
      const other = mateInReach(way());
      if (other) act('coop.carry', { id: other.id });
      return !!other;
    },
    throws() {
      if (!S().carries || borneBy(me().id) === null) return false;
      const d = way();
      act('coop.hurl', { x: d.x * THROW.along, y: Math.max(1, d.y * THROW.along + THROW.up), z: d.z * THROW.along });
      const p = me();
      S().playSpatialSound?.('hurl', [p.x, p.y, p.z], 0.9, 40);
      return true;
    },
    walk: () => (S().carries && borneBy(me().id) !== null ? WALKS : 1),
  };
  GameMethods.shoulders = lent;
  const off = on(EVENTS.hurled, (who, [x, y, z]) => {
    if (who !== me().id) return;
    tossPlayer({ x: x / 100, y: y / 100, z: z / 100 });
    flying = performance.now(); met = new Set();
  });
  return () => { off(); flying = 0; if (GameMethods.shoulders === lent) delete GameMethods.shoulders; };
}

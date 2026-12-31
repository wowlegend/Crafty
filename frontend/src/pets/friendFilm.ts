// friendFilm.ts: a creature that joins the player, grows into another or is made of two has three seconds of the picture to itself, with the hero in it, before the card
// that tells of it (ui/hud/Friend.tsx). Both went by at the edge of the view while the player looked elsewhere. The first of its kind only, and never while a monster is near.
// One that grows is filmed from the moment it leaves the ground (game/growing.ts), so that both are seen, and the change between them.
import type { Ally } from '../ecs/entity.ts';
import { alliesQuery, mobsQuery } from '../ecs/world.ts';
import { EVENTS, on, type FriendNews } from '../game/eventBus.ts';
import { isHostile } from '../combat/tiers.ts';
import { RISES_M, TURNS_MS } from '../game/growing.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { busy, film, type Cut, type Spot } from '../missions/shot.ts';
import { me } from '../net/players.ts';
import { CREATURE_MODEL_URLS, HYBRID_MODEL_URLS, loadCharacterModel } from '../render/characterModels.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { clearBetween, roomFor } from '../world/villageGround.ts';

const VILLAGE_M = 17, SEEN_M = 14, FOE_M = 15, FILM_MS = 3200;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** PURE. Close on the creature's own face first; then, for one that joins, out to the side, where the two of them are seen, and for one that has become another,
 *  back and up as it stands there. It looks along `way`. `side` is 1 or -1, `size` the creature's, metres. */
export function friendCut(kind: FriendNews['kind'], hero: Spot, at: Spot, way: { x: number; z: number }, size: number, side = 1): Cut {
  const big = Math.max(0.8, size), apart = flat(at, hero), by = (ahead: number, across: number, up: number): Spot => ({ x: at.x + way.x * ahead + way.z * across * side, y: at.y + up, z: at.z + way.z * ahead - way.x * across * side });
  const face = { x: at.x, y: at.y + 0.12 * big, z: at.z }, mid = { x: (at.x + hero.x) / 2, y: at.y + 0.3 + 0.2 * big, z: (at.z + hero.z) / 2 };
  return kind === 'joined'
    ? { from: by(1.25 * big, 0.85 * big, 0.05), to: by(apart * 0.5, 2.1 + big * 0.9, 0.45), look: face, lookTo: mid, ms: FILM_MS, opens: 1.2 }
    : { from: by(1.5 * big, 0.5 * big, -0.1 * big), to: by(2.7 * big, -1.3 * big, 0.6 * big), look: face, lookTo: { ...face, y: at.y + 0.25 * big }, ms: FILM_MS, opens: 1.2 };
}
/** PURE. The one that is about to change, from before it, low, the camera drawn in as it rises. `size` is what it will be. */
export function turnCut(at: Spot, way: { x: number; z: number }, size: number, side = 1): Cut {
  const big = Math.max(0.8, size), by = (ahead: number, across: number, up: number): Spot => ({ x: at.x + way.x * ahead + way.z * across * side, y: at.y + up, z: at.z + way.z * ahead - way.x * across * side });
  return { from: by(2.3 * big + 0.6, 0.9 * big, 0.1), to: by(1.6 * big + 0.6, 0.5 * big, 0.25 * big), look: { ...by(0, 0, 0.05 * big) }, lookTo: by(0, 0, RISES_M + 0.1 * big), ms: TURNS_MS, opens: 1.2 };
}
/** Whether nothing of the village stands where the camera ends or between it and the creature. */
const open = (cut: Cut, at: Spot) => Math.hypot(at.x, at.z) > VILLAGE_M || (roomFor(cut.to!.x, cut.to!.z) && clearBetween(cut.to!, at) && clearBetween(cut.from, at));

const big = (type: string) => Math.max(...(MOB_TYPES[type]?.bodySize ?? [1]));
const alone = (p: { x: number; z: number }) => !mobsQuery.entities.some((e) => isHostile(e) && e.health > 0 && !e.dyingUntil && flat(e.position, p) < FOE_M);

/** Called once a page, with the missions (missions/missions.ts). */
export function installFriendFilm(): () => void {
  const offTurns = on(EVENTS.friendTurns, (at, yaw, into, size) => {
    void loadCharacterModel((CREATURE_MODEL_URLS[into] ?? (HYBRID_MODEL_URLS as Record<string, string>)[into])!).catch(() => null); // it is there when the light goes
    const s = useGameStore.getState(), p = me();
    if (busy({}) || s.missionShot || s.isAlive === false || !alone(p) || flat(at, p) > SEEN_M) return;
    const way = { x: Math.sin(yaw), z: Math.cos(yaw) };
    const ways = [1, -1].map((side) => [turnCut(at, way, size, side), friendCut('grown', p, at, way, size, side)]);
    film(ways.find((cuts) => cuts.every((c) => open(c, at))) ?? ways[0]!, true);
  });
  const offNews = on(EVENTS.friendNews, ({ type, kind, home, first }) => {
    const s = useGameStore.getState(), p = me();
    if (kind !== 'joined' || !first || home || busy({}) || s.missionShot || s.isAlive === false || !alone(p)) return;
    const it = alliesQuery.entities.filter((a) => a.type === type && flat(a.position, p) < SEEN_M).reduce<Ally | null>((b, a) => (!b || flat(a.position, p) < flat(b.position, p) ? a : b), null);
    if (!it) return;
    const at = it.position, d = flat(at, p), way = d > 0.3 ? { x: (p.x - at.x) / d, z: (p.z - at.z) / d } : { x: Math.sin(it.rotation ?? 0), z: Math.cos(it.rotation ?? 0) };
    const cuts = [1, -1].map((side) => friendCut(kind, p, at, way, big(type), side));
    film([cuts.find((c) => open(c, at)) ?? cuts[0]!], true);
    it.happyUntil = worldNow() + FILM_MS;
    it.toss = { at: worldNow() + 500, h: 0.45, ms: 460 };
  });
  return () => { offTurns(); offNews(); };
}

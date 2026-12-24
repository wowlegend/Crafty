// caves.ts: who lives in the caves (world/caves/where.ts). A few small ones in the gallery, and by the best vein of all one of its
// own: a giant the rock has made round a heart of that ore, asleep until somebody comes near on running feet, strikes the
// vein, or strikes it. It keeps to its hall. Which caves are won is the world's, in the missions' records' `caves` by the cave's id;
// what it gives is each player's own.
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { me, players, type Player } from '../../net/players.ts';
import { MOB_TYPES, type MobType } from '../../game/mobTypes.ts';
import { climateNoise } from '../../world/climate.ts';
import { cavesKnown, cavesNear, type Cave } from '../../world/caves/where.ts';
import { floorAt, insideOf } from '../../world/caves/shape.ts';
import { struck } from '../../world/caves/strike.ts';
import { t } from '../../i18n/i18n.ts';
import type { HeartOre } from '../../render/heartUrl.ts';
import { emit, EVENTS } from '../../game/eventBus.ts';
import { holdGreat, isDown } from '../../game/greatOnes.ts';
import { madeFor, type Reads } from '../../night/might.ts';
import { film } from '../shot.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { MissionDeps } from '../types.ts';

/** What the giant is to the rest of the game: a kind of monster only a cave stands up (weight 0), known by its heart's line. */
const OREHEART: MobType = { bank: 16, color: '#4A4552', health: 640, speed: 1.35, damage: 14, xp: 90, passive: false, bodySize: [1.7, 2.6, 1.1], headSize: [0.8, 0.7, 0.8], weight: 0, displayName: 'Oreheart' };
export const registerOreheart = () => { MOB_TYPES.oreheart = OREHEART; };
/** Its body is a beast's (render/beastForms.ts), half as big again. */
const SIZE = 1.5;

export const GUARD = Object.freeze({
  wakeMs: 3300, sizeOf: SIZE,
  /** How near one may come on running feet, or softly, before it wakes; what running is, m/s; and how near its vein a blow is heard. Keys have one pace, the
   *  run, and what every hand can slow it with is a heavy blow held ready or the guard: both are soft, and so is a stick pushed two thirds of its way. */
  hearsM: 9, feelsM: 4.2, runMps: 9, veinM: 6,
  /** How far from its place it follows, and how near that it lies down again. */
  leashM: 23, homeM: 1.6,
  /** Nobody nearer to the cave than this, and those who live in it are gone until somebody comes again. */
  emptyM: 95,
});
/** How near a cave is for its people to be stood up, and to be told of what happened in it. */
const NEAR_M = 34, HERE_M = 60, AGAIN_M = 12;
/** How far off a sleeping one is told of: from the gallery, where people stop, and not at a run in its own hall. */
const TELL_M = 28;
/** Nothing that lurks there stands up nearer than this to the one who comes in. */
const UNSEEN_M = 8;
/** How far off one is drawn: its mouth is to be seen across a valley. */
const SEEN_M = 130;
/** Who lurks in the gallery, by the cave's tier. */
const LURKERS: readonly (readonly string[])[] = [['skitterling', 'skitterling'], ['skitterling', 'skitterling', 'spider'], ['spider', 'spider', 'skeleton'], ['spider', 'spider', 'skeleton', 'skeleton']];

/** A cave's record: somebody has been in, or its guard has fallen. */
export const BEEN = 1, WON = 2;
export const recordOf = (raw: unknown): number => (raw === BEEN || raw === WON ? raw : 0);

export const heartOf = (cave: Cave) => { const v = cave.veins.find((w) => w.heart)!; return v as typeof v & { ore: HeartOre }; };

/** Where its guard sleeps: before the heart's wall, its face to whoever comes in. */
export function postOf(cave: Cave): Point & { turn: number } {
  const v = heartOf(cave), hall = cave.nodes[cave.hall], way = cave.nodes[cave.hall - 1], dx = hall.x - v.x, dz = hall.z - v.z, l = Math.hypot(dx, dz) || 1, off = Math.min(3.6, l * 0.6);
  const x = v.x + (dx / l) * off, z = v.z + (dz / l) * off;
  return { x, y: floorAt(cave, x, hall.y + 1.5, z), z, turn: Math.atan2(way.x - x, way.z - z) };
}

/** What a cave of `tier` pays whoever was there when its guard fell. */
export const prizeOf = (tier: number, ore: HeartOre) => ({ ore: ore === 'diamond' ? 3 : 4, coins: 40 + 25 * tier, xp: 80 + 50 * tier });
/** How long its guard lasts, in light blows of whoever wakes it, and what its plainest blow costs them of their health: deeper in the land, more. */
export const strengthOf = (tier: number) => ({ blows: 130 + 13 * tier, share: 0.12 + 0.008 * tier });

/** What the guard of a cave of `tier` is born with, for whoever is here. */
export const guardTag = (tier: number, s: Reads, here: readonly Player[] = [], key = 'cave'): Partial<Mob> => {
  const { health, damage } = madeFor(s, here, strengthOf(tier), key);
  return { great: key, missionBoss: true, missionSize: SIZE, missionStandoff: 2.4, missionReach: 3.2, health, maxHealth: health, damage };
};

/** What wakes it: a player on running feet, one near enough to touch, or a blow on it. */
export function wakes(e: Pick<Mob, 'health' | 'maxHealth' | 'position'>, by: readonly (Point & { mps: number; alive?: boolean })[]): boolean {
  if (e.health < e.maxHealth) return true;
  return by.some((p) => p.alive !== false && Math.abs(p.y - e.position.y) < 5 && Math.hypot(p.x - e.position.x, p.z - e.position.z) < (p.mps > GUARD.runMps ? GUARD.hearsM : GUARD.feelsM));
}

const away = (p: Flat, q: Flat) => Math.hypot(p.x - q.x, p.z - q.z);
/** Whether somebody at `p`, an eye's height, is in a cave: under its roof, and not on the hill over it. */
export const within = (cave: Cave, p: Point) => p.x > cave.x0 && p.x < cave.x1 && p.z > cave.z0 && p.z < cave.z1
  && (p.x - cave.mouth.x) * cave.into.x + (p.z - cave.mouth.z) * cave.into.z > 1 && insideOf(cave, p.x, p.y - 0.8, p.z) > 0;

/** Whether this is the first cave the player ever stood in, whoever has been in it: only then is it said what shines down there. */
const TOLD_KEY = 'crafty_cave_told';
let said = false;
function firstOfTheirs(): boolean {
  if (said) return false;
  said = true;
  try {
    if (localStorage.getItem(TOLD_KEY)) return false;
    localStorage.setItem(TOLD_KEY, '1');
  } catch { /* no storage: said once a visit */ }
  return true;
}

export type Caves = ReturnType<typeof makeCaves>;
export function makeCaves({ getState, setState, now, mobs, remove }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now' | 'mobs' | 'remove'>) {
  let from: Flat | null = null, near: readonly Cave[] = [];
  let told: Record<string, number> = {};
  const lurked = new Map<string, number>(); // how many of a cave's small ones have been stood up this session
  const awake = new Set<number>(), slept = new Set<number>(); // the guards this browser has seen asleep, and seen wake
  const rung = new Map<string, number>(); // when this browser last told of a blow on a cave's best vein
  const last = new Map<number, { x: number; z: number; at: number; mps: number }>();
  const known = new Map<string, Cave>();
  let hinted = false;

  const record = () => (getState().missions?.caves ?? {}) as Readonly<Record<string, unknown>>;
  const stage = (id: string) => recordOf(record()[id]);
  const move = (id: string, n: number) => { if (stage(id) < n) setState({ missions: { ...getState().missions, caves: { ...record(), [id]: n } } }); };
  const guard = (id: string): Mob | null => { for (const e of mobs()) if (e.missionCave === id && e.missionOre && e.health > 0 && !e.dyingUntil) return e; return null; };
  const around = (p: Flat, m: number) => { const list = cavesNear(climateNoise(), p.x, p.z, m); for (const c of list) known.set(c.id, c); return list; };
  /** Whether the country round `p` has been looked over for caves: a little of it at a time, or a run stutters. */
  const looked = (p: Flat) => { const noise = climateNoise(); return cavesKnown(noise, p.x, p.z, SEEN_M) || cavesKnown(noise, p.x, p.z, SEEN_M); };
  const sound = (name: 'stoneRise' | 'gateOpen', p: Point, rate: number, reach: number) => getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, reach);

  onAct('missions.cave', (args, by) => {
    const c = typeof args?.id === 'string' ? known.get(args.id) ?? (by && around(by, HERE_M).find((k) => k.id === args.id)) : null;
    if (!c || !by || (away(by, c.nodes[c.hall]) > HERE_M * 2 && away(by, c.mouth) > HERE_M)) return;
    if (args?.step === 'been') move(c.id, BEEN);
    if (args?.step === 'won') move(c.id, WON);
    const e = args?.step === 'rung' ? guard(c.id) : null;
    if (e?.missionSleeps) e.missionRung = now();
  });

  /** On the leader: those who live in a cave somebody is by. */
  const people = (c: Cave, inIt: Flat | null) => {
    const { spawnMob } = getState();
    if (!spawnMob) return;
    if (stage(c.id) < WON && !guard(c.id)) {
      const p = postOf(c), { ore } = heartOf(c);
      spawnMob(p.x, p.z, 'oreheart', p.y, { source: 'mission', group: 'caves', tag: {
        mission: 'caves', missionCave: c.id, missionOre: ore, missionSleeps: true,
        nameKey: `mission.cave.${ore}`, passive: true, rotation: p.turn, ...guardTag(c.tier, getState(), players().filter((q) => q.alive && away(q, p) < SEEN_M), `cave:${c.id}`),
      } });
    }
    // One at a time: the spawner takes so many a second, and none when it is full.
    const all = LURKERS[Math.min(LURKERS.length - 1, c.tier)], i = lurked.get(c.id) ?? 0;
    if (!inIt || i >= all.length) return;
    const g = c.nodes[c.gallery], a = (i / all.length) * Math.PI * 2 + 0.7, x = g.x + Math.cos(a) * g.w * 0.45, z = g.z + Math.sin(a) * g.w * 0.45;
    if (away(inIt, { x, z }) > UNSEEN_M && spawnMob(x, z, all[i], floorAt(c, x, g.y + 1.2, z), { source: 'dungeon', group: 'caves' }) != null) lurked.set(c.id, i + 1);
  };

  /** On whichever browser runs it: its waking, how far it follows, and its lying down again. */
  const mind = (e: Mob, c: Cave, by: readonly (Point & { mps: number; alive?: boolean })[]) => {
    const post = postOf(c), t0 = now();
    if (e.missionSleeps) {
      if (t0 - (e.missionRung ?? -Infinity) > 2000 && !wakes(e, by)) return;
      Object.assign(e, { missionSleeps: false, passive: false, isAggro: true, readyAt: t0 + GUARD.wakeMs + 250 });
      holdGreat(e, t0 + GUARD.wakeMs);
      return;
    }
    if (isDown(e, t0)) return; // still getting up
    if (by.some((p) => p.alive !== false && away(p, post) < GUARD.leashM && Math.abs(p.y - post.y) < 12)) {
      if (e.routed) { e.routed = false; delete e.marchX; delete e.marchZ; }
      return;
    }
    if (away(e.position, post) > GUARD.homeM) { Object.assign(e, { routed: true, isAggro: false, marchX: post.x, marchZ: post.z }); return; }
    delete e.marchX; delete e.marchZ;
    Object.assign(e, { routed: false, isAggro: false, passive: true, missionSleeps: true, isMoving: false, rotation: post.turn, health: e.maxHealth, balance: 0, lastHit: 0 });
  };

  /** Whether this player struck the best vein of `c` just now. */
  const struckHeart = (c: Cave) => {
    const v = heartOf(c);
    for (const [key, at] of struck) if (performance.now() - at < 1000) { const [x, y, z] = key.split('_').map(Number); if (Math.hypot(x - v.x, y - v.y, z - v.z) < GUARD.veinM) return true; }
    return false;
  };

  const seenWaking = (e: Mob, c: Cave) => {
    const p = e.position, f = { x: Math.sin(e.rotation), z: Math.cos(e.rotation) };
    sound('stoneRise', p, 0.8, 70);
    if (away(me(), p) > 26) return;
    const name = t(`mission.cave.${heartOf(c).ore}`);
    getState().addNotification?.('mission.cave.wakes', 'quest', { vars: { name } });
    const eye = (out: number, side: number, up: number): Point => ({ x: p.x + f.x * out + f.z * side, y: p.y + up, z: p.z + f.z * out - f.x * side });
    film([{ from: eye(5.4, 2.2, 0.5), to: eye(4.3, 1.1, 0.9), look: { x: p.x, y: p.y + 0.5, z: p.z }, lookTo: { x: p.x, y: p.y + 2.1, z: p.z }, ms: GUARD.wakeMs - 700, title: `mission.cave.${heartOf(c).ore}` }]);
  };

  return {
    stage, guard,
    /** The caves about this player. */
    near: () => near,
    /** The mouth of the nearest cave about them that is still to be won, for the compass: null to whoever is in one. */
    mouth(p: Flat): Point | null {
      let best: Cave | null = null, least = Infinity;
      for (const c of near) {
        const d = away(p, c.mouth);
        if (within(c, me())) return null;
        if (stage(c.id) < WON && d < least) { best = c; least = d; }
      }
      return best && best.mouth;
    },
    /** Four times a second. */
    tick() {
      const p = me();
      if ((!from || away(p, from) > AGAIN_M) && looked(p)) { from = { x: p.x, z: p.z };
        const next = around(p, SEEN_M);
        if (next.length !== near.length || next.some((c, i) => c !== near[i])) near = next;
      }
      const t0 = now(), all = players().map((q) => {
        const was = last.get(q.id), dt = was ? (t0 - was.at) / 1000 : 0, mps = was && dt > 0.05 ? Math.hypot(q.x - was.x, q.z - was.z) / dt : was?.mps ?? 0;
        last.set(q.id, { x: q.x, z: q.z, at: t0, mps });
        return { x: q.x, y: q.y, z: q.z, id: q.id, alive: q.id === p.id ? getState().isAlive !== false : q.alive !== false, mps };
      });
      for (const c of near) {
        if (!within(c, p)) continue;
        if (firstOfTheirs()) setState({ missionCard: { id: 'mission.cave.found', at: now() } });
        if (stage(c.id) < BEEN) act('missions.cave', { id: c.id, step: 'been' });
        if (guard(c.id)?.missionSleeps && t0 - (rung.get(c.id) ?? -Infinity) > 1000 && struckHeart(c)) { rung.set(c.id, t0); act('missions.cave', { id: c.id, step: 'rung' }); }
      }
      if (leadsWorld()) {
        const led = new Set<string>();
        for (const who of all) for (const c of who.id === p.id ? near : around(who, HERE_M)) {
          const inIt = within(c, who), hall = c.nodes[c.hall];
          if (led.has(c.id) || !(inIt || (away(who, hall) < NEAR_M && who.y < hall.y + 14))) continue;
          led.add(c.id);
          people(c, inIt ? who : null);
        }
      }
      for (const e of [...mobs()]) {
        if (e.mission !== 'caves' || e.dyingUntil || e.health <= 0) continue;
        const c = known.get(String(e.missionCave)) ?? around(e.position, HERE_M).find((k) => k.id === e.missionCave);
        if (!c) continue;
        if (!e.remote) {
          if (!all.some((q) => away(q, c.nodes[c.hall]) < GUARD.emptyM)) { remove(e); continue; }
          mind(e, c, all);
        }
        if (e.missionSleeps) { awake.delete(e.id); if (!slept.has(e.id) && away(p, e.position) < TELL_M && within(c, p)) { slept.add(e.id); if (!hinted) { hinted = true; getState().addNotification?.('mission.cave.sleeps', 'quest'); } } } else if (!awake.has(e.id)) { awake.add(e.id); if ((e.staggerUntil ?? 0) > t0 || e.remote) seenWaking(e, c); }
      }
    },
    killed(e: Mob) { if (e.missionCave && e.missionOre) act('missions.cave', { id: e.missionCave, step: 'won' }); },
    /** The record moved, here or on the leader. */
    changed() {
      for (const id of Object.keys(record())) {
        const n = stage(id), was = told[id] ?? 0;
        if (n === was) continue;
        told[id] = n;
        const c = known.get(id);
        if (!c || !near.includes(c)) continue;
        if (n < WON || away(me(), c.nodes[c.hall]) > HERE_M) continue;
        const { ore } = heartOf(c), prize = prizeOf(c.tier, ore), s = getState();
        s.addToInventory?.(ore, prize.ore); s.addCoins?.(prize.coins); s.grantXP?.(prize.xp, 'Quest');
        emit(EVENTS.caveWon);
        setState({ missionCard: { id: 'mission.cave.won', at: now(), vars: { name: t(`mission.cave.${ore}`), n: prize.ore, ore: t(`mission.cave.ore.${ore}`) } } });
      }
    },
    /** Another world was loaded: what it has already given is not given again. */
    reset() {
      from = null; near = []; hinted = false; known.clear(); lurked.clear(); awake.clear(); slept.clear(); last.clear(); rung.clear();
      told = Object.fromEntries(Object.keys(record()).map((k) => [k, stage(k)]));
    },
  };
}

// run.ts: the night, held (game/vigil.ts), in the running game. The world's leader keeps the record: what lies about, what the fire has eaten, when it went out;
// every browser carries, throws and is bitten for its own player. It comes with the night's chunk, in a world that is held so (night/night.ts).
import { Vector3 } from 'three';
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { playerBlow } from '../combat/damage.ts';
import { isHostile } from '../combat/targeting.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { tonight } from '../game/bloodMoon.ts';
import { retireMob } from '../game/retireMob.ts';
import { story } from '../game/road.ts';
import {
  biteOf, burnt, dawn, deepAfter, feed, heldBy, hungerOf, lays, lightOf, LORD_DRINKS, MARK_EVERY, NIGHT_S, RINGS, ringOf, RISE_COSTS, sanitize, takes, throws, WARMS, WORTH, type Fuel, type Load, type Vigil,
} from '../game/vigil.ts';
import { isWorldFrozenNow, worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { isNumber } from '../net/messages.ts';
import { anyPlayerWithin, me, players } from '../net/players.ts';
import { act, leadsWorld, onAct } from '../net/role.ts';
import { madeFor } from '../night/might.ts';
import { mergeStrings } from '../night/nightStrings.ts';
import { show } from '../arms/armsWorld.ts';
import { theDark } from '../render/theDark.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { GameState } from '../store/gameState.ts';
import type { Flat, Point } from '../types/place.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { STUMP } from '../world/treeCut.ts';
import { landOf } from '../world/worldSeed.ts';
import { TREE_KIND, TREE_KINDS, TREE_STRIDE } from '../world/treeKinds.ts';
import { seen } from '../world/vigilRoad.ts';
import { flight, landing } from './arc.ts';
import { VigilHeld } from './hud.tsx';
import { vigilOf } from './record.ts';
import { VigilWorld } from './scene.tsx';
import { VIGIL_STRINGS } from './words.ts';

/** How near a thing is to be picked up, and how much further off the leader still believes it, metres. */
const REACH_M = 2.6, LATE_M = 3;
/** Whoever stands this near the fire with something for it need not aim; and what comes down this near it is eaten. */
const GIVE_M = 3.1, EATS_M = 2.6;
/** No hand throws further, metres, and nothing is longer in the air, ms. */
const FAR_M = 34, LONG_MS = 2600;
/** A thing in the air is as wide as this to what it meets, and hits like so many light blows. */
const WIDE_M = 1.5;
const HITS: Readonly<Record<Fuel, number>> = { log: 3.2, horn: 4, heart: 2, star: 6 };
/** How a loaded hero walks: a tree on the shoulder is a tree. */
const WALKS: Readonly<Record<Fuel, number>> = { log: 0.78, horn: 0.85, heart: 0.95, star: 0.9 };
/** A thing on the ground has its middle this far over it, metres; and where two logs lie for those who start over. */
const LIES_M = 0.35, AGAIN: readonly Flat[] = [{ x: 3.4, z: 2.2 }, { x: -3.2, z: 2.8 }];
/** A star lights its bearer, and whoever keeps by them, this far, metres. */
const STAR_M = 9;
/** What the day brings, so long after dawn, ms, and how far past the light a star falls, metres. */
const STAR_AFTER_MS = 5000, STAR_OUT = [10, 24] as const;
/** The great beast: how many light blows it stands, and what its plainest blow costs the frailest. It keeps this far inside the dark's edge. */
const BEAST = Object.freeze({ blows: 13, share: 0.12, size: 1.45, inside: 9, near: 62 });
const BEASTS = ['pyrehorn', 'glacimane', 'calderox', 'geodolith'] as const;

const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const byFire = (p: Point, m: number) => flat(p, HEARTH_BRAZIER) < m && Math.abs(p.y - HEARTH_Y) < 6;
const spark = new Vector3();

/** Called once by installNight. Returns what ends it. */
export function installVigil(): () => void {
  const store = useGameStore, S = store.getState;
  story.vigil = true;
  mergeStrings(VIGIL_STRINGS);
  store.setState({ vigilViews: { World: VigilWorld, Held: VigilHeld } });
  const write = (v: Vigil | null) => { if (v && v !== vigilOf()) store.setState({ vigil: v }); };
  const people = () => players().filter((p) => !p.agent).length || 1;
  const mine = () => heldBy(vigilOf(), me().id);
  const sound = (name: Parameters<NonNullable<GameState['playSpatialSound']>>[0], at: Point, rate = 1, reach = 40) => S().playSpatialSound?.(name, [at.x, at.y, at.z], rate, reach);

  // ---- the leader's part ----
  /** What is in the air, by its id and when it comes down on the world's clock. */
  const falls = new Map<number, number>();
  /** The trees that have given their log, by their column. */
  const cut = new Set<string>();
  let day = -1, dayFrom = 0, beastAt: (Flat & { type: string }) | null = null, beastId: number | null = null, brokenBy = -Infinity, heartOf = -1;
  /** Who lies there, by their number: the fire pays once for each who then rises by it. */
  const lies = new Set<number>(), stood = new Set<number>();

  const eats = (id: number) => {
    const v = vigilOf(), o = v?.loads.find((l) => l.id === id);
    if (!v || !o || v.out !== null) return;
    const fed = feed(burnt(v, id), o.kind, people()), { isDay, hearthLit, hearthFlame } = S();
    write(fed);
    // One that grows burns as high as it can.
    if (!isDay && hearthLit && hearthFlame > 0) { store.setState({ hearthFlame: fed.step > v.step ? 1 : Math.min(1, hearthFlame + WARMS * WORTH[o.kind]) }); burns = 0; }
  };
  /** How much of a quarter it has burned since the last was gone, and when that was last looked at on the world's clock. */
  let burns = 0, burnsAt = 0;
  const burnsDown = () => {
    const s = S(), t = worldNow(), dt = Math.min(1, Math.max(0, (t - burnsAt) / 1000));
    burnsAt = t;
    if (s.isDay || s.dawnRush || !s.hearthLit || !(s.hearthFlame > 0) || vigilOf()?.out !== null) { if (s.isDay) burns = 0; return; }
    burns += (dt * hungerOf(tonight(s), people())) / NIGHT_S;
    if (burns >= 1) { burns = 0; store.setState({ hearthFlame: Math.max(0, s.hearthFlame - 0.25) }); }
  };
  /** Open ground `out` metres from the fire, on the bearing nearest `turn` that has some, or null. */
  const openGround = (out: number, turn: number): Point | null => {
    for (let k = 0; k < 24; k++) {
      const a = turn + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.26, x = HEARTH_BRAZIER.x + Math.sin(a) * out, z = HEARTH_BRAZIER.z + Math.cos(a) * out, here = surfaceBlockAt(x, z);
      if (here.isWater || here.stack) continue;
      if ([[2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dz]) => { const there = surfaceBlockAt(x + dx, z + dz); return !there.isWater && Math.abs(there.groundY - here.groundY) < 1.7; })) return { x, y: here.groundY + 0.5, z };
    }
    return null;
  };
  /** From the world's seed and the night, so that a reload finds the same day. */
  const roll = (salt: number) => { const n = Math.sin(landOf(S().worldSeed ?? 1) % 9973 * 12.9898 + tonight(S()) * 78.233 + salt * 37.719) * 43758.5453; return n - Math.floor(n); };
  const beast = () => mobsQuery.entities.find((e) => e.missionVigil === true && e.health > 0 && !e.dyingUntil) ?? null;

  const newDay = (n: number) => {
    const v = vigilOf()!, old = beast();
    dayFrom = worldNow(); beastAt = null; beastId = null;
    if (old) retireMob(old);
    if (v.dawns > 0 && v.beast !== n) {
      const at = openGround(Math.min(ringOf(v.step), RINGS[RINGS.length - 1]) - BEAST.inside, roll(2) * Math.PI * 2);
      if (at) beastAt = { x: at.x, z: at.z, type: BEASTS[Math.floor(roll(3) * BEASTS.length)] };
    }
    // Yesterday's star has gone out where it lay.
    if (v.star !== n && v.loads.some((o) => o.kind === 'star' && o.by === null)) write({ ...v, loads: v.loads.filter((o) => o.kind !== 'star' || o.by !== null) });
  };
  const byDay = () => {
    const v = vigilOf()!, s = S(), n = tonight(s);
    if (day !== n) { day = n; newDay(n); return; }
    if (v.dawns > 0 && v.star !== n && worldNow() - dayFrom > STAR_AFTER_MS) {
      const at = openGround(Math.min(ringOf(v.step), 170) + STAR_OUT[0] + (STAR_OUT[1] - STAR_OUT[0]) * roll(1), roll(4) * Math.PI * 2);
      write({ ...(at ? lays(v, 'star', at) : v), star: n });
    }
    if (beastAt && beastId === null && anyPlayerWithin(beastAt.x, beastAt.z, BEAST.near)) {
      const { health, damage } = madeFor(s, players(), BEAST, 'vigil');
      beastId = s.spawnMob?.(beastAt.x, beastAt.z, beastAt.type, null, { source: 'mission', group: 'vigil', tag: { mission: 'vigil', missionVigil: true, missionSize: BEAST.size, elite: 'captain', passive: false, health, maxHealth: health, damage } as Partial<Mob> }) ?? null;
    }
  };
  /** The fire is out: the dawn comes, and with it another try. */
  const goesOut = () => {
    const v = vigilOf()!, { siege } = S();
    if (v.out !== null) return;
    write({ ...v, out: v.held });
    if (siege && !siege.broken) store.setState({ siege: { ...siege, broken: true } });
    S().startDawnRush?.();
  };
  const daybreak = () => {
    const v = vigilOf();
    if (!v || !leadsWorld()) return;
    let next = dawn(v);
    if (v.out !== null) {
      falls.clear(); cut.clear(); day = -1; heartOf = -1;
      // From the last mark, with that night's dark before them again. Who comes next is settled anew (night/lords/run.ts).
      store.setState({ nightCount: next.held, hearthFlame: 1, fireOutOn: 0, lords: null });
      // The wood near the fire does not grow again: whoever starts over finds some.
      next = AGAIN.reduce((n, { x, z }) => lays(n, 'log', { x: HEARTH_BRAZIER.x + x, y: HEARTH_Y + 1.2 + LIES_M, z: HEARTH_BRAZIER.z + z }), next);
    }
    write(next);
    store.setState({ dark: deepAfter(next.held) });
  };

  // ---- what anybody asks of it ----
  const offs = [
    onAct('vigil.tree', (a, by) => {
      const { x, y, z } = a ?? {}, v = vigilOf();
      if (!v || !isNumber(x) || !isNumber(y) || !isNumber(z) || flat(by, { x, z }) > 14 || Math.abs(by.y - y) > 14) return;
      const key = `${Math.floor(x)}_${Math.floor(z)}`;
      if (cut.has(key)) return;
      cut.add(key);
      write(lays(v, 'log', { x, y, z }));
    }),
    onAct('vigil.take', (a, by) => {
      const v = vigilOf(), o = v?.loads.find((l) => l.id === a?.id);
      if (!v || !o || falls.has(o.id) || flat(o, by) > REACH_M + LATE_M || Math.abs(o.y - by.y) > 6) return;
      write(takes(v, o.id, by.id));
    }),
    onAct('vigil.throw', (a, by) => {
      const { x, y, z, ms } = a ?? {}, v = vigilOf(), o = heldBy(v, by.id);
      if (!v || !o || !isNumber(x) || !isNumber(y) || !isNumber(z) || !isNumber(ms) || Math.hypot(x - by.x, z - by.z) > FAR_M || Math.abs(y - by.y) > 60) return;
      const air = Math.round(Math.min(LONG_MS, Math.max(120, ms)));
      write(throws(v, by.id, by, { x, y, z }, air));
      falls.set(o.id, worldNow() + air);
    }),
    // The fire is what brings one back who fell in the night, and it pays.
    onAct('vigil.rose', (_a, by) => {
      const s = S();
      if (!lies.delete(by.id) || s.isDay || !s.hearthLit || !(s.hearthFlame > 0)) return;
      store.setState({ hearthFlame: Math.max(0, s.hearthFlame - RISE_COSTS) });
    }),
    on(EVENTS.siegeBroken, () => { brokenBy = performance.now(); }),
    on(EVENTS.mobKill, (_type, at, _source, e) => {
      if (!e || !at || !leadsWorld()) return;
      const place = { x: at[0], y: (floorAt(at[0], at[2], at[1] + 1) ?? at[1] - 0.4 - LIES_M) + LIES_M, z: at[2] }, ends = !!e.missionLord || e.siegeRole === 'captain';
      if (e.missionVigil === true) { const v = vigilOf(); beastAt = null; if (v) write({ ...lays(v, 'horn', place), beast: day }); return; }
      // Whether that was the last of it the siege knows once everybody has heard of the kill.
      if (ends) setTimeout(() => { const v = vigilOf(); if (v && v.out === null && heartOf !== S().nightCount && performance.now() - brokenBy < 1000) { heartOf = S().nightCount; write(lays(v, 'heart', place)); } }, 0);
    }),
    on(EVENTS.dawn, daybreak),
    store.subscribe((s, was) => {
      if (s.worldLoadedAt !== was.worldLoadedAt) return;
      // This player's own fall and rise.
      if (s.isAlive !== was.isAlive) {
        if (!s.isAlive) { const p = me(); if (mine()) act('vigil.throw', { ...landing(p, { x: 0, y: 0, z: 0 }, floorAt), ms: 200 }); } else if (!s.liftedUp && !s.isDay) { act('vigil.rose'); s.addNotification?.('vigil.calls', 'warning'); }
      }
      if (!s.isDay && s.vigil && s.hearthFlame < was.hearthFlame && s.hearthFlame > 0 && s.hearthFlame <= 0.5) {
        s.addNotification?.(s.hearthFlame > 0.25 ? 'vigil.low' : 'vigil.last', 'danger');
        sound('heartbeat', { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 1, z: HEARTH_BRAZIER.z }, 0.7, 200);
      }
      if (s.vigil !== was.vigil) changed(sanitize(was.vigil), vigilOf(s));
      if (!leadsWorld() || !s.vigil) return;
      if (!s.isDay && s.hearthLit && s.hearthFlame === 0 && was.hearthFlame > 0) queueMicrotask(goesOut);
      // A lord that beat everybody drinks of the fire before it goes.
      if (s.siege?.broken && was.siege && !was.siege.broken) setTimeout(() => {
        if (performance.now() - brokenBy < 1000 || S().isDay || vigilOf()?.out !== null || !(S().hearthFlame > 0)) return;
        store.setState({ hearthFlame: Math.max(0, S().hearthFlame - LORD_DRINKS) });
        S().addNotification?.('vigil.drinks', 'danger');
      }, 50);
    }),
  ];

  // ---- everybody's: what the fire does is seen and heard on every page ----
  function changed(was: Vigil | null, v: Vigil | null) {
    if (!v || !was) return;
    const s = S(), at = { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 1.6, z: HEARTH_BRAZIER.z };
    const ate = v.step > was.step || (v.step === was.step && v.fed > was.fed) || (v.step === RINGS.length && v.held === was.held && v.out === null && was.loads.some((o) => byFire(o, EATS_M) && !v.loads.some((l) => l.id === o.id))); // a whole fire counts no more
    if (ate) {
      s.triggerGPUSparks?.(spark.set(at.x, at.y, at.z), '#FFC24A', 80, 'fireball');
      sound('ignite', at, 0.8, 60);
      s.triggerCameraShake?.(0.4);
    }
    if (v.step > was.step) {
      show('quake', 1500, { x: at.x, y: HEARTH_Y + 0.15, z: at.z, r: 24, color: '#FFC24A', seed: 0.4, told: true });
      s.triggerBloomSpike?.(700);
      sound('dawnSwell', at, 1.1, 400);
      s.triggerCameraShake?.(1.2);
      s.addNotification?.(ringOf(v.step) === Infinity ? 'vigil.whole' : 'vigil.grows', 'reward');
    }
    // Each page pays its own player for a night once (night/dawnPay.ts): those before them again are paid again.
    if (v.out === null && was.out !== null) store.setState({ lastRewardedNight: Math.min(s.lastRewardedNight, v.held) });
    if (v.out !== null && was.out === null) store.setState({ missionCard: { id: 'vigil.lost', at: worldNow(), grand: true } });
    else if (v.held > was.held) store.setState({ missionCard: { id: v.held % MARK_EVERY === 0 ? 'vigil.mark' : 'vigil.night', vars: { n: v.held }, at: worldNow(), grand: true } });
  }

  // ---- this player's hands ----
  const floorAt = (x: number, z: number, y: number) => S().getMobFloor?.(x, z, y) ?? null;
  const near = (): Load | null => {
    const v = vigilOf(), p = me();
    let best: Load | null = null, far = REACH_M;
    for (const o of v?.loads ?? []) { const d = flat(o, p); if (o.by === null && !flight.inAir(o, worldNow()) && d < far && Math.abs(o.y + 1 - p.y) < 3) { best = o; far = d; } }
    return best;
  };
  const look = new Vector3();
  let left = { key: '', at: -Infinity };
  /** Out of the hand: into the fire when it is meant and near enough, or else as far as an arm throws it. */
  const lets = (o: Load, thrown: boolean) => {
    // Once for each time it is in hand, or the leader has not answered: a second press before that is the same throw.
    const key = `${o.id} ${o.n}`;
    if (left.key === key && performance.now() - left.at < 1500) return;
    left = { key, at: performance.now() };
    const p = me(), d = S().gameCamera?.getWorldDirection(look) ?? look.set(0, 0, -1), away = flat(p, HEARTH_BRAZIER), flatly = Math.hypot(d.x, d.z) || 1;
    const meant = ((HEARTH_BRAZIER.x - p.x) * d.x + (HEARTH_BRAZIER.z - p.z) * d.z) / (flatly * (away || 1));
    if (away < (thrown ? 17 : GIVE_M) && (meant > 0.9 || away < GIVE_M)) { act('vigil.throw', { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.7, z: HEARTH_BRAZIER.z, ms: 260 + away * 55 }); sound('hurl', p); return; }
    const v = o.kind === 'log' ? 12 : 16;
    const to = thrown ? landing(p, { x: d.x * v, y: Math.max(1.5, d.y * v + 4), z: d.z * v }, floorAt) : landing({ x: p.x + (d.x / flatly) * 1.1, y: p.y, z: p.z + (d.z / flatly) * 1.1 }, { x: 0, y: 0, z: 0 }, floorAt);
    act('vigil.throw', to);
    if (thrown) { sound('hurl', p); strikes(o, { x: p.x, y: p.y, z: p.z }, to, to.ms); }
  };
  /** Whom a thing thrown by this player meets on its way. */
  const strikes = (o: Load, from: Point, to: Point, ms: number) => {
    const t0 = worldNow(), hit = new Set<number>(), blow = Math.round(playerBlow(S()) * HITS[o.kind]);
    const id = setInterval(() => {
      const u = Math.min(1, (worldNow() - t0) / ms), at = flight.at(from, to, ms, u);
      for (const e of [...mobsQuery.entities]) {
        if (hit.has(e.id) || !isHostile(e) || !(e.health > 0) || Math.hypot(e.position.x - at.x, e.position.z - at.z) > WIDE_M || Math.abs(e.position.y - at.y) > 2.2) continue;
        hit.add(e.id);
        GameMethods.damageMob?.(e.id, blow, 'physical', 'player');
        sound('slam', at, 1.2, 30);
      }
      if (u >= 1) clearInterval(id);
    }, 40);
  };
  GameMethods.vigil = {
    use() {
      const has = mine(), o = has ? null : near();
      if (has) lets(has, false); else if (o) act('vigil.take', { id: o.id });
      return !!(has || o);
    },
    offer: () => (mine() ? 'vigil.act.drop' : near() ? 'vigil.act.take' : null),
    throws() {
      const o = mine();
      if (o) lets(o, true);
      return !!o;
    },
    hand: mine,
    walk: () => { const o = seen.hands; return o ? WALKS[o.kind] : 1; },
    felled: (at) => { if (TREE_KINDS[at.kind] !== 'sapling' && TREE_KINDS[at.kind] !== 'stool') act('vigil.tree', { x: at.x, y: at.y + 0.3, z: at.z }); },
  };

  let quarter = 0, steps = 0, gaveAt = -Infinity, was = performance.now(), bitten = 0;
  const lookForTree = (p: Flat) => {
    const R = lightOf(vigilOf()!.step, S().hearthFlame, S().isDay) - 2;
    let best = Infinity;
    seen.tree = null;
    for (const trees of loadedTrees.chunks.values()) for (let i = 0; i < trees.length; i += TREE_STRIDE) {
      if (trees[i + 3] >= STUMP || trees[i + 3] === TREE_KIND.sapling || trees[i + 3] === TREE_KIND.great) continue;
      const x = trees[i], z = trees[i + 2], d = Math.hypot(x - p.x, z - p.z);
      if (d < best && Math.hypot(x - HEARTH_BRAZIER.x, z - HEARTH_BRAZIER.z) < R) { best = d; seen.tree = { x, z }; }
    }
  };
  /** What is carried lies where its bearer is, near enough, or where they were last on dry land, on the leader's record: for whoever comes after one who left with it, or after the leader's page is opened anew. */
  const followed = (v: Vigil | null) => {
    if (!v || !leadsWorld()) return v;
    const loads = v.loads.map((o) => {
      const q = o.by !== null && players().find((b) => b.id === o.by && b.alive), y = q && flat(q, o) > 3 && !surfaceBlockAt(q.x, q.z).isWater ? floorAt(q.x, q.z, q.y) : null;
      return q && y !== null ? { ...o, x: q.x, y: y + LIES_M, z: q.z } : o;
    });
    if (loads.some((o, i) => o !== v.loads[i])) write({ ...v, loads });
    return vigilOf();
  };
  const tick = () => {
    const now = performance.now(), dt = Math.min(0.5, (now - was) / 1000), v = ++steps % 12 ? vigilOf() : followed(vigilOf());
    was = now;
    if (v && leadsWorld()) for (const q of players()) { if (q.alive) stood.add(q.id); else if (stood.delete(q.id)) lies.add(q.id); }
    if (!v || isWorldFrozenNow()) return;
    const s = S(), p = me(), leads = leadsWorld();
    seen.hands = heldBy(v, p.id);
    if (leads) {
      for (const [id, at] of falls) if (worldNow() >= at) { falls.delete(id); const o = vigilOf()!.loads.find((l) => l.id === id); if (o && byFire(o, EATS_M)) eats(id); }
      // Whoever left with it left it.
      const gone = v.loads.filter((o) => o.by !== null && !players().some((q) => q.id === o.by));
      if (gone.length) write({ ...v, loads: v.loads.map((o) => (gone.includes(o) ? { ...o, by: null } : o)) });
    }
    if (seen.hands && p.alive && byFire(p, GIVE_M) && now - gaveAt > 900) { gaveAt = now; lets(seen.hands, false); }
    if (++quarter % 3) return;
    // The dark beyond the light: nothing at first, and then it bites. A star in the hand keeps it off.
    // Where it is seen to end: that moves, in or out, a little behind what the fire has.
    const R = lightOf(v.step, s.hearthFlame, s.isDay), out = flat(p, HEARTH_BRAZIER) - (theDark.to < Infinity ? Math.max(theDark.reach, R) : R);
    if (leads) burnsDown();
    const lit = v.loads.some((o) => o.kind === 'star' && o.by !== null && players().some((q) => q.id === o.by && flat(q, p) < STAR_M));
    theDark.star = lit;
    seen.dark = p.alive && s.gameStarted && out > 1 && !lit ? seen.dark + dt * 3 : 0;
    const bite = biteOf(seen.dark);
    if (bite && now - bitten > 900) { bitten = now; s.damagePlayer(Math.max(1, Math.round(s.maxHealth * bite)), 'dark', null, 'vigil:dark'); }
    const b = beast();
    seen.beast = b ? { x: b.position.x, z: b.position.z } : leads && s.isDay ? beastAt : null;
    if (quarter % 12 === 0) lookForTree(p);
    if (leads && s.isDay && v.out === null && !s.dawnRush) byDay();
  };
  const timer = setInterval(tick, 85);
  return () => { clearInterval(timer); for (const off of offs) off(); delete GameMethods.vigil; story.vigil = false; };
}

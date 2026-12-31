// shrineHoldRun.ts: the hold at a frontier shrine, run (W3-B R2). The rules are night/shrineHold.ts's, pure; this
// runs them on the world clock, so a pause or a hit-stop holds the hold too.
//
// At the start it makes room for its waves under the night's mob cap (the horn's clearance, night/siegeDirector.js:
// the day's calm mobs farthest away dissolve without a reward). Each wave's members go through the spawn door
// (systems/spawnMob.js) as source 'shrine', so they spend the shared budget and never pass the cap; a member the door
// refuses waits, in order, for a later step, and tries a little further round. They march on the crystal, aggroed. The live hold is the store's
// shrineHold ({ key, x, z, wave, left, outsideSince }), written only when it starts, when a wave comes or one of it falls, when the
// player crosses the ring and when it ends: the HUD bar and the ring read it (night/shrineHoldViews.jsx).
import type { StoreApi } from 'zustand';
import type { Mob } from '../ecs/entity.ts';
import type { GameState, NoticeKind } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import type { Spawn } from './groupPlacement.ts';
import { HOLD, keeperOf, keeperStrength, shrineWaves, waveSpawnPoints, waveStrength, canStartHold, createHold, stepHold, type Hold, type ShrineSite } from './shrineHold.ts';
import { madeFor, metBy } from './might.ts';
import { players } from '../net/players.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { hornClearance } from './siegeDirector.ts';
import { siegeParams } from '../game/dayNight.ts';
import { retireMob } from '../game/retireMob.ts';
import { net } from '../net/role.ts';
import { zoneTier } from '../world/zoneTier.ts';
import type { Line } from '../i18n/i18n.ts';

export const HOLD_NOTICE = Object.freeze({
  dragon: 'notice.holdDragon', begun: 'notice.holdBegun', wave: 'notice.holdWave', keeper: 'notice.holdKeeper', lit: 'notice.shrineLit', left: 'notice.holdLeft', fell: 'notice.holdFell',
});

/** How far round the ring a member looks for clear ground, radians: about 2 m. */
const RING_STEP = 0.11;

export interface HoldDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  spawn: Spawn;
  mobs: () => Iterable<Mob>;
  /** World ms, and performance ms. */
  now: () => number;
  wallNow?: () => number;
  /** Whoever holds the light at (x, z). */
  holder?: ((x: number, z: number) => (Flat & { alive: boolean }) | null | undefined) | null;
  /** How far into the wild the shrine at (x, z) stands. */
  tier?: (x: number, z: number) => number;
}

/**
 * The runner. `begin(site)` starts a hold at { key, x, y, z } (y the ground
 * the ring lies on) and returns
 * canStartHold's verdict; `tick()` steps it.
 */
export function makeShrineHold({ getState, setState, spawn, mobs, now, wallNow = () => performance.now(), holder = null, tier: tierAt = zoneTier }: HoldDeps) {
  /** Whoever holds the light: with friends, the one nearest it, so any of them inside the ring keeps it. */
  const near = (site: Flat) => holder?.(site.x, site.z) ?? { ...getState().playerPosition, alive: getState().isAlive !== false, out: null };
  let ev: Hold | null = null;
  let queue: (Flat & { type: string; wave: number; tries: number; tag: Partial<Mob> })[] = []; // wave by wave, leader first
  const placedIn = new Set<number>(); // the waves at least one member of which stands

  const notify = (key: Line, kind: NoticeKind) => { getState().addNotification?.(key, kind); net.tell?.(key, kind); };

  const end = () => {
    ev = null;
    queue = [];
    placedIn.clear();
    setState({ shrineHold: null });
  };

  /** Whoever came for the shrine `key` and still stands goes as its light takes them. */
  const dismiss = (key: string) => { for (const e of [...mobs()]) if (e.holdKey === key && e.health > 0) retireMob(e, wallNow()); };

  const room = (ev: Hold, need: number) => {
    const s = getState();
    const p = near(ev);
    const list = [...mobs()];
    const alive = list.filter((e) => e.health > 0).length;
    const cap = siegeParams(s.isDay ? 0 : s.nightCount, zoneTier(p.x, p.z)).maxMobs;
    const ids = new Set(hornClearance(
      list.map((e) => ({ id: e.id, x: e.position.x, z: e.position.z, isAggro: e.isAggro, natural: e.natural, health: e.health })),
      { px: p.x, pz: p.z, free: cap - alive, need },
    ));
    for (const e of list) if (ids.has(e.id)) retireMob(e, wallNow());
  };

  const place = (ev: Hold) => {
    while (queue.length) {
      const first = queue[0];
      const { type, wave, tag } = first;
      // A tree, a rock or water where it should stand: it looks a step further round the ring each time, both ways, or
      // one bad spot would hold up everyone behind it to the end.
      const a = Math.ceil(first.tries / 2) * (first.tries % 2 ? RING_STEP : -RING_STEP);
      const dx = first.x - ev.x, dz = first.z - ev.z;
      const x = ev.x + dx * Math.cos(a) - dz * Math.sin(a), z = ev.z + dx * Math.sin(a) + dz * Math.cos(a);
      const id = spawn(x, z, type, null, {
        source: 'shrine', group: `hold#${ev.key}#w${wave}`,
        tag: { holdKey: ev.key, isAggro: true, marchX: ev.x, marchZ: ev.z, ...tag },
      });
      if (id == null) { first.tries++; break; }
      queue.shift();
      // The second wave's line comes with its first mob, never for a wave still waiting on the door.
      if (!placedIn.has(wave)) {
        placedIn.add(wave);
        if (wave > 0) notify(wave === HOLD.waves - 1 ? HOLD_NOTICE.keeper : HOLD_NOTICE.wave, 'warning');
      }
    }
  };

  function begin(site: ShrineSite & { y?: number | null }) {
    const s = getState();
    const p = near(site);
    // Its holder's life is what counts: the leader may lie dead while a friend stands here.
    const verdict = canStartHold({ ...s, isAlive: p.alive }, site, p.x, p.z);
    // Only the dragon's refusal is said: the rest are a press at the wrong moment.
    if (!verdict.ok) {
      if (verdict.reason === 'dragon') notify(HOLD_NOTICE.dragon, 'warning');
      return verdict;
    }
    const tier = tierAt(site.x, site.z);
    ev = createHold({ ...site, tier }, now());
    queue = [];
    placedIn.clear();
    dismiss(ev.key); // a try that failed left its monsters to fight on, its keeper too: this one brings its own
    room(ev, Math.max(...shrineWaves(tier).map((w) => w.length)) + 2);
    setState({ shrineHold: { key: ev.key, x: ev.x, y: site.y ?? null, z: ev.z, startedAt: ev.startedAt, wave: 0, left: 0, outsideSince: null } });
    notify(HOLD_NOTICE.begun, 'quest');
    tick();
    return verdict;
  }

  function tick() {
    if (!ev) return null;
    const s = getState();
    // A load in the hold's middle cleared it (the store's loadWorldData): that world's hold is over, unlit.
    if (!s.shrineHold) { ev = null; queue = []; placedIn.clear(); return 'dropped'; }
    const p = near(ev);
    let up = 0, keeper = queue.some((q) => q.tag.great);
    for (const e of mobs()) if (e.holdKey === ev.key && e.health > 0 && !e.dyingUntil && !e.isAlly) { up += 1; keeper ||= !!e.great; }
    const r = stepHold(ev, { now: now(), x: p.x, z: p.z, alive: p.alive, standing: up + queue.length, keeper });
    if (r.outcome === 'lit') {
      const key = ev.key;
      dismiss(key);
      s.lightShrine?.(key);
      notify(HOLD_NOTICE.lit, 'success');
      end();
      return 'lit';
    }
    if (r.outcome === 'failed') {
      notify(HOLD_NOTICE[r.reason!], 'warning');
      end();
      return 'failed';
    }
    const hold = r.ev, here = players(), by = metBy(s, here);
    for (const w of r.waves) {
      const types: readonly string[] = shrineWaves(hold.tier)[w], last = w === HOLD.waves - 1 ? keeperOf(hold.key, hold.tier) : null, { tough, fierce } = waveStrength(hold.tier);
      const spots = waveSpawnPoints(hold.key, w, types.length + (last ? 1 : 0), hold.x, hold.z);
      if (last) {
        const { health, damage } = madeFor(s, here, keeperStrength(hold.tier), 'shrine');
        queue.push({ ...spots[types.length], type: last.type, wave: w, tries: 0, tag: {
          great: 'shrine', elite: 'captain', nameKey: last.nameKey, missionSize: last.size, missionReach: (last.type === 'moss_brute' ? 3 : 2.5) * last.size * 0.9, missionStandoff: 1.5 * last.size, health, maxHealth: health, damage,
        } });
      }
      types.forEach((type, i) => {
        const { health, damage } = MOB_TYPES[type];
        const full = Math.round(health * tough * by.tough);
        queue.push({ ...spots[i], type, wave: w, tries: 0, tag: { health: full, maxHealth: full, damage: Math.round(damage * fierce * by.fierce) } });
      });
    }
    const left = up + queue.length;
    if ((hold.outsideSince === null) !== (ev.outsideSince === null) || hold.wave !== s.shrineHold.wave || left !== s.shrineHold.left) {
      setState({ shrineHold: { ...s.shrineHold, outsideSince: hold.outsideSince, wave: hold.wave, left } });
    }
    ev = hold;
    place(hold);
    return null;
  }

  return {
    begin,
    tick,
    /** @internal the members waiting for the door, for tests. */
    get waiting() { return queue.length; },
  };
}

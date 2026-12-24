// shrineHoldRun.js — the hold at a frontier shrine, run (W3-B R2). The rules are night/shrineHold.js's, pure; this
// runs them on the world clock, so a pause or a hit-stop holds the hold too.
//
// At the start it makes room for both waves under the night's mob cap (the horn's clearance, night/siegeDirector.js:
// the day's calm mobs farthest away dissolve without a reward). Each wave's members go through the spawn door
// (systems/spawnMob.js) as source 'shrine', so they spend the shared budget and never pass the cap; a member the door
// refuses waits, in order, for a later step, and tries a little further round. They march on the crystal, aggroed. The live hold is the store's
// shrineHold ({ key, x, z, startedAt, durationMs, outsideSince, away }), written only when it starts, when the player
// goes out of the light or comes back and when it ends: the HUD bar and the ring read it (night/shrineHoldViews.jsx).
import type { StoreApi } from 'zustand';
import type { Mob } from '../ecs/entity.ts';
import type { GameState, NoticeKind } from '../store/gameState.ts';
import type { Flat } from '../types/place.ts';
import type { Spawn } from './groupPlacement.ts';
import { shrineWaves, waveSpawnPoints, canStartHold, createHold, stepHold, type Hold, type ShrineSite } from './shrineHold.ts';
import { hornClearance } from './siegeDirector.ts';
import { siegeParams } from '../game/dayNight.ts';
import { retireMob } from '../game/retireMob.ts';
import { net } from '../net/role.ts';
import { zoneTier } from '../world/zoneTier.ts';
import type { Line } from '../i18n/i18n.ts';

export const HOLD_NOTICE = Object.freeze({
  dragon: 'notice.holdDragon', begun: 'notice.holdBegun', wave: 'notice.holdWave', lit: 'notice.shrineLit', left: 'notice.holdLeft', lost: 'notice.holdLost', fell: 'notice.holdFell',
});

/** How far round the ring a member looks for clear ground, radians: about 2 m. */
const RING_STEP = 0.11;

export interface HoldDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState'> {
  spawn: Spawn;
  mobs: () => Iterable<Mob>;
  /** World ms, and performance ms. */
  now: () => number;
  wallNow?: () => number;
  /** Whoever holds the light at (x, z), and what keeps it from them, if anything does. */
  holder?: ((x: number, z: number) => (Flat & { alive: boolean; out?: Hold['away'] }) | null | undefined) | null;
}

/**
 * The runner. `begin(site)` starts a hold at { key, x, y, z } (y the ground
 * the ring lies on) and returns
 * canStartHold's verdict; `tick()` steps it.
 */
export function makeShrineHold({ getState, setState, spawn, mobs, now, wallNow = () => performance.now(), holder = null }: HoldDeps) {
  /** Whoever holds the light: with friends, the one nearest it, so any of them inside the ring keeps it. */
  const near = (site: Flat) => holder?.(site.x, site.z) ?? { ...getState().playerPosition, alive: getState().isAlive !== false, out: null };
  let ev: Hold | null = null;
  let queue: (Flat & { type: string; wave: number; tries: number })[] = []; // wave by wave, leader first
  const placedIn = new Set<number>(); // the waves at least one member of which stands

  const notify = (key: Line, kind: NoticeKind) => { getState().addNotification?.(key, kind); net.tell?.(key, kind); };

  const end = () => {
    ev = null;
    queue = [];
    placedIn.clear();
    setState({ shrineHold: null });
  };

  const room = (ev: Hold, need: number) => {
    const s = getState();
    const p = near(ev);
    const list = [...mobs()];
    const alive = list.filter((e) => e.health > 0).length;
    const cap = siegeParams(s.isDay ? 0 : s.nightCount, zoneTier(p.x, p.z)).maxMobs;
    const ids = new Set(hornClearance(
      list.map((e) => ({ id: e.id, x: e.position.x, z: e.position.z, isStatic: e.isStatic, isAggro: e.isAggro, siegeRole: e.siegeRole ?? e.holdKey, health: e.health })),
      { px: p.x, pz: p.z, free: cap - alive, need },
    ));
    for (const e of list) if (ids.has(e.id)) retireMob(e, wallNow());
  };

  const place = (ev: Hold) => {
    while (queue.length) {
      const first = queue[0];
      const { type, wave } = first;
      // A tree, a rock or water where it should stand: it looks a step further round the ring each time, both ways, or
      // one bad spot would hold up everyone behind it to the end.
      const a = Math.ceil(first.tries / 2) * (first.tries % 2 ? RING_STEP : -RING_STEP);
      const dx = first.x - ev.x, dz = first.z - ev.z;
      const x = ev.x + dx * Math.cos(a) - dz * Math.sin(a), z = ev.z + dx * Math.sin(a) + dz * Math.cos(a);
      const id = spawn(x, z, type, null, {
        source: 'shrine', group: `hold#${ev.key}#w${wave}`,
        tag: { holdKey: ev.key, isAggro: true, marchX: ev.x, marchZ: ev.z },
      });
      if (id == null) { first.tries++; break; }
      queue.shift();
      // The second wave's line comes with its first mob, never for a wave still waiting on the door.
      if (!placedIn.has(wave)) {
        placedIn.add(wave);
        if (wave > 0) notify(HOLD_NOTICE.wave, 'warning');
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
    const tier = zoneTier(site.x, site.z);
    ev = createHold({ ...site, tier }, now());
    queue = [];
    placedIn.clear();
    room(ev, shrineWaves(tier).reduce((n, w) => n + w.length, 0));
    setState({ shrineHold: { key: ev.key, x: ev.x, y: site.y ?? null, z: ev.z, startedAt: ev.startedAt, durationMs: ev.durationMs, outsideSince: null, away: null } });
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
    const r = stepHold(ev, { now: now(), x: p.x, z: p.z, alive: p.alive, out: p.out });
    if (r.outcome === 'lit') {
      const key = ev.key;
      for (const e of [...mobs()]) if (e.holdKey === key && e.health > 0) retireMob(e, wallNow());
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
    if (r.ev.away !== ev.away) {
      setState({ shrineHold: { ...s.shrineHold, outsideSince: r.ev.outsideSince, away: r.ev.away } });
    }
    const hold = r.ev;
    ev = hold;
    for (const w of r.waves) {
      const types = shrineWaves(hold.tier)[w];
      waveSpawnPoints(hold.key, w, types.length, hold.x, hold.z).forEach((pt, i) => queue.push({ ...pt, type: types[i], wave: w, tries: 0 }));
    }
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

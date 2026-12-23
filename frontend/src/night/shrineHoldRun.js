// shrineHoldRun.js — the hold at a frontier shrine, run (W3-B R2). The rules are night/shrineHold.js's, pure; this
// runs them on the world clock, so a pause or a hit-stop holds the hold too.
//
// At the start it makes room for both waves under the night's mob cap (the horn's clearance, night/siegeDirector.js:
// the day's calm mobs farthest away dissolve without a reward). Each wave's members go through the spawn door
// (systems/spawnMob.js) as source 'shrine', so they spend the shared budget and never pass the cap; a member the door
// refuses waits, in order, for a later step. They march on the crystal, aggroed. The live hold is the store's
// shrineHold ({ key, x, z, startedAt, durationMs, outsideSince }), written only when it starts, when the player
// crosses the ring and when it ends: the HUD bar and the ring read it (night/shrineHoldViews.jsx).
import { shrineWaves, waveSpawnPoints, canStartHold, createHold, stepHold } from './shrineHold.js';
import { hornClearance } from './siegeDirector.js';
import { siegeParams } from '../game/dayNight.js';
import { retireMob } from '../game/retireMob.js';
import { net } from '../net/role.js';
import { zoneTier } from '../world/zoneTier.js';

export const HOLD_NOTICE = Object.freeze({
  dragon: 'notice.holdDragon', begun: 'notice.holdBegun', wave: 'notice.holdWave', lit: 'notice.shrineLit', left: 'notice.holdLeft', fell: 'notice.holdFell',
});

/**
 * The runner over `deps`: { getState, setState, spawn(x, z, type, y, opts) -> id | null (the door), mobs() -> live
 * mobs, now() -> world ms, wallNow() -> performance ms }. `begin(site)` starts a hold at { key, x, y, z } (y the ground
 * the ring lies on) and returns
 * canStartHold's verdict; `tick()` steps it.
 */
export function makeShrineHold({ getState, setState, spawn, mobs, now, wallNow = () => performance.now(), holder = null }) {
  /** Whoever holds the light: with friends, the one nearest it, so any of them inside the ring keeps it. */
  const near = (site) => holder?.(site.x, site.z) ?? { ...getState().playerPosition, alive: getState().isAlive !== false };
  let ev = null;
  let queue = []; // { x, z, type, wave }, wave by wave, leader first
  const placedIn = new Set(); // the waves at least one member of which stands

  const notify = (key, kind) => { getState().addNotification?.(key, kind); net.tell?.(key, kind); };

  const end = () => {
    ev = null;
    queue = [];
    placedIn.clear();
    setState({ shrineHold: null });
  };

  const room = (need) => {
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

  const place = () => {
    while (queue.length) {
      const { x, z, type, wave } = queue[0];
      const id = spawn(x, z, type, null, {
        source: 'shrine', group: `hold#${ev.key}#w${wave}`,
        tag: { holdKey: ev.key, isAggro: true, marchX: ev.x, marchZ: ev.z },
      });
      if (id == null) break;
      queue.shift();
      // The second wave's line comes with its first mob, never for a wave still waiting on the door.
      if (!placedIn.has(wave)) {
        placedIn.add(wave);
        if (wave > 0) notify(HOLD_NOTICE.wave, 'warning');
      }
    }
  };

  function begin(site) {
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
    room(shrineWaves(tier).reduce((n, w) => n + w.length, 0));
    setState({ shrineHold: { key: ev.key, x: ev.x, y: site.y ?? null, z: ev.z, startedAt: ev.startedAt, durationMs: ev.durationMs, outsideSince: null } });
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
    const r = stepHold(ev, { now: now(), x: p.x, z: p.z, alive: p.alive });
    if (r.outcome === 'lit') {
      const key = ev.key;
      for (const e of [...mobs()]) if (e.holdKey === key && e.health > 0) retireMob(e, wallNow());
      s.lightShrine?.(key);
      notify(HOLD_NOTICE.lit, 'success');
      end();
      return 'lit';
    }
    if (r.outcome === 'failed') {
      notify(HOLD_NOTICE[r.reason], 'warning');
      end();
      return 'failed';
    }
    if ((r.ev.outsideSince === null) !== (ev.outsideSince === null)) {
      setState({ shrineHold: { ...s.shrineHold, outsideSince: r.ev.outsideSince } });
    }
    ev = r.ev;
    for (const w of r.waves) {
      const types = shrineWaves(ev.tier)[w];
      waveSpawnPoints(ev.key, w, types.length, ev.x, ev.z).forEach((pt, i) => queue.push({ ...pt, type: types[i], wave: w }));
    }
    place();
    return null;
  }

  return {
    begin,
    tick,
    /** @internal the members waiting for the door, for tests. */
    get waiting() { return queue.length; },
  };
}

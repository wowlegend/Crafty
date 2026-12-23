import { describe, it, expect } from 'vitest';
import { createSiegeDirector, PLACE_PER_TICK, RING_M } from './siegeRun.js';
import { WAVE_UNITS, CAPTAIN_SCALE, ROUT, waveSizes, memberGapUnits } from './siegeDirector.js';
import { siegeParams, HALF_CYCLE_UNITS } from '../game/dayNight.js';
import { EVENTS } from '../game/eventBus.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { recordPlaced } from '../world/blockRecord.js';

// THE SIEGE, RUN (W3-A task script, unit N5): the director over a fake world. Each case drives nightfall and the 1 Hz
// tick as the game does, and reads what the world and the store hold, never the director's insides.
const deg = (rad) => (rad * 180) / Math.PI;
const wrap = (d) => ((d + 540) % 360) - 180;
// The Hearth's pad is about the origin; the brazier stands on it, a little off centre.
const bearingOf = (e) => deg(Math.atan2(e.position.x, -e.position.z));
const fromHearth = (e) => Math.hypot(e.position.x, e.position.z);

function world({ night = 1, refuse = () => false, landScore = () => 3, day = [], player = { x: 0, z: 0 }, worldBlocks = new Map(), flameDrain } = {}) {
  let seed = 7;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const state = { nightCount: night, isDay: false, gameTime: HALF_CYCLE_UNITS, worldSeed: 42, siege: null, hearthLit: true, hearthFlame: 1, lanterns: [], worldBlocks,
    notes: [], addNotification: (m) => state.notes.push(m) };
  const flames = [];
  const mobs = [...day];
  const sent = [];
  const lends = [];
  let nextId = 1000;
  let t = 0;
  const director = createSiegeDirector({
    getState: () => state,
    setState: (patch) => { if ('hearthFlame' in patch) flames.push(patch.hearthFlame); Object.assign(state, patch); },
    mobs: () => mobs,
    flameDrain,
    spawn: (x, z, type, tag) => {
      if (refuse(x, z)) return null;
      const e = { id: nextId++, type, position: { x, y: 50, z }, health: 20, maxHealth: 20, ...tag };
      mobs.push(e);
      return e;
    },
    player: () => player,
    now: () => t,
    rng,
    landScore,
    emit: (name, ...args) => sent.push([name, ...args]),
    lend: (n) => lends.push([n, sent.filter(([name]) => name === EVENTS.siegeWave).map(([, , wave]) => wave)]),
  });
  /** `units` into night `n`, on a world clock that only runs forward. */
  const at = (units, n = 1) => {
    state.gameTime = (2 * n - 1) * HALF_CYCLE_UNITS + units;
    t = ((n - 1) * 2 * HALF_CYCLE_UNITS + units) * 400;
    director.tick();
  };
  return { director, state, mobs, sent, lends, at, night, flames };
}
const siegeMobs = (w) => w.mobs.filter((e) => e.siegeRole);
/** The unit the last member of the plan's wave `index` arrives on (siegeDirector's memberGapUnits). */
const lastDue = (w, index) => {
  const wave = w.director.plan.waves[index];
  return wave.atUnit + Math.max(...wave.members.map((m) => m.delayUnits));
};

describe('the siege at nightfall and its first wave', () => {
  it('nightfall writes the siege with its bearings, and wave 1 is placed in its sectors on the ring, tagged, a pair at a time', () => {
    const w = world();
    w.director.nightfall(1);
    expect(w.state.siege).toMatchObject({ night: 1, wave: 0, placing: true, members: [] });
    expect(w.state.siege.bearings).toHaveLength(2);
    w.at(0);
    const pair = siegeMobs(w);
    expect(pair, 'the first tick places the first pair, no more').toHaveLength(2);
    w.at(memberGapUnits(1) - 1);
    expect(siegeMobs(w), 'the third member came before its gap').toHaveLength(2);
    w.at(memberGapUnits(1));
    const placed = siegeMobs(w);
    expect(placed).toHaveLength(waveSizes(1)[0]);
    const bs = w.state.siege.bearings.map(deg);
    const sideOf = (e) => bs.findIndex((b) => Math.abs(wrap(bearingOf(e) - b)) <= 30 + 1e-6);
    // Wave 1 is split: alternate members from the first bearing and the second (siegeDirector's flank).
    expect(placed.map(sideOf), 'not split across the two land sectors, 30 degrees each').toEqual([0, 1, 0, 1]);
    for (const e of placed) {
      expect(fromHearth(e)).toBeGreaterThanOrEqual(RING_M.near - 1e-6);
      expect(fromHearth(e)).toBeLessThanOrEqual(RING_M.far + 1e-6);
      expect(e).toMatchObject({ siegeRole: 'wave', siegeWave: 0, elite: null });
    }
    expect(w.state.siege.members.map((m) => m.id)).toEqual(placed.map((e) => e.id));
    // Each member's placement is kept (a marcher is off its ring in seconds), and the plan's half-angle beside its bearing.
    expect(w.state.siege.members.map((m) => [m.x, m.z])).toEqual(placed.map((e) => [e.position.x, e.position.z]));
    expect(w.state.siege.halfAngles).toEqual([Math.PI / 6, Math.PI / 6]);
    expect(w.state.siege.wave).toBe(1);
    expect(w.sent).toEqual([[EVENTS.siegeWave, 1, 1, pair.map((e) => e.id)], [EVENTS.siegeWave, 1, 1, placed.slice(2).map((e) => e.id)]]);
  });

  it('places at most three a second, and the rest of a wave on the ticks after', () => {
    const w = world({ night: 9 });
    w.director.nightfall(9);
    const size = waveSizes(9)[0];
    expect(size).toBeGreaterThan(PLACE_PER_TICK);
    // A clock that jumps past every member's arrival (a load, a held tick) finds the whole wave due at once.
    const due = lastDue(w, 0);
    expect(due, 'SETUP: wave 1 is not all due before wave 2').toBeLessThan(WAVE_UNITS[1]);
    w.at(due);
    expect(siegeMobs(w)).toHaveLength(PLACE_PER_TICK);
    w.at(due + 1);
    expect(siegeMobs(w)).toHaveLength(Math.min(size, 2 * PLACE_PER_TICK));
  });

  it('never stands the world past the night\'s cap: the horn retires the day\'s far, idle mobs through the dissolve', () => {
    const cap = siegeParams(1, 0).maxMobs;
    const day = Array.from({ length: cap }, (_, k) => ({ id: k, type: 'cow', position: { x: 60 + k, y: 50, z: 0 }, health: 10, maxHealth: 10 }));
    day[0].isAggro = true;
    day[1].position.x = 5; // too near the player to retire
    const w = world({ day });
    w.director.nightfall(1);
    w.at(0);
    const alive = w.mobs.filter((e) => e.health > 0).length;
    expect(alive).toBeLessThanOrEqual(cap);
    expect(siegeMobs(w), 'the first pair').toHaveLength(2);
    const retired = w.mobs.filter((e) => e.health === 0);
    expect(retired.every((e) => e.dyingUntil > 0), 'retired through the death dissolve').toBe(true);
    expect(retired.some((e) => e.id === 0 || e.id === 1), 'never the aggro mob or the one beside the player').toBe(false);
  });
});

describe('a pair arrives together', () => {
  it('a pair\'s two members stand as far from the Hearth as each other, on their two flanks, each pair on its own radius', () => {
    const w = world();
    w.director.nightfall(1);
    w.at(0);
    w.at(memberGapUnits(1));
    const [a, b, c, d] = siegeMobs(w);
    expect(d, 'SETUP: wave 1 must place both its pairs').toBeDefined();
    expect(Math.abs(fromHearth(a) - fromHearth(b)), 'the first pair stood at different distances').toBeLessThan(1e-9);
    expect(Math.abs(fromHearth(c) - fromHearth(d)), 'the second pair stood at different distances').toBeLessThan(1e-9);
    expect(Math.abs(fromHearth(a) - fromHearth(c)), 'SETUP: the two pairs must draw their own radii').toBeGreaterThan(0.01);
    expect(Math.abs(wrap(bearingOf(a) - bearingOf(b))), 'a pair comes from both flanks').toBeGreaterThan(60);
  });

  it('a partner the pair\'s ring refuses is still placed, elsewhere on the band', () => {
    let first = null;
    const w = world({ refuse: (x, z) => {
      const r = Math.hypot(x, z);
      if (first === null) { first = r; return false; }
      return Math.abs(r - first) < 1e-9;
    } });
    w.director.nightfall(1);
    w.at(0);
    const pair = siegeMobs(w);
    expect(pair, 'the partner was not placed when its ring refused it').toHaveLength(2);
    for (const e of pair) expect(fromHearth(e)).toBeGreaterThanOrEqual(RING_M.near - 1e-6);
  });
});

describe('the horn sends the day\'s prowlers off', () => {
  it('retires every natural hostile far off and idle at nightfall, though the night has room, and keeps the rest', () => {
    const day = [
      { id: 1, type: 'zombie', position: { x: 45, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true },
      { id: 2, type: 'skeleton', position: { x: 0, y: 50, z: -70 }, health: 20, maxHealth: 20, natural: true },
      { id: 3, type: 'zombie', position: { x: 50, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true, isAggro: true },
      { id: 4, type: 'cow', position: { x: 60, y: 50, z: 0 }, health: 10, maxHealth: 10, natural: true, passive: true },
      { id: 5, type: 'zombie', position: { x: 12, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true },
    ];
    const w = world({ day });
    w.director.nightfall(1);
    const gone = w.mobs.filter((e) => e.health === 0).map((e) => e.id);
    expect(gone, 'the cap had room for the whole night: only the sweep retires').toEqual([1, 2]);
    expect(w.mobs.filter((e) => gone.includes(e.id)).every((e) => e.dyingUntil > 0), 'through the death dissolve').toBe(true);
  });
});

describe('the cap when the horn can free nothing', () => {
  it('a full world near the player holds the wave back rather than stand past the cap, and places it when room comes', () => {
    const cap = siegeParams(1, 0).maxMobs;
    const day = Array.from({ length: cap }, (_, k) => ({ id: k, type: 'cow', position: { x: 4 + (k % 5), y: 50, z: k }, health: 10, maxHealth: 10 }));
    const w = world({ day });
    w.director.nightfall(1);
    w.at(0);
    expect(siegeMobs(w), 'every day mob is within 30 m of the player: none may be retired').toHaveLength(0);
    expect(w.mobs.filter((e) => e.health > 0).length).toBe(cap);
    expect(w.state.siege.placing).toBe(true);
    day[0].health = 0;
    day[1].health = 0;
    w.at(1);
    expect(siegeMobs(w)).toHaveLength(2);
  });
});

describe('a night away from home', () => {
  const day = () => [60, 90, 170, 200].map((x, id) => ({ id, type: 'zombie', position: { x, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true }));
  const living = (w) => w.mobs.filter((e) => e.health > 0);

  it('leaves the night to the monsters round the player: none is sent off, and the refill is not held', () => {
    const w = world({ player: { x: 150, z: 0 }, day: day(), refuse: () => true });
    w.director.nightfall(1);
    expect(w.state.siege.placing, 'the refill was held at the horn').toBe(false);
    for (let u = 0; u < HALF_CYCLE_UNITS; u += 5) {
      w.at(u);
      expect(w.state.siege.placing, `held at unit ${u}`).toBe(false);
    }
    expect(living(w)).toHaveLength(4);
  });

  it('a player who comes home late meets what is left of the night, not all of it at once', () => {
    const player = { x: 150, z: 0 };
    const w = world({ player });
    w.director.nightfall(1);
    for (let u = 0; u <= WAVE_UNITS[2]; u++) w.at(u);
    player.x = 0;
    for (let u = WAVE_UNITS[2] + 1; u <= lastDue(w, 2) + 5; u++) w.at(u);
    const met = siegeMobs(w);
    expect(met.map((e) => e.siegeWave).every((i) => i === 2)).toBe(true);
    expect(met.length).toBeGreaterThan(0);
    expect(met.length, 'the pair due while they were away stood too').toBeLessThan(waveSizes(1)[2]);
    expect(w.state.siege.placing).toBe(false);
  });

  it('a side of home whose ground never loads sends its marchers round another, and holds the night no longer', () => {
    const w = world({ player: { x: 45, z: 0 }, refuse: (x) => x < 0 });
    w.director.nightfall(1);
    for (let u = 0; u <= lastDue(w, 2) + memberGapUnits(1) + 5; u++) w.at(u);
    const all = waveSizes(1).reduce((a, b) => a + b, 0);
    expect(siegeMobs(w), 'SETUP: no sector had ground').not.toHaveLength(0);
    expect(siegeMobs(w)).toHaveLength(all);
    expect(w.state.siege).toMatchObject({ placing: false, captainId: expect.any(Number) });
  });

  it('with nowhere at all to stand, the night still ends its hold', () => {
    const w = world({ refuse: () => true });
    w.director.nightfall(1);
    for (let u = 0; u <= lastDue(w, 2) + memberGapUnits(1) + 5; u++) w.at(u);
    expect(w.state.siege.placing).toBe(false);
  });

  it('a siege at home sends off nothing that stands round a friend elsewhere, nor counts it against the cap', () => {
    const cap = siegeParams(1, 0).maxMobs;
    const theirs = Array.from({ length: cap }, (_, id) => ({ id, type: 'zombie', position: { x: 290 + id, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true }));
    const w = world({ day: theirs });
    w.director.nightfall(1);
    w.at(0);
    expect(siegeMobs(w), 'the first pair').toHaveLength(2);
    expect(living(w)).toHaveLength(cap + 2);
  });
});

describe('the waves on the night\'s clock, and the captain', () => {
  it('launches each wave once at its unit, the captain first in wave 3 with its health scaled, and then stops placing', () => {
    const w = world();
    w.director.nightfall(1);
    // The captain is first in wave 3's list and due last: placed on its own arrival, not on the wave's.
    for (let u = 0; u < lastDue(w, 2); u += 10) w.at(u);
    expect(w.state.siege.captainId, 'the captain came before the rest of its wave').toBe(null);
    for (let u = lastDue(w, 2); u <= lastDue(w, 2) + 10; u += 10) w.at(u);
    const placed = siegeMobs(w);
    expect(placed).toHaveLength(waveSizes(1).reduce((a, b) => a + b, 0));
    const captain = placed.find((e) => e.siegeRole === 'captain');
    expect(captain).toMatchObject({ siegeWave: 2, elite: 'captain', maxHealth: Math.round(20 * CAPTAIN_SCALE.firstNight) });
    expect(captain.health).toBe(captain.maxHealth);
    expect(w.state.siege.captainId).toBe(captain.id);
    expect(w.state.siege).toMatchObject({ wave: 3, placing: false });
    // A wave larger than one tick's placement is announced once per batch; listeners hear it as one wave (night/voices.js).
    const waves = w.sent.filter(([n]) => n === EVENTS.siegeWave).map(([, , wave]) => wave);
    expect([...new Set(waves)]).toEqual([1, 2, 3]);
    expect(waves).toEqual([...waves].sort((a, b) => a - b));
    const announced = w.sent.filter(([n]) => n === EVENTS.siegeWave).flatMap(([, , , ids]) => ids);
    expect(announced.sort((a, b) => a - b), 'every marcher is announced exactly once').toEqual(placed.map((e) => e.id).sort((a, b) => a - b));
  });

  it('a held clock launches nothing more', () => {
    const w = world();
    w.director.nightfall(1);
    w.at(0);
    const n = siegeMobs(w).length;
    w.at(0);
    w.at(0);
    expect(siegeMobs(w)).toHaveLength(n);
  });
});

describe('the march', () => {
  it('every marcher\'s anchor is the lit Hearth, with the player out of reach of it', () => {
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    for (const e of siegeMobs(w)) expect([e.marchX, e.marchZ]).toEqual([HEARTH_BRAZIER.x, HEARTH_BRAZIER.z]);
  });

  it('a rise at a light routs the marchers within its ward for 8 s, away from it, and then they march again (W3-A N8)', () => {
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    const [near, far] = siegeMobs(w);
    const light = { x: 40, z: 0 };
    near.position = { x: light.x + 6, y: 50, z: 0 };
    far.position = { x: light.x + ROUT.radiusM + 1, y: 50, z: 0 };
    expect(w.director.rout(light.x, light.z), 'routed other than the one marcher inside the ward').toBe(1);
    const away = [light.x + ROUT.runM, 0];
    expect([near.marchX, near.marchZ], 'the routed marcher does not run straight away from the light').toEqual(away);
    expect(near.routed).toBe(true);
    expect(far.routed, 'a marcher outside the ward was routed').toBeUndefined();
    expect([far.marchX, far.marchZ]).toEqual([HEARTH_BRAZIER.x, HEARTH_BRAZIER.z]);
    // 400 ms a unit: unit 19 is 7.6 s into the rout, unit 20 its end.
    w.at(19);
    expect([near.marchX, near.marchZ], 'the rout ended before its 8 s').toEqual(away);
    w.at(20);
    expect(near.routed, 'the rout outlived its 8 s').toBeUndefined();
    expect([near.marchX, near.marchZ], 'the marcher did not march on the Hearth again').toEqual([HEARTH_BRAZIER.x, HEARTH_BRAZIER.z]);
  });

  it('a rise with no siege routs nothing, and a broken siege still ends a rout', () => {
    const quiet = world();
    expect(quiet.director.rout(0, 0)).toBe(0);
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    const [m] = siegeMobs(w);
    m.position = { x: 2, y: 50, z: 0 };
    expect(w.director.rout(0, 0)).toBe(1);
    w.state.siege = { ...w.state.siege, broken: true };
    w.at(20);
    expect(m.routed, 'a broken siege left a marcher routed until dawn').toBeUndefined();
  });

  it('a build of six blocks near the player draws the march off the Hearth, read again at each wave launch', () => {
    const player = { x: 30, z: 0 };
    const w = world({ player });
    w.director.nightfall(1);
    w.at(0);
    for (const e of siegeMobs(w)) expect([e.marchX, e.marchZ], 'no build yet').toEqual([HEARTH_BRAZIER.x, HEARTH_BRAZIER.z]);
    // Six blocks in a row at x 30..35, z 4: read at the next wave's launch, not before it.
    w.state.worldBlocks = recordPlaced(w.state.worldBlocks, Array.from({ length: 6 }, (_, i) => `${30 + i}_10_4`), 3);
    w.at(1);
    for (const e of siegeMobs(w)) expect(e.marchX, 'the build was read between launches').toBe(HEARTH_BRAZIER.x);
    // The next wave's members are new marchers, so their first step is straight at the objective the launch read.
    w.at(WAVE_UNITS[1]);
    const second = siegeMobs(w).filter((e) => e.siegeWave === 1);
    expect(second.length, 'SETUP: wave 2 placed no one').toBeGreaterThan(0);
    for (const e of second) expect([e.marchX, e.marchZ]).toEqual([33, 4.5]);
  });

  it('dawn releases the marchers and ends the siege; a load that nulls the siege ends it on the next tick', () => {
    const w = world();
    w.director.nightfall(1);
    w.at(0);
    const marchers = siegeMobs(w);
    expect(marchers.length, 'SETUP: wave 1 placed no one').toBeGreaterThan(0);
    w.director.dawn();
    expect(w.state.siege).toBe(null);
    for (const e of marchers) {
      expect({ marchX: e.marchX, siegeRole: e.siegeRole, siegeWave: e.siegeWave, natural: e.natural }, 'a marcher was not released to the day')
        .toEqual({ marchX: undefined, siegeRole: undefined, siegeWave: undefined, natural: true });
    }

    const l = world();
    l.director.nightfall(1);
    l.at(0);
    const loaded = siegeMobs(l);
    const before = l.mobs.length;
    expect(loaded.length, 'SETUP: wave 1 placed no one').toBeGreaterThan(0);
    l.state.siege = null;
    l.at(10);
    for (const e of loaded) expect({ marchX: e.marchX, siegeRole: e.siegeRole }).toEqual({ marchX: undefined, siegeRole: undefined });
    l.at(WAVE_UNITS[1] + 1);
    expect(l.mobs, 'a member placed after the load nulled the siege').toHaveLength(before);
  });

  it('night 2 places every member with all of night 1 still alive, the survivors gone off by day', () => {
    const w = world();
    w.director.nightfall(1);
    for (let u = 0; u <= lastDue(w, 2) + 2; u++) w.at(u);
    const first = siegeMobs(w);
    expect(first.length, 'SETUP: night 1 did not place all its waves').toBe(w.director.plan.total);
    w.director.dawn();
    // By day the survivors wander off past the horn's reach: 40 m out, around the Hearth.
    first.forEach((e, i) => { e.position.x = 40 * Math.cos(i); e.position.z = 40 * Math.sin(i); });
    w.state.nightCount = 2;
    w.director.nightfall(2);
    for (let u = 0; u <= lastDue(w, 2) + 2; u++) w.at(u, 2);
    const live = w.mobs.filter((e) => e.health > 0).length;
    expect(live, 'SETUP: the night went past its cap').toBeLessThanOrEqual(siegeParams(2, 0).maxMobs);
    expect(siegeMobs(w).length, `night 2 placed short of its ${w.director.plan.total}: night 1's survivors held the cap`).toBe(w.director.plan.total);
    expect(w.state.siege.captainId, 'night 2 has no captain').not.toBe(null);
  });
});

describe('the lone-land rule', () => {
  it('a widened sea sector that finds no ground sends its flank from the land sector, logged as a fallback', () => {
    // Land under 180 degrees only; every other probe and every placement off that side is refused.
    const land = (b) => (Math.abs(wrap(deg(b) - 180)) < 1 ? 3 : 0);
    const refuse = (x, z) => Math.abs(wrap(deg(Math.atan2(x, -z)) - 180)) > 31;
    const w = world({ night: 3, landScore: land, refuse });
    w.director.nightfall(3);
    const sea = w.director.plan.sectors.findIndex((s) => s.fallback);
    expect(sea, 'night 3 has two bearings, one of them sea').toBeGreaterThanOrEqual(0);
    for (let u = 0; u <= lastDue(w, 1) + 10; u += 10) w.at(u);
    const plan = w.director.plan;
    for (const wave of [0, 1]) {
      const placed = w.state.siege.members.filter((m) => m.wave === wave);
      expect(placed.length, `wave ${wave + 1} is placed, not stranded until dawn`).toBe(waveSizes(3)[wave]);
      // The sea flank's members are the fallbacks, in plan order; the land flank's are not.
      expect(placed.map((m) => m.fallback), `wave ${wave + 1}: the fallback flags`)
        .toEqual(plan.waves[wave].members.map((m) => m.bearingIndex === sea));
      expect(placed.every((m) => Math.abs(wrap(deg(Math.atan2(m.x, -m.z)) - 180)) <= 31), 'a member was placed off the land').toBe(true);
    }
  });
});

describe('the captain\'s kill breaks the siege (W3-A N6a)', () => {
  const toCaptain = () => {
    const w = world();
    let rushes = 0;
    w.state.startDawnRush = () => { rushes += 1; w.state.dawnRush = { night: 1, startedAt: w.state.gameTime }; };
    w.director.nightfall(1);
    const due = lastDue(w, 2);
    for (let u = 0; u <= due + 2; u += 1) w.at(u);
    const captain = w.mobs.find((e) => e.id === w.state.siege.captainId);
    return { w, captain, due, rushes: () => rushes };
  };

  it('breaks at once on the kill, with no tick between (a kill lands in a hitstop, which holds the timer)', () => {
    const { w, captain, rushes } = toCaptain();
    expect(captain, 'SETUP: wave 3 placed no captain').toBeTruthy();
    const marchers = siegeMobs(w).filter((e) => e.health > 0 && e.id !== captain.id);
    expect(marchers.some((e) => Number.isFinite(e.marchX)), 'SETUP: no marcher held an anchor').toBe(true);
    w.sent.length = 0;
    captain.health = 0;
    w.director.kill(captain);
    expect(rushes(), 'the dawn rush did not start').toBe(1);
    expect(w.sent).toEqual([[EVENTS.siegeBroken, 1, captain.id]]);
    expect(w.state.siege).toMatchObject({ broken: true, placing: false });
    expect(marchers.every((e) => e.marchX === undefined && e.marchZ === undefined), 'the broken siege still marches').toBe(true);
  });

  it('a broken siege places and marches no more, and a second kill of the captain changes nothing', () => {
    const { w, captain, due, rushes } = toCaptain();
    captain.health = 0;
    w.director.kill(captain);
    const count = w.mobs.length;
    w.sent.length = 0;
    w.at(due + 3);
    w.director.kill(captain);
    expect(w.mobs.length).toBe(count);
    expect(siegeMobs(w).some((e) => Number.isFinite(e.marchX))).toBe(false);
    expect(w.sent).toEqual([]);
    expect(rushes()).toBe(1);
  });

  it('any other kill, and a kill with no siege, leave the night as it is', () => {
    const { w, captain, rushes } = toCaptain();
    const other = siegeMobs(w).find((e) => e.id !== captain.id);
    other.health = 0;
    w.director.kill(other);
    w.director.kill(null);
    w.director.kill({ id: 99999 });
    expect(rushes()).toBe(0);
    expect(w.state.siege.broken).toBeFalsy();
    w.director.dawn();
    w.director.kill(captain);
    expect(rushes()).toBe(0);
  });
});

describe('the Hearth\'s lend is asked once a night, on wave 3\'s first placement (W3-A R1)', () => {
  it('asks once, as wave 3 is first placed, though the wave takes several ticks to place', () => {
    const w = world({ night: 9 });
    w.director.nightfall(9);
    expect(waveSizes(9)[2]).toBeGreaterThan(PLACE_PER_TICK);
    for (let u = 0; u < WAVE_UNITS[2]; u += 10) w.at(u);
    expect(w.lends, 'nothing before wave 3').toEqual([]);
    for (let u = WAVE_UNITS[2]; u <= WAVE_UNITS[2] + 20; u += 1) w.at(u);
    expect(w.lends).toHaveLength(1);
    // Asked on the tick that placed wave 3's first members, with that placement already announced.
    expect(w.lends[0][0]).toBe(9);
    expect(w.lends[0][1].at(-1)).toBe(3);
    expect(w.lends[0][1].filter((wave) => wave === 3)).toHaveLength(1);
  });

  it('a new night asks again, and a broken siege before wave 3 asks nothing', () => {
    const w = world();
    w.director.nightfall(1);
    for (let u = 0; u <= WAVE_UNITS[2] + 10; u += 10) w.at(u);
    w.director.dawn();
    w.director.nightfall(2);
    for (let u = 0; u <= WAVE_UNITS[2] + 10; u += 10) w.at(u);
    expect(w.lends.map(([n]) => n)).toEqual([1, 2]);
    const v = world();
    v.director.nightfall(1);
    v.at(0);
    v.state.siege = { ...v.state.siege, broken: true };
    for (let u = 10; u <= WAVE_UNITS[2] + 10; u += 10) v.at(u);
    expect(v.lends).toEqual([]);
  });
});

describe('the Hearth\'s flame (H1)', () => {
  const onBrazier = (w, n) => {
    for (const e of siegeMobs(w).slice(0, n)) { e.position.x = HEARTH_BRAZIER.x + 1; e.position.z = HEARTH_BRAZIER.z; }
  };
  // A tick every unit of game time is 0.4 s of world time here, so 56.25 units are the 22.5 s two marchers take.
  const run = (w, from, to) => { for (let u = from; u <= to; u++) w.at(u); };

  it('two marchers left on the brazier douse it in 18 s, written to the store in quarters and once at 0, with a line', () => {
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    onBrazier(w, 2);
    run(w, 1, 44);
    expect(w.state.hearthFlame, 'out before 18 s').toBeGreaterThan(0);
    run(w, 45, 46);
    expect(w.flames).toEqual([0.75, 0.5, 0.25, 0]);
    expect(w.state.notes).toEqual(['notice.hearthDoused']);
    // Doused, the Hearth leaves the lit lights: the siege no longer marches on it.
    w.at(WAVE_UNITS[1]);
    const second = siegeMobs(w).filter((e) => e.siegeWave === 1);
    expect(second.length, 'SETUP: wave 2 placed no one').toBeGreaterThan(0);
    for (const e of second) expect([e.marchX, e.marchZ]).toEqual([45, 0]);
  });

  it('marchers off the brazier, a dead one, or the bet switched off drain nothing', () => {
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    run(w, 1, 120);
    expect(w.flames, 'marchers on their ring drained it').toEqual([]);
    onBrazier(w, 2);
    for (const e of siegeMobs(w).slice(0, 2)) e.health = 0;
    run(w, 121, 240);
    expect(w.flames, 'dead marchers drained it').toEqual([]);
    const off = world({ player: { x: 45, z: 0 }, flameDrain: 0 });
    off.director.nightfall(1);
    off.at(0);
    onBrazier(off, 2);
    run(off, 1, 120);
    expect(off.flames).toEqual([]);
  });

  it('a relight from elsewhere is the flame from then on', () => {
    const w = world({ player: { x: 45, z: 0 } });
    w.director.nightfall(1);
    w.at(0);
    onBrazier(w, 2);
    run(w, 1, 32);
    expect(w.state.hearthFlame).toBe(0.5);
    w.state.hearthFlame = 1;
    run(w, 33, 42);
    expect(w.state.hearthFlame, 'the director wrote over the relight').toBe(1);
    run(w, 43, 50);
    expect(w.state.hearthFlame).toBe(0.75);
  });
});

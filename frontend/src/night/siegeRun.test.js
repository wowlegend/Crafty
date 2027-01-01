import { afterEach, describe, it, expect, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.jsx';
import { createSiegeDirector, startSiegeDirector, PLACE_PER_TICK, CLEAR_OF_PLAYER_M, LURED_MS } from './siegeRun.js';
import { asByDay } from './encounters.ts';
import { NIGHTS, FIRST_WAVE_S, PRESS, ROUT, fierceness, nextPress, planNight, thinned, toughness, standOff, STAND_DEPTH_M } from './siegeDirector.js';
import { FIRE_LOST, homeNight } from './might.ts';
import { LEND_NOTICE, LEND_WAVE } from './hearthLend.js';
import { EMBER_MAX } from '../game/ember.ts';
import { net, setNetRole } from '../net/role.ts';
import { MOB_TYPES } from '../game/mobTypes.js';
import { ELITE_RANKS } from '../game/eliteRank.js';
import { siegeParams, HALF_CYCLE_UNITS } from '../game/dayNight.js';
import { EVENTS, emit } from '../game/eventBus.js';
import { keptSiege, liveSiege } from '../game/cutSiege.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { HEROES } from '../game/heroes.ts';
import { wayToFire } from '../world/villageWays.js';
import { setActive } from '../input/inputState.ts';

/** A marcher on its way to the Hearth heads for the next turn of the way between the houses, or the fire in sight. */
const onItsWay = (e) => { const w = wayToFire(e.position.x, e.position.z); return [w.x, w.z]; };
import { recordPlaced } from '../world/blockRecord.js';

// THE NIGHT, RUN: the director over a fake world. Each case drives nightfall and the one-second tick as the game does and
// reads what the world and the store hold, never the director's insides.
const deg = (rad) => (rad * 180) / Math.PI;
const wrap = (d) => ((d + 540) % 360) - 180;
const bearingFrom = (c, p) => deg(Math.atan2(p.x - c.x, -(p.z - c.z)));
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const HOME = { x: 0, z: 0 };

function world({ night = 1, away, refuse = () => false, landScore = () => 3, day = [], players = [{ x: 0, z: 0 }], worldBlocks = new Map(), flameDrain, seed = 42, health = null, lord, lightNear, step = 0 } = {}) {
  let roll = 7;
  const state = { nightCount: night, isDay: false, gameTime: HALF_CYCLE_UNITS, worldSeed: seed, siege: null, hearthLit: true, hearthFlame: 1, lanterns: [],
    worldBlocks, notes: [], addNotification: (m) => state.notes.push(m), rushes: 0, startDawnRush: () => { state.rushes += 1; } };
  const mobs = [...day];
  const sent = [];
  const lends = [];
  const flames = [];
  let nextId = 1000;
  let t = 0;
  const director = createSiegeDirector({
    getState: () => state,
    setState: (patch) => { if ('hearthFlame' in patch) flames.push(patch.hearthFlame); Object.assign(state, patch); },
    mobs: () => mobs,
    flameDrain,
    spawn: (x, z, type, tag) => {
      if (refuse(x, z)) return null;
      const e = { id: nextId++, type, position: { x, y: 50, z }, health: 1, maxHealth: 1, damage: 1, ...tag };
      mobs.push(e);
      return e;
    },
    players: () => players,
    away,
    worst: () => health?.now ?? 1,
    now: () => t,
    rng: () => (roll = (roll * 48271) % 2147483647) / 2147483647,
    landScore,
    emit: (name, ...args) => sent.push([name, ...args]),
    lend: (n) => lends.push([n, state.siege.wave]),
    lord, lightNear, step: () => w.step,
  });
  const w = {
    director, state, mobs, sent, lends, flames, players, step,
    foes: () => mobs.filter((e) => e.siegeRole),
    standing: () => mobs.filter((e) => e.siegeRole && e.health > 0),
    captain: () => mobs.find((e) => e.id === state.siege?.captainId),
    /** `seconds` of the world, a tick each; `each(second)` first. */
    run(seconds, each) { for (let i = 0; i < seconds; i++) { t += 1000; each?.(i); director.tick(); } return w; },
    kill(e) { e.health = 0; director.kill(e); },
    /** A player who cuts down one marcher a second, never the captain, for `seconds` or until `until`. */
    fight(seconds, until = () => false) {
      for (let i = 0; i < seconds && !until(); i++) {
        w.run(1);
        const foe = w.standing().find((e) => e.siegeRole !== 'captain');
        if (foe) w.kill(foe);
      }
      return w;
    },
  };
  director.nightfall(night);
  return w;
}

describe('the horn and the first wave', () => {
  it('writes the night down for whoever shows it, and brings the first wave two seconds later from its two sides', () => {
    const w = world();
    expect(w.state.siege).toMatchObject({ night: 1, theme: 'husks', blood: false, wave: 0, waves: 4, alive: 0, members: [], captainId: null, placing: true });
    expect(w.state.siege.bearings).toHaveLength(2);
    w.run(FIRST_WAVE_S - 1);
    expect(w.foes()).toEqual([]);
    w.run(1);
    const foes = w.foes();
    expect(foes).toHaveLength(NIGHTS.husks.waves[0].flat().filter(Number.isFinite).reduce((a, b) => a + b, 0));
    expect(w.state.siege).toMatchObject({ wave: 1, alive: foes.length });
    const sides = foes.map((e) => w.state.siege.bearings.findIndex((b) => Math.abs(wrap(bearingFrom(HOME, e.position) - deg(b))) <= 30 + 10));
    expect(new Set(sides)).toEqual(new Set([0, 1]));
    for (const e of foes) {
      expect(apart(HOME, e.position)).toBeGreaterThanOrEqual(standOff(e.type) - 1e-6);
      expect(apart(HOME, e.position)).toBeLessThanOrEqual(standOff(e.type) + STAND_DEPTH_M + 1e-6);
      expect(e).toMatchObject({ siegeRole: 'wave', siegeWave: 0, elite: null });
    }
    expect(w.state.siege.members).toEqual(foes.map((e) => ({ id: e.id, wave: 0, role: 'wave', hunts: !!e.hunts, x: e.position.x, z: e.position.z })));
    expect(w.sent).toEqual([[EVENTS.siegeWave, 1, 1, foes.map((e) => e.id)]]);
  });

  it('never places more than four a second, and stands a group together', () => {
    let pairs = 0;
    for (const night of [2, 3, 5, 6, 7, 8]) {
      const w = world({ night });
      let before = 0;
      w.fight(120, () => {
        const placed = w.state.siege.members.length;
        expect(placed - before).toBeLessThanOrEqual(PLACE_PER_TICK);
        before = placed;
        return !!w.state.siege.captainId;
      });
      for (const { index, members } of w.director.plan.waves) {
        for (const type of new Set(members.map((m) => m.type))) {
          const same = members.filter((m) => m.type === type);
          if (new Set(same.map((m) => m.group)).size !== 1) continue; // two groups of one kind: which is which is not told
          const at = w.state.siege.members.filter((m) => m.wave === index && w.mobs.find((e) => e.id === m.id).type === type);
          for (let i = 1; i < at.length; i++, pairs++) expect(apart(at[0], at[i]), `night ${night} wave ${index + 1}'s ${type}s`).toBeLessThan(9);
        }
      }
    }
    expect(pairs).toBeGreaterThan(30);
  });

  it('sends the day\'s far prowlers off through the dissolve, and keeps the near, the hunting and the calm', () => {
    const beast = (id, x, over = {}) => ({ id, type: 'zombie', position: { x, y: 50, z: 0 }, health: 20, maxHealth: 20, natural: true, ...over });
    const w = world({ day: [beast(1, 45), beast(2, -70), beast(3, 50, { isAggro: true }), beast(4, 60, { type: 'cow', passive: true }), beast(5, 12)] });
    const gone = w.mobs.filter((e) => e.health === 0);
    expect(gone.map((e) => e.id)).toEqual([1, 2]);
    expect(gone.every((e) => e.dyingUntil > 0)).toBe(true);
  });
});

describe('the waves follow the fight', () => {
  it('a player who fights sees every wave and the captain well inside the night, whatever the clock says', () => {
    for (const night of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const w = world({ night });
      let seconds = 0;
      w.fight(200, () => { seconds += 1; return w.state.siege.captainId !== null; });
      expect(w.state.siege.wave, `night ${night}`).toBe(w.state.siege.waves);
      expect(w.state.siege.captainId, `night ${night}: no captain after ${seconds} s`).not.toBeNull();
      expect(seconds, `night ${night}`).toBeLessThan(110);
      expect(w.captain()).toMatchObject({ siegeRole: 'captain', hunts: true });
      const heard = w.sent.filter(([n]) => n === EVENTS.siegeWave);
      expect([...new Set(heard.map(([, , wave]) => wave))]).toEqual(Array.from({ length: w.state.siege.waves }, (_, i) => i + 1));
      expect(heard.flatMap(([, , , ids]) => ids), 'a marcher announced twice, or never').toEqual(w.foes().map((e) => e.id));
    }
  });

  it('a player who hides still gets them all, one longest wait after another, never past the mob cap but for the captain', () => {
    for (const night of [1, 2, 3, 4, 6, 9]) {
      const cap = siegeParams(night, 0).maxMobs;
      const hub = Array.from({ length: 4 }, (_, i) => ({ id: i, type: 'villager', isStatic: true, passive: true, position: { x: i, y: 50, z: 3 }, health: 120 }));
      const w = world({ night, day: hub });
      let most = 0;
      w.run(200, () => { most = Math.max(most, w.mobs.filter((e) => e.health > 0).length); });
      expect(w.state.siege.wave, `night ${night}`).toBe(w.state.siege.waves);
      const full = w.director.plan.total > cap - 4 ? 1 : 0;
      expect(most, `night ${night}`).toBeLessThanOrEqual(cap + full);
      expect(w.foes().length, `night ${night}`).toBe(Math.min(w.director.plan.total, cap - 4 + full));
      expect(w.state.siege.captainId, `night ${night}: the captain waits behind the crowd`).not.toBeNull();
    }
  });

  it('a held world brings nothing, and a jump of the day\'s clock changes nothing', () => {
    const w = world();
    w.run(FIRST_WAVE_S);
    const n = w.foes().length;
    for (let i = 0; i < 100; i++) w.director.tick();
    w.state.gameTime += 500;
    w.run(3);
    expect(w.foes()).toHaveLength(n);
    expect(w.state.siege.wave).toBe(1);
  });

  it('a full world near the player holds a wave back rather than pass the cap, and lets it in when room comes', () => {
    const cap = siegeParams(1, 0).maxMobs;
    const day = Array.from({ length: cap }, (_, k) => ({ id: k, type: 'cow', passive: true, position: { x: 4 + (k % 5), y: 50, z: k }, health: 10, maxHealth: 10 }));
    const w = world({ day }).run(5);
    expect(w.foes()).toEqual([]);
    day[0].health = day[1].health = 0;
    w.run(1);
    expect(w.foes()).toHaveLength(2);
  });

  it('the horn makes room from the day\'s far, idle mobs, and leaves the giant asleep in its cave', () => {
    const day = Array.from({ length: 20 }, (_, k) => ({ id: k, type: 'cow', passive: true, natural: true, position: { x: 60 + k, y: 50, z: 0 }, health: 10, maxHealth: 10 }));
    day[0].isAggro = true;
    const giant = { id: 20, type: 'oreheart', passive: true, mission: 'caves', missionSleeps: true, position: { x: 95, y: 20, z: 0 }, health: 500, maxHealth: 500 };
    day.push(giant);
    const w = world({ day }).run(FIRST_WAVE_S);
    expect(w.foes()).toHaveLength(4);
    expect(w.mobs.filter((e) => e.health > 0).length).toBeLessThanOrEqual(siegeParams(1, 0).maxMobs);
    expect(day[0].health).toBe(10);
    expect(giant.health, 'its guard would be made anew a moment later, all night long').toBe(500);
  });
});

describe('what each one is after', () => {
  it('hunters make for the nearest player, the rest for the brazier', () => {
    const w = world({ players: [{ x: 8, z: 0 }, { x: -8, z: 2 }] }).run(FIRST_WAVE_S);
    const hunters = w.foes().filter((e) => e.hunts);
    const others = w.foes().filter((e) => !e.hunts);
    expect([hunters.length, others.length]).toEqual([3, 1]);
    for (const e of hunters) {
      const near = [...w.players].sort((a, b) => apart(a, e.position) - apart(b, e.position))[0];
      expect([e.marchX, e.marchZ]).toEqual([near.x, near.z]);
    }
    for (const e of others) expect([e.marchX, e.marchZ]).toEqual(onItsWay(e));
    w.players[0].x = 20;
    w.players[1].x = 20;
    w.run(1);
    for (const e of hunters) expect(e.marchX, 'it did not follow').toBe(20);
  });

  it('nobody hunts a child: beside her they go for whoever else is there, and with her alone for the fire', () => {
    const hero = HEROES.findIndex((h) => h.child);
    const w = world({ players: [{ x: 8, z: 0, hero }, { x: -8, z: 2 }] }).run(FIRST_WAVE_S);
    const hunters = w.foes().filter((e) => e.hunts);
    expect(hunters).toHaveLength(3);
    for (const e of hunters) expect([e.marchX, e.marchZ]).toEqual([-8, 2]);
    w.players.pop();
    w.run(1);
    for (const e of hunters) expect([e.marchX, e.marchZ]).toEqual(onItsWay(e));
    for (const e of hunters) Object.assign(e.position, { x: HEARTH_BRAZIER.x + 1, z: HEARTH_BRAZIER.z });
    w.foes().filter((e) => !e.hunts).forEach((e) => w.kill(e));
    w.run(20);
    expect(w.state.hearthFlame, 'they stood about it and drank nothing').toBeLessThan(1);
  });

  it('nothing appears within 12 m of a player, and past the Hearth\'s ground they come round the player', () => {
    for (const x of [0, 10, 25, 50]) {
      const w = world({ players: [{ x, z: 0 }] }).run(FIRST_WAVE_S + 1);
      const foes = w.foes();
      expect(foes, `${x} m out`).toHaveLength(4);
      for (const e of foes) expect(apart(e.position, w.players[0]), `${x} m out`).toBeGreaterThanOrEqual(CLEAR_OF_PLAYER_M);
      const round = foes.filter((e) => apart(e.position, w.players[0]) <= standOff(e.type) + STAND_DEPTH_M + 1e-6);
      if (x > 14) expect(round.length, `${x} m out`).toBeGreaterThanOrEqual(2);
      expect(foes.every((e) => e.hunts), `${x} m out`).toBe(false);
    }
  });

  it('with nobody home the fire\'s own go for it unseen: the flame sinks, the player hears of it, and they are there when somebody comes', () => {
    const w = world({ players: [{ x: 150, z: 0 }] }).run(FIRST_WAVE_S + 1);
    expect(w.foes()).toHaveLength(3);
    expect(w.foes().every((e) => e.hunts && apart(e.position, w.players[0]) < 60)).toBe(true);
    const tell = net.tell = vi.fn();
    w.run(120);
    net.tell = null;
    expect(w.flames[0]).toBe(0.75);
    expect(w.state.notes[0]).toBe('notice.hearthFar');
    expect(tell, 'and so do their friends').toHaveBeenCalledWith('notice.hearthFarAll', 'danger');
    expect(w.state.hearthFlame, 'one raider, unopposed, puts it out in two minutes').toBeGreaterThan(0);
    const met = w.foes().length;
    w.players[0].x = 10;
    w.run(4);
    expect(w.foes().slice(met).some((e) => !e.hunts)).toBe(true);
  });

  it('with friends apart, the groups take turns between them', () => {
    const w = world({ night: 2, players: [{ x: 100, z: 0 }, { x: -100, z: 0 }] }).fight(40);
    const near = (p) => w.state.siege.members.filter((m) => apart(m, p) < 40).length;
    expect(near(w.players[0])).toBeGreaterThan(3);
    expect(near(w.players[1])).toBeGreaterThan(3);
  });

  it('one that cannot reach the fire, or finds it out, turns on the players', () => {
    const w = world({ players: [{ x: 6, z: 0 }] }).run(FIRST_WAVE_S);
    const e = w.foes().find((m) => !m.hunts);
    w.run(40); // nobody moves in this world: it is stuck where it stood
    expect(e.hunts).toBe(true);
    const out = world({ players: [{ x: 6, z: 0 }] });
    out.state.hearthFlame = 0;
    out.run(FIRST_WAVE_S);
    expect(out.foes().every((m) => m.hunts && m.marchX === 6)).toBe(true);
  });

  it('a build of six blocks near the player draws the fire\'s marchers, read again at each launch', () => {
    const w = world({ players: [{ x: 30, z: 0 }] }).run(FIRST_WAVE_S);
    w.state.worldBlocks = recordPlaced(w.state.worldBlocks, Array.from({ length: 6 }, (_, i) => `${30 + i}_10_4`), 3);
    w.run(1);
    { const e = w.foes().find((m) => !m.hunts); expect(e.marchX, 'read between launches').toBe(onItsWay(e)[0]); }
    for (const e of w.foes()) w.kill(e);
    w.run(12);
    const second = w.standing().filter((e) => e.siegeWave === 1 && !e.hunts);
    expect(second.length).toBeGreaterThan(0);
    for (const e of second) expect([e.marchX, e.marchZ]).toEqual([33, 4.5]);
  });
});

describe('a light that is not the Hearth', () => {
  it('draws the fire\'s marchers off, holds each of them for a while, and then they go on to the fire; with no fire left, after the players', () => {
    for (const hearthFlame of [1, 0]) {
      const w = world({ players: [{ x: 24, z: 0 }] });
      Object.assign(w.state, { hearthFlame, lanterns: [{ x: 23, y: 50, z: 3 }] });
      w.run(FIRST_WAVE_S);
      const e = w.foes().find((m) => !m.hunts);
      expect([e.marchX, e.marchZ], 'the lantern did not draw it').toEqual([23.5, 3.5]);
      Object.assign(e.position, { x: 24, z: 4 });
      w.run(LURED_MS / 1000 - 1);
      expect([e.marchX, e.marchZ]).toEqual([23.5, 3.5]);
      w.run(3);
      if (hearthFlame) expect([e.marchX, e.marchZ, !!e.hunts], 'one lantern kept the fire safe all night').toEqual([...onItsWay(e), false]);
      else expect(e.hunts).toBe(true);
    }
  });
});

describe('a night that can come for nobody', () => {
  it('sends nobody after whoever is out at sea or up in the Rift, goes for their fire, and meets them when they are back, a few at a time', () => {
    const at = { x: 150, z: 0 }, w = world({ players: [at], away: (p) => p.x > 100 });
    w.run(120);
    expect([w.foes(), w.state.siege.wave > 1, w.state.hearthFlame < 1], 'it came for them all the same').toEqual([[], true, true]);
    at.x = 0;
    w.run(1);
    expect(w.foes().length, 'all that had waited came at once').toBeLessThanOrEqual(PLACE_PER_TICK);
    w.run(4);
    expect(w.foes().length).toBeGreaterThan(0);
  });

  it('comes for the friends who are ashore, and for nobody\'s ship', () => {
    const sea = { x: 200, z: 0 }, shore = { x: 0, z: 0 }, w = world({ players: [sea, shore], away: (p) => p === sea }).run(40);
    expect(w.foes().length).toBeGreaterThan(5);
    for (const e of w.foes()) expect(apart(e.position, sea)).toBeGreaterThan(100);
  });
});

describe('a fire that nobody is near', () => {
  afterEach(() => { vi.useRealTimers(); useGameStore.setState(useGameStore.getInitialState(), true); });
  /** What is left of it late in the third night, with its keeper far away and so many creatures at home. */
  const left = (n) => {
    vi.useFakeTimers();
    useGameStore.setState({ ...useGameStore.getInitialState(), isDay: false, nightCount: 3, lastNightfall: { night: 3 }, worldSeed: 42, isAlive: true, hearthLit: true, playerPosition: { x: 300, y: 60, z: 0 }, home: Array.from({ length: n }, () => ({ type: 'cow' })) }, true);
    const stop = startSiegeDirector();
    vi.advanceTimersByTime(250_000);
    stop();
    return useGameStore.getState().hearthFlame;
  };
  it('is held by the creatures that live there, each against one of those who come for it', () => {
    const [none, three, nine] = [left(0), left(3), left(9)];
    expect(none).toBe(0);
    expect(three).toBeGreaterThan(0);
    expect(nine).toBeGreaterThan(three);
  });
});

describe('each wave answers what the last one cost', () => {
  const husks = (w) => w.foes().filter((e) => e.type === 'zombie' && !e.elite);
  const lastOf = (w) => husks(w).filter((e) => e.siegeWave === Math.max(...husks(w).map((q) => q.siegeWave)));

  it('one that nearly killed them is followed by gentler ones, and untouched they meet the same', () => {
    const health = { now: 1 };
    const w = world({ health }).run(FIRST_WAVE_S);
    const first = w.foes()[0];
    w.fight(20, () => { health.now = 0.2; return w.state.siege.wave > 1; }).run(3);
    const eased = lastOf(w)[0];
    expect(eased.siegeWave).toBeGreaterThan(first.siegeWave);
    expect(eased.damage).toBeLessThan(first.damage * 0.75);
    expect(eased.maxHealth).toBeLessThan(first.maxHealth);

    const whole = world().fight(60, () => false);
    expect(lastOf(whole)[0].damage, 'no night grows with whoever is too strong for it').toBe(first.damage);
  });

  it('a mend is remembered as a mend: half their health lost and drunk back is still a hard wave', () => {
    const toll = { had: 1, low: 0.4, left: 1, waves: 3, late: false };
    expect(nextPress(1, toll)).toBeLessThan(0.7);
    expect(nextPress(0.7, { ...toll, low: 0.95 }), 'and whoever is well again meets its whole weight, never more').toBeGreaterThan(0.7);
    expect(nextPress(1, { ...toll, low: 0.95 })).toBe(1);
    expect(nextPress(1, toll, 5), 'on a step of the dark that was picked it is as it says').toBe(1);
    expect(nextPress(1, { ...toll, low: 0.95, late: true })).toBeLessThan(1);
    expect(nextPress(1, { ...toll, low: 0.95 }, 9), 'deep down a wave that hardly touched them is followed by a heavier one').toBeGreaterThan(1.2);
    expect(nextPress(9, { ...toll, low: 0.95 }, 9)).toBeCloseTo(PRESS.most + 9 * PRESS.deep);
  });

  it('a night with no step after a deep one that nobody was hurt in begins as it would after any other', () => {
    const first = (step) => { const w = world({ night: 2, step }).fight(200); w.step = 0; w.state.nightCount = 3; w.director.nightfall(3); return w.run(FIRST_WAVE_S).standing()[0]; };
    expect(first(20).damage).toBe(first(0).damage);
  });

  it('stays within bounds, however long it goes one way', () => {
    let easy = 1, hard = 1;
    for (let i = 0; i < 50; i++) {
      easy = nextPress(easy, { had: 1, low: 0, left: 1, waves: 3, late: true });
      hard = nextPress(hard, { had: 1, low: 1, left: 1, waves: 3, late: false });
    }
    expect([easy, hard]).toEqual([PRESS.least, PRESS.most]);
  });
});

describe('what each one is made of', () => {
  it('an elite carries its rank\'s health and blow, and the blood moon ranks every one of them', () => {
    const w = world({ night: 4 });
    expect(w.state.siege).toMatchObject({ blood: true, theme: 'blood' });
    w.fight(110, () => w.state.siege.captainId !== null);
    const foes = w.mobs.filter((e) => e.siegeRole);
    expect(foes.filter((e) => e.elite === 'bloodlord')).toHaveLength(3);
    for (const e of foes) {
      const rank = ELITE_RANKS[e.elite];
      expect(['blood', 'bloodlord']).toContain(e.elite);
      // Nobody was hurt in this night, so all of it came with its whole weight.
      const blow = MOB_TYPES[e.type].damage * rank.damage * fierceness(4), body = MOB_TYPES[e.type].health * rank.hp * toughness(4);
      expect(e.damage, e.type).toBeGreaterThanOrEqual(Math.floor(blow) - 1);
      expect(e.damage, e.type).toBeLessThanOrEqual(blow * PRESS.most + 2);
      expect(e.maxHealth, e.type).toBeGreaterThanOrEqual(body - 3);
      expect(e.maxHealth, e.type).toBeLessThanOrEqual(body * PRESS.most + 3);
    }
    const plain = world().run(FIRST_WAVE_S).foes()[0];
    expect(plain).toMatchObject({ health: 100 * toughness(1), maxHealth: 100 * toughness(1), damage: Math.round(MOB_TYPES.zombie.damage * fierceness(1)) });
  });

  it('stands on the other side, or anywhere there is ground, when its own side has none', () => {
    const south = (x, z) => Math.abs(wrap(deg(Math.atan2(x, -z)) - 180)) <= 40;
    const w = world({ night: 3, refuse: (x, z) => !south(x, z) }).fight(60);
    expect(w.state.siege.wave).toBeGreaterThan(2);
    expect(w.state.siege.members.length).toBeGreaterThan(10);
  });
});

describe('the captain', () => {
  const toCaptain = (night = 1) => { const w = world({ night }); w.fight(150, () => w.state.siege.captainId !== null); return w; };

  it('breaks the siege on the blow, with no tick between, and lets the rest go', () => {
    const w = toCaptain();
    w.run(1);
    const captain = w.captain();
    const rest = w.standing().filter((e) => e !== captain);
    w.sent.length = 0;
    w.kill(captain);
    expect(w.state.rushes).toBe(1);
    expect(w.sent).toEqual([[EVENTS.siegeBroken, 1, captain.id]]);
    expect(w.state.siege).toMatchObject({ broken: true });
    for (const e of rest) for (const k of ['marchX', 'siegeRole', 'siegeWave', 'hunts']) expect(e, k).not.toHaveProperty(k);
    const count = w.mobs.length;
    w.run(60);
    w.director.kill(captain);
    expect([w.mobs.length, w.state.rushes]).toEqual([count, 1]);
  });

  it('is the only one whose death does: a lord\'s, a marcher\'s or a stranger\'s leaves the night as it is', () => {
    const w = world({ night: 4 });
    w.fight(150, () => w.state.siege.captainId !== null);
    expect(w.mobs.filter((e) => e.siegeRole === 'lord' && e.health === 0)).toHaveLength(2);
    w.director.kill(null);
    w.director.kill({ id: 99999 });
    expect(w.state.siege.broken).toBeFalsy();
    expect(w.state.rushes).toBe(0);
  });

  it('comes again when it is lost with no kill, and is not doubled when it is killed', () => {
    const w = toCaptain();
    const first = w.captain();
    w.mobs.splice(w.mobs.indexOf(first), 1);
    w.run(8);
    expect(w.captain()?.siegeRole).toBe('captain');
    expect(w.captain().id).not.toBe(first.id);
    w.kill(w.captain());
    w.run(20);
    expect(w.standing()).toEqual([]);
  });
});

describe('how many are left', () => {
  it('is told on the blow and on the tick, so a HUD can count them down', () => {
    const w = world().run(FIRST_WAVE_S);
    expect(w.state.siege.alive).toBe(4);
    w.kill(w.foes()[0]);
    expect(w.state.siege.alive).toBe(3);
    w.mobs.splice(w.mobs.indexOf(w.standing()[0]), 1);
    w.run(1);
    expect(w.state.siege.alive).toBe(2);
  });
});

describe('a rise at a light', () => {
  it('routs the marchers in its ward for 8 s, straight away from it, and then they come on again', () => {
    const w = world({ players: [{ x: 40, z: 40 }] }).run(FIRST_WAVE_S);
    const [near, far] = w.foes();
    const light = { x: 40, z: 0 };
    for (const e of w.foes()) e.position = { x: -40, y: 50, z: 0 };
    near.position = { x: light.x + 6, y: 50, z: 0 };
    far.position = { x: light.x + ROUT.radiusM + 1, y: 50, z: 0 };
    expect(w.director.rout(light.x, light.z)).toBe(1);
    expect([near.routed, near.marchX, near.marchZ]).toEqual([true, light.x + ROUT.runM, 0]);
    expect(far.routed).toBeUndefined();
    w.run(7);
    expect(near.marchX, 'the rout ended early').toBe(light.x + ROUT.runM);
    w.run(1);
    expect(near.routed, 'the rout outlived its 8 s').toBeUndefined();
    expect([near.marchX, near.marchZ]).toEqual([40, 40]);
  });
});

describe('the end of a night', () => {
  it('what is left of it is worth by day what its kind is, hurt as much as it was', () => {
    const wild = { id: 1, type: 'zombie', position: { x: 45, y: 50, z: 0 }, health: 272, maxHealth: 272, damage: 21, natural: true, isAggro: true }; // met by a grown player (night/might.ts metBy)
    const w = world({ night: 8, day: [wild] }).run(8), [e] = w.standing();
    e.health = e.maxHealth / 2;
    expect(e.maxHealth, 'SETUP').toBeGreaterThan(MOB_TYPES[e.type].health * 3);
    asByDay(w.mobs);
    expect(e.maxHealth, 'the night is not over').toBeGreaterThan(MOB_TYPES[e.type].health * 3);
    w.director.dawn();
    asByDay(w.mobs);
    expect([e.maxHealth, e.health, e.damage]).toEqual([MOB_TYPES[e.type].health, MOB_TYPES[e.type].health / 2, MOB_TYPES[e.type].damage]);
    expect([wild.maxHealth, wild.health, wild.damage], 'the day\'s own keep what they were made with').toEqual([272, 272, 21]);
  });

  it('dawn lets the marchers go, a load that dropped the siege does too, and the next night has its room', () => {
    const w = world().run(FIRST_WAVE_S);
    const marchers = w.foes();
    w.director.dawn();
    expect(w.state.siege).toBeNull();
    for (const e of marchers) {
      expect(e.natural).toBe(true);
      for (const k of ['marchX', 'marchZ', 'siegeRole', 'siegeWave', 'hunts']) expect(e, k).not.toHaveProperty(k);
    }
    const l = world().run(FIRST_WAVE_S);
    const count = l.mobs.length;
    l.state.siege = null;
    l.run(60);
    expect(l.mobs).toHaveLength(count);
    expect(l.mobs.some((e) => e.siegeRole)).toBe(false);
  });
});

describe('a night cut off by a reload', () => {
  /** The world of `w` as its save opens it again: the night as far as it had come, and none of its monsters. */
  const again = (w) => {
    const { nightCount, worldSeed } = w.state, b = world({ night: nightCount, seed: worldSeed });
    b.state.siege = liveSiege(JSON.parse(JSON.stringify(keptSiege(w.state.siege))), { isDay: false, nightCount, worldSeed });
    return b;
  };
  const roll = (foes) => foes.map((e) => `${e.siegeWave} ${e.type} ${e.elite} ${e.siegeRole}`).sort();
  const dead = (w) => w.foes().filter((e) => !(e.health > 0));

  it('goes on from its wave with whoever had not fallen, each of them once, to its captain', () => {
    for (const night of [4, 6]) {
      const whole = world({ night }).fight(200);
      const w = world({ night });
      w.fight(60, () => dead(w).some((e) => e.siegeWave === 2));
      const before = [...dead(w)], left = w.standing().length;
      expect([w.state.siege.wave, left > 0], `night ${night}`).toEqual([3, true]);
      const b = again(w);
      b.run(1);
      expect(b.foes(), 'on top of whoever has just loaded').toEqual([]);
      expect(b.state.siege, `night ${night}`).toMatchObject({ night, wave: 3, waves: w.state.siege.waves, blood: night === 4 });
      expect(b.state.siege.bearings).toEqual(w.state.siege.bearings);
      const c = again(b.fight(8)), once = dead(b).length; // and again a few seconds later
      expect(once).toBeGreaterThan(0);
      c.fight(200, () => c.captain() && c.standing().length === 1);
      c.kill(c.captain());
      expect(c.state.siege.broken).toBe(true);
      expect(roll([...before, ...dead(b), ...dead(c)]), `night ${night}`).toEqual(roll(whole.foes()));
      expect(c.lends, 'the Hearth lent twice').toEqual([]);
    }
  });

  it('one that was bound comes no more', () => {
    const w = world().run(6), [e] = w.standing(), before = w.standing().length;
    w.director.bound(e.id);
    w.mobs.splice(w.mobs.indexOf(e), 1);
    expect(w.state.siege.alive).toBe(before - 1);
    const b = again(w).run(6);
    expect(b.standing()).toHaveLength(before - 1);
  });

  it('waits at the title for its player, whom nothing hurts there nor in the first five seconds of play', () => {
    vi.useFakeTimers();
    const S = useGameStore.getState, night = { isDay: false, nightCount: 2, worldSeed: 42 };
    useGameStore.setState({ ...night, atTitle: true, isAlive: true, _spawnTime: 0, siege: liveSiege({ night: 2, wave: 2, felled: [] }, night) });
    const stop = startSiegeDirector(), full = S().playerHealth;
    vi.advanceTimersByTime(60_000);
    S().damagePlayer(500, 'zombie');
    expect([S().siege.cut, S().playerHealth, S().isAlive]).toEqual([true, full, true]);
    useGameStore.setState({ atTitle: false });
    setActive(true);
    S().markGameStarted();
    vi.advanceTimersByTime(1_500);
    S().damagePlayer(20, 'zombie');
    expect([S().siege.cut, S().siege.wave, S().playerHealth]).toEqual([undefined, 2, full]);
    vi.advanceTimersByTime(5_000);
    S().damagePlayer(20, 'zombie');
    expect(S().playerHealth, 'SETUP: a blow in play hurts').toBeLessThan(full);
    stop();
  });
  afterEach(() => {
    setActive(false);
    vi.useRealTimers();
    useGameStore.setState(useGameStore.getInitialState(), true);
  });

  it('is over with its captain, by day and in another night, and a save with nonsense in it opens', () => {
    const at = { isDay: false, nightCount: 4, worldSeed: 42 }, was = { night: 4, wave: 2, felled: [1, 1, 'x', -3, null] };
    expect(liveSiege(was, at)).toMatchObject({ night: 4, wave: 2, felled: [1], blood: true });
    expect(liveSiege(keptSiege({ ...was, broken: true }), at)).toBeNull();
    for (const [saved, now] of [[was, { ...at, isDay: true }], [was, { ...at, nightCount: 5 }], [undefined, at], [[], at], ['4', at], [{ night: 4, wave: 1e9 }, at]]) expect(liveSiege(saved, now)).toBeNull();
    const w = world({ night: 4 });
    w.state.siege = liveSiege(was, at);
    w.state.isDay = true;
    w.run(3);
    expect([w.state.siege, w.foes()]).toEqual([null, []]);
  });
});

describe('the Hearth\'s lend', () => {
  it('is asked once a night, as its wave is first placed, and never on a night broken before it', () => {
    const w = world().fight(100);
    expect(w.lends).toEqual([[1, LEND_WAVE]]);
    w.director.dawn();
    w.director.nightfall(2);
    w.fight(100);
    expect(w.lends).toEqual([[1, LEND_WAVE], [2, LEND_WAVE]]);
    const v = world().run(FIRST_WAVE_S);
    v.state.siege = { ...v.state.siege, broken: true };
    v.run(120);
    expect(v.lends).toEqual([]);
  });

  it('fills the fire of a friend at whose page it is heard, as it does the host\'s', () => {
    const said = [], stop = startSiegeDirector();
    setNetRole('guest', () => true);
    useGameStore.setState({ hearthLit: true, hearthFlame: 5, ember: 0, addNotification: (key) => said.push(key) });
    emit(EVENTS.hearthLends, 1);
    expect([useGameStore.getState().ember, said]).toEqual([EMBER_MAX, [LEND_NOTICE]]);
    stop();
    setNetRole('solo');
    useGameStore.setState(useGameStore.getInitialState(), true);
  });
});

describe('a night that fell before its chunk had come', () => {
  const S = useGameStore.getState;
  afterEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
  /** The siege there is once the director has come, a few units after the clock went over dusk. */
  const late = (between = () => {}) => {
    useGameStore.setState({ gameTime: HALF_CYCLE_UNITS - 2, isDay: true, nightCount: 0 });
    S().setGameTime((t) => t + 5);
    between();
    startSiegeDirector()();
    return S().siege;
  };

  it('has its siege all the same, and a world loaded in the night has none', () => {
    expect(late()).toMatchObject({ night: 1, wave: 0 });
    expect(late(() => useGameStore.setState({ siege: null, lastNightfall: null }))).toBeNull();
  });
});

describe('nights in which the fire went out', () => {
  const S = useGameStore.getState, lost = () => S().fellTo[FIRE_LOST];
  afterEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
  /** A dusk and the dawn after it, with the fire at `flame` as the day breaks. */
  const pass = (flame) => {
    S().setGameTime((t) => t + HALF_CYCLE_UNITS);
    const { waves, wave } = S().siege;
    useGameStore.setState({ hearthFlame: flame });
    S().setGameTime((t) => t + HALF_CYCLE_UNITS);
    return { waves, wave };
  };

  it('are counted until one is held, and each asks a little less of the next, down to half', () => {
    useGameStore.setState({ gameTime: HALF_CYCLE_UNITS - 2, isDay: true, nightCount: 3, hearthLit: true, hearthFlame: 1 });
    const stop = startSiegeDirector();
    try {
      expect(pass(0).waves).toBeGreaterThan(1);
      expect(lost()).toBe(1);
      pass(0); // the fire was never lit again: there was none to lose
      expect(lost()).toBe(1);
      useGameStore.setState({ hearthFlame: 1 });
      pass(0);
      expect(lost()).toBe(2);
      useGameStore.setState({ hearthFlame: 1 });
      pass(0.25);
      expect(lost()).toBeUndefined();
    } finally { stop(); }
    const asks = [0, 1, 2, 9].map((n) => homeNight(5, n));
    expect(asks.map((a) => a.night)).toEqual([5, 5, 5, 5]);
    expect(asks.map((a) => a.share)).toEqual([1, 0.87, 0.74, 0.55]);
    const comes = ({ share }) => thinned(planNight({ night: 5, seed: 7, landScore: () => 1 }), share).waves.reduce((n, w) => n + w.members.length, 0);
    expect(comes(asks[2])).toBeLessThan(comes(asks[0]));
  });
});

describe('the Hearth\'s flame', () => {
  /** Night 1 with its hunters gone, and the fire's one marcher at the brazier. */
  const atFire = (over) => {
    const w = world({ players: [{ x: 30, z: 0 }], ...over }).run(FIRST_WAVE_S);
    const e = w.foes().find((m) => !m.hunts);
    Object.assign(e.position, { x: HEARTH_BRAZIER.x + 1, z: HEARTH_BRAZIER.z });
    for (const o of w.foes()) if (o !== e) w.kill(o);
    return { w, e };
  };

  it('goes out in 36 s under one marcher, told in quarters; the next marchers find nothing to go for', () => {
    const { w } = atFire({ night: 1 });
    w.run(34);
    expect(w.state.hearthFlame).toBeGreaterThan(0);
    w.run(4);
    expect(w.flames.slice(0, 4)).toEqual([0.75, 0.5, 0.25, 0]);
    expect(w.state.notes, 'that it went out is said by night/fireWatch.ts').toEqual([]);
    w.run(1);
    expect(w.standing().every((e) => e.hunts)).toBe(true);
  });

  it('is safe from a hunter fighting beside it, a dead marcher, and the drain switched off', () => {
    for (const change of [({ e }) => { e.hunts = true; }, ({ e }) => { e.health = 0; }]) {
      const at = atFire();
      change(at);
      at.w.run(20);
      expect(at.w.flames).toEqual([]);
    }
    expect(atFire({ flameDrain: 0 }).w.run(20).flames).toEqual([]);
  });

  it('is whatever a relight made it, from then on', () => {
    const { w } = atFire();
    w.run(19);
    expect(w.state.hearthFlame).toBe(0.5);
    w.state.hearthFlame = 1;
    w.run(6);
    expect(w.state.hearthFlame).toBe(1);
  });
});

// With a lord of the dark (night/lords) for its end.
describe('a night with a lord', () => {
  const lordOf = (parts = 1) => {
    const l = { left: parts, up: false, late: false, door: null, who: () => 'moss_brute', tag: () => ({ missionLord: 'stone' }), stand: (e) => { l.up = true; e.maxHealth = e.health = 5000; }, hurries: () => l.late, stands: () => l.up, fell: () => { l.left -= 1; if (!l.left) l.up = false; return !l.left; }, bind: (d) => { l.door = d; } };
    return l;
  };
  const up = (w) => w.mobs.find((e) => e.missionLord);

  it('it comes by itself, after the last wave is thinned out, and there is no other captain', () => {
    const lord = lordOf(), w = world({ lord });
    w.fight(240, () => Boolean(up(w)));
    expect(up(w)).toMatchObject({ type: 'moss_brute', siegeRole: 'captain', elite: 'ember', health: 5000 });
    expect(w.foes().filter((e) => e.siegeRole === 'captain')).toHaveLength(1);
  });

  it('it stands where it asks to, and else where a captain would', () => {
    const lord = Object.assign(lordOf(), { where: () => ({ x: 9, z: 9 }) }), w = world({ lord });
    lord.late = true;
    w.run(FIRST_WAVE_S + 20);
    expect(up(w).position).toMatchObject({ x: 9, z: 9 });
  });

  it('it is not waited for once the night is far gone', () => {
    const lord = lordOf(), w = world({ lord });
    w.run(FIRST_WAVE_S + 5);
    expect(up(w)).toBeUndefined();
    lord.late = true;
    w.run(20);
    expect(up(w)).toBeTruthy();
  });

  it('whoever was passed over for it does not come after a reload either', () => {
    const lord = lordOf(), w = world({ lord });
    w.run(FIRST_WAVE_S + 5);
    lord.late = true;
    w.run(20);
    const waves = [...new Set(w.foes().map((e) => e.siegeWave))];
    expect(waves, 'SETUP').toEqual([0, w.director.plan.waves.length - 1]);
    const again = world({ lord: lordOf() });
    again.mobs.length = 0;
    again.state.siege = liveSiege(keptSiege(w.state.siege), w.state);
    again.run(FIRST_WAVE_S + 60);
    expect([...new Set(again.foes().map((e) => e.siegeWave))].sort()).toEqual(waves);
  });

  it('runs from a light at which somebody rose, as the rest do, and comes back', () => {
    const lord = Object.assign(lordOf(), { where: () => ({ x: 9, z: 9 }) }), w = world({ lord });
    lord.late = true;
    w.run(FIRST_WAVE_S + 20);
    expect(w.director.rout(0, 0)).toBeGreaterThan(0);
    expect(up(w).routed).toBe(true);
    w.run(ROUT.ms / 1000 + 1);
    expect(up(w).routed, 'it stands with its back turned for the rest of the night').toBeFalsy();
    up(w).routed = true; // on its own way to the fire
    w.run(3);
    expect(up(w).routed).toBe(true);
  });

  it('while it stands the rest draw back about the fight, and turn on nobody', () => {
    const lord = lordOf(), w = world({ lord });
    w.run(FIRST_WAVE_S + 12);
    lord.late = true;
    w.run(12);
    const rest = w.standing().filter((e) => !e.missionLord);
    expect(rest.length).toBeGreaterThan(0);
    for (const e of rest) { expect(e.isAggro).toBe(false); expect(e.routed).toBe(true); expect(Math.hypot(e.marchX, e.marchZ)).toBeGreaterThan(8); }
  });

  it('and on a step of the dark that gives it guards, those fight beside it', () => {
    const lord = lordOf(), w = world({ lord, step: 10 });
    w.run(FIRST_WAVE_S + 12);
    lord.late = true;
    w.run(16);
    const guards = w.standing().filter((e) => !e.missionLord && e.siegeWave === up(w).siegeWave);
    expect(guards).toHaveLength(2);
    for (const e of guards) expect([e.routed ?? false, e.hunts, e.elite]).toEqual([false, true, 'captain']);
    expect(w.standing().some((e) => e.routed), 'the rest look on').toBe(true);
  });

  it('its last body is the end of the night, and one of its halves is not', () => {
    const lord = lordOf(2), w = world({ lord });
    lord.late = true;
    w.run(FIRST_WAVE_S + 20);
    const half = { ...up(w), id: 5000, position: { x: 3, y: 50, z: 3 } }, captain = w.director.plan.waves.flatMap((v) => v.members).length - 1;
    w.mobs.push(half); lord.door.adopt(half);
    w.kill(up(w));
    expect(w.state.siege.broken).toBeFalsy();
    expect(w.state.siege.felled, 'and after a reload it is there to be fought').not.toContain(captain);
    w.kill(half);
    expect(w.state.siege.broken).toBe(true);
    expect(w.state.rushes).toBe(1);
  });

  it('when it puts the fire out and a shrine has a light for it, the night waits for that, and not for ever', () => {
    for (const brought of [true, false]) {
      const lord = lordOf(), w = world({ lord, lightNear: () => true });
      lord.late = true;
      w.run(FIRST_WAVE_S + 20);
      w.state.hearthFlame = 0; lord.door.lose(true);
      w.run(60);
      expect([w.state.siege.broken, w.state.rushes]).toEqual([true, 0]);
      if (brought) w.state.hearthFlame = 1;
      w.run(brought ? 2 : 160);
      expect(w.state.rushes).toBe(1);
    }
  });

  it('when it wins the night ends too', () => {
    const lord = lordOf(), w = world({ lord });
    lord.late = true;
    w.run(FIRST_WAVE_S + 20);
    lord.door.lose();
    expect(w.state.siege.broken).toBe(true);
    expect(w.state.rushes).toBe(1);
  });
});

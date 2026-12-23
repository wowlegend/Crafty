import { describe, it, expect, vi, afterEach } from 'vitest';
import { dawnPayoffBeat, dawnLine, routPoint, startDawnPayoff, ROUT_RADIUS_M, ROUT_TO_M, ROUT_MS, DAWN_SWELL_MS, LANTERN_LINE_MS } from './dawnPayoff.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { FIRST_BLOOD_NIGHT } from '../game/bloodMoon.ts';
import { tallyNotice } from './tally.ts';
import { NIGHT_STRINGS, mergeStrings } from './nightStrings.js';
import { notificationText, toNotification } from '../ui/notifications.js';
import { tIn } from '../i18n/i18n.ts';

// DAWN'S PAYOFF (W3-A D3): the beat's order and membership, the line held or survived, the rout, and that only the bus's
// dawn crossing fires it (a load at dawn flips isDay and crosses nothing).
function rig({ hearthLit = true, hearthFlame = 1, mobs = [] } = {}) {
  const calls = [];
  const state = {
    hearthLit, hearthFlame,
    addNotification: (key, type) => calls.push(['note', key, type]),
    triggerBloomSpike: (ms) => calls.push(['swell', ms]),
    triggerGPUSparks: (pos, color, n) => calls.push(['flare', Math.round(pos.x * 10) / 10, Math.round(pos.z * 10) / 10, n > 0]),
  };
  const timers = [];
  return {
    calls, timers, state,
    deps: { store: { getState: () => state }, mobs: () => mobs, later: (fn, ms) => timers.push([fn, ms]) },
  };
}
const mob = (x, z, extra = {}) => ({ type: 'skitterling', health: 10, position: { x, y: 50, z }, ...extra });

let stop = null;
afterEach(() => { stop?.(); stop = null; });

describe('the dawn payoff', () => {
  it('runs in order: the Hearth\'s line, the swell, the flare at the brazier, the rout, and later the lantern line', () => {
    expect(dawnPayoffBeat.map(([n]) => n)).toEqual(['notice', 'swell', 'flare', 'rout', 'lastWord']);
    const r = rig();
    stop = startDawnPayoff(r.deps);
    emit(EVENTS.dawn, 1, 0);
    expect(r.calls).toEqual([
      ['note', 'notice.hearthHeld', 'success'],
      ['swell', DAWN_SWELL_MS],
      ['flare', HEARTH_BRAZIER.x, HEARTH_BRAZIER.z, true],
    ]);
    // The lantern line waits for the dawn's reward line (the isDay edge after the crossing) to show first.
    expect(r.timers.map(([, ms]) => ms)).toEqual([LANTERN_LINE_MS]);
    r.timers[0][0]();
    expect(r.calls.at(-1)).toEqual(['note', 'notice.lanternHint', 'quest']);
    expect(r.calls.filter(([, k]) => /^notice\.dawn/.test(k ?? '')), 'the payoff added a second notice.dawn* line').toEqual([]);
  });

  it('ends on the blood moon to come instead, and after one on the count of what was won', () => {
    const wordsAfter = (night) => {
      const r = rig();
      Object.assign(r.state, { worldSeed: 7, nightCount: night, isDay: true });
      stop = startDawnPayoff(r.deps);
      emit(EVENTS.dawn, night, 0);
      stop();
      r.calls.length = 0;
      for (const [fn] of r.timers) fn();
      return r.calls.map(([, key]) => key);
    };
    expect(wordsAfter(FIRST_BLOOD_NIGHT - 1)).toEqual(['notice.blood.morning']);
    expect(wordsAfter(FIRST_BLOOD_NIGHT)).toEqual(['notice.blood.dawnNone']);
    expect(wordsAfter(FIRST_BLOOD_NIGHT + 1)).toEqual(['notice.lanternHint']);
  });

  it('says what the player won from a blood moon, in both languages, and kindly where it was if they won none', () => {
    mergeStrings(NIGHT_STRINGS);
    const say = (tally, locale = 'en') => {
      const { key, type, vars } = tallyNotice({ night: 4, ...tally });
      return notificationText(toNotification(key, type, { vars }), (k, v) => tIn(locale, k, v));
    };
    const [won, one, hid, noLord] = [{ felled: 11, coins: 140, crates: 3 }, { felled: 4, coins: 40, crates: 1 }, { felled: 0, coins: 0, crates: 0 }, { felled: 2, coins: 14, crates: 0 }];
    expect(say(won)).toBe('The blood moon sets. You felled 11, for 140 coins and 3 crates.');
    expect(say(one)).toBe('The blood moon sets. You felled 4, for 40 coins and 1 crate.');
    expect(say(won, 'zh-CN')).toBe('血月落下。你击倒了 11 只怪物，赢得 140 枚金币和 3 个武器箱。');
    expect(say(hid)).toMatch(/monsters carry the coins and the crates/);
    expect(say(noLord)).toMatch(/You felled 2, for 14 coins\. Its lords carry the crates/);
    for (const t of [hid, noLord]) expect(say(t, 'zh-CN'), 'a line left a placeholder or fell back to its key').not.toMatch(/[{}]|notice\./);
  });

  it('reads held while the Hearth burns, and survived when it is out or was never lit', () => {
    expect(dawnLine({ hearthLit: true, hearthFlame: 0.25 })).toBe('notice.hearthHeld');
    expect(dawnLine({ hearthLit: true, hearthFlame: 0 })).toBe('notice.hearthOut');
    expect(dawnLine({ hearthLit: false, hearthFlame: 1 })).toBe('notice.hearthOut');
  });

  it('fires on the bus\'s dawn only: a dawn line never comes from anything else', () => {
    const r = rig();
    stop = startDawnPayoff(r.deps);
    emit(EVENTS.nightfall, 2, 0);
    expect(r.calls).toEqual([]);
    emit(EVENTS.dawn, 2, 0);
    expect(r.calls.filter(([k]) => k === 'note')).toHaveLength(1);
  });

  it('a failing step keeps the rest: a swell that throws still routs', () => {
    const r = rig({ mobs: [mob(10, 0)] });
    r.state.triggerBloomSpike = () => { throw new Error('no bloom'); };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    stop = startDawnPayoff(r.deps);
    emit(EVENTS.dawn, 1, 0);
    quiet.mockRestore();
    expect(r.deps.mobs()[0].marchX).toBeDefined();
    expect(r.timers.map(([, ms]) => ms)).toEqual([ROUT_MS, LANTERN_LINE_MS]);
  });
});

describe('the rout', () => {
  it('sends each living hostile within ROUT_RADIUS_M out along its own bearing to ROUT_TO_M, and lets go after ROUT_MS', () => {
    const near = mob(HEARTH_BRAZIER.x + 10, HEARTH_BRAZIER.z);
    const far = mob(HEARTH_BRAZIER.x + ROUT_RADIUS_M + 1, HEARTH_BRAZIER.z);
    const calm = mob(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z + 5, { passive: true });
    const villager = mob(HEARTH_BRAZIER.x - 5, HEARTH_BRAZIER.z, { type: 'villager' });
    const dead = mob(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z - 5, { health: 0 });
    const r = rig({ mobs: [near, far, calm, villager, dead] });
    stop = startDawnPayoff(r.deps);
    emit(EVENTS.dawn, 1, 0);
    expect([near.marchX, near.marchZ]).toEqual([HEARTH_BRAZIER.x + ROUT_TO_M, HEARTH_BRAZIER.z]);
    for (const e of [far, calm, villager, dead]) expect(e.marchX).toBeUndefined();
    expect(r.timers.map(([, ms]) => ms)).toEqual([ROUT_MS, LANTERN_LINE_MS]);
    r.timers[0][0]();
    expect(near.marchX).toBeUndefined();
  });

  it('lets go only of the anchor it set: a newer anchor stays', () => {
    const e = mob(HEARTH_BRAZIER.x + 10, HEARTH_BRAZIER.z);
    const r = rig({ mobs: [e] });
    stop = startDawnPayoff(r.deps);
    emit(EVENTS.dawn, 1, 0);
    e.marchX = 5;
    e.marchZ = 5;
    r.timers[0][0]();
    expect([e.marchX, e.marchZ]).toEqual([5, 5]);
  });

  it('routPoint is ROUT_TO_M out along the bearing, straight out from a mob on the brazier', () => {
    const p = routPoint(HEARTH_BRAZIER.x + 3, HEARTH_BRAZIER.z + 4);
    expect(p.x).toBeCloseTo(HEARTH_BRAZIER.x + 0.6 * ROUT_TO_M);
    expect(p.z).toBeCloseTo(HEARTH_BRAZIER.z + 0.8 * ROUT_TO_M);
    expect(routPoint(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z)).toEqual({ x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z - ROUT_TO_M });
  });
});

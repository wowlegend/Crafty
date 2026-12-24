// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { EVENTS, on, emit, _resetBus } from '../../src/game/eventBus.js';
import { runIsolatedEffects } from '../../src/game/isolatedEffects.js';
import { useBossSystem } from '../../src/dragon/encounter.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { GameMethods } from '../../src/GameMethods.js';
import { blightHeartSite } from '../../src/world/blightHeart.js';
import { woundDragon } from '../_support/woundDragon.js';
import { bossTierStats } from '../../src/game/bossTier.js';
import { ISOLATED_PREFIX, isolatedFailureTracker } from '../e2e/_isolatedFailures.js';

// One listener that throws costs the others nothing (a missing sound must not cost the player the dragon's win), and it is heard of: a line on the
// console with where it happened, and a DEV counter for the probes.

const INITIAL = useGameStore.getState();
const seen = () => (typeof window.__isolatedFailures === 'object' ? window.__isolatedFailures.count : 0);

let errorSpy;
beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  _resetBus();
});
afterEach(() => {
  errorSpy.mockRestore();
  _resetBus();
  vi.useRealTimers();
});

/** The console.error lines as one string each, errors written as their message. */
const lines = () => errorSpy.mock.calls.map((a) => a.map((x) => (x instanceof Error ? `Error(${x.message})` : String(x))).join(' '));

describe('the dev counter', () => {
  it('is published at load with a count of 0, so a page with no failure reads differently from a page without the instrument', () => {
    // seen() reads 0 for both an absent counter and a zero one; this is the case that tells them apart.
    expect(window.__isolatedFailures, 'the counter is not on window after the module loaded').toBeTypeOf('object');
    expect(window.__isolatedFailures.count).toBeTypeOf('number');
  });
});

// The play specs look for these lines on every page's console (tests/e2e/_isolatedFailures.js).
describe('the e2e side reads the console: each failure is one console.error line under its prefix', () => {
  it('a failed effect and a throwing bus subscriber each print one error line that starts with the prefix and names where', () => {
    runIsolatedEffects([['the loot grant', () => { throw new Error('no chest'); }]]);
    on(EVENTS.reward, () => { throw new Error('quest reactor'); });
    emit(EVENTS.reward);
    const firsts = errorSpy.mock.calls.map((a) => a[0]);
    expect(firsts).toEqual([`${ISOLATED_PREFIX}the loot grant:`, `${ISOLATED_PREFIX}the reward event:`]);
    expect(errorSpy.mock.calls.map((a) => a[1]?.message)).toEqual(['no chest', 'quest reactor']);
  });

  it('a page that printed one, or whose reporter never loaded, does not pass', () => {
    const page = (requests, lines = []) => {
      const t = isolatedFailureTracker('/main.js', '/reporter.js');
      for (const r of requests) t.onRequest(`http://localhost${r}`);
      for (const l of lines) t.onConsole('error', l);
      return t.verdict('a spec').problem;
    };
    expect(page(['/main.js', '/reporter.js'])).toBeNull();
    expect(page(['/main.js', '/reporter.js'], [`${ISOLATED_PREFIX}quests: boom`])).toMatch(/quests: boom/);
    expect(page(['/main.js']), 'the game loaded and its reporter did not').toMatch(/not a pass/);
  });
});

describe('the event bus reports a subscriber that throws, and still runs the rest', () => {
  it('presence: a subscriber that logs on its own is seen by the spy through the real bus', () => {
    on(EVENTS.reward, () => console.error('instrument-check'));
    emit(EVENTS.reward);
    expect(lines()).toEqual(['instrument-check']);
  });

  it('a throwing subscriber is logged with the event name and its error; the next subscriber runs', () => {
    let second = 0;
    on(EVENTS.mobKill, () => { throw new Error('quest reactor broke'); });
    on(EVENTS.mobKill, () => { second++; });
    const before = seen();
    emit(EVENTS.mobKill, 'zombie', [0, 0, 0], 'player');
    expect(second, 'one reactor failing silenced the others').toBe(1);
    const out = lines();
    expect(out, 'the throw was dropped with no console line').toHaveLength(1);
    expect(out[0]).toContain('mobKill');
    expect(out[0]).toContain('Error(quest reactor broke)');
    expect(seen() - before, 'the DEV counter did not rise by one').toBe(1);
  });

  it('a subscriber that throws something other than an Error is reported too', () => {
    // `throw 'x'` and `throw undefined` are legal; a report that only accepts Error objects drops exactly those.
    on(EVENTS.victory, () => { throw 'plain string'; });
    on(EVENTS.victory, () => { throw undefined; });
    const before = seen();
    emit(EVENTS.victory);
    expect(lines().filter((l) => l.includes('victory'))).toHaveLength(2);
    expect(seen() - before).toBe(2);
    expect(window.__isolatedFailures.last).toContain('undefined');
  });

  it('every failure of one emit is reported, not just the first', () => {
    on(EVENTS.levelUp, () => { throw new Error('a'); });
    on(EVENTS.levelUp, () => { throw new Error('b'); });
    const before = seen();
    emit(EVENTS.levelUp, 2);
    expect(lines().filter((l) => l.includes('levelUp'))).toHaveLength(2);
    expect(seen() - before).toBe(2);
  });
});

describe('runIsolatedEffects reports each failed effect by name and returns the failures', () => {
  it('logs the failed effect under its own name, runs the rest, returns the failure', () => {
    const ran = [];
    const failed = runIsolatedEffects([
      ['first', () => ran.push('first')],
      ['sound', () => { throw new Error('no audio'); }],
      ['last', () => ran.push('last')],
    ]);
    expect(ran, 'a failing effect stranded the ones after it').toEqual(['first', 'last']);
    expect(failed.map((f) => f.name)).toEqual(['sound']);
    const out = lines();
    expect(out, 'the failed effect was dropped with no console line').toHaveLength(1);
    expect(out[0]).toBe('isolated failure in sound: Error(no audio)');
  });

  it('logs nothing for a list that does not throw (the spy is not simply always full)', () => {
    runIsolatedEffects([['a', () => {}], ['b', undefined]]);
    expect(lines()).toEqual([]);
  });
});

describe('the real boss hook reports its isolated effects when they throw', () => {
  function scenario({ notify, grantXP }) {
    useGameStore.setState(INITIAL, true);
    const lair = blightHeartSite();
    useGameStore.setState({
      bossActive: false, bossHealth: bossTierStats(0).health, bossDefeated: false, bossTier: 0, gameWon: false, endingPending: false,
      playerPosition: { x: lair.x, y: 20, z: lair.z }, addNotification: notify,
    });
    const origGrant = GameMethods.grantXP;
    GameMethods.grantXP = grantXP;
    vi.useFakeTimers();
    const { result, rerender, unmount } = renderHook(({ lvl }) => useBossSystem(lvl), { initialProps: { lvl: 10 } });
    try {
      errorSpy.mockClear();
      act(() => { vi.advanceTimersByTime(1600); });
      rerender({ lvl: 10 });
      const arrival = { active: result.current.bossActive, tier: useGameStore.getState().bossTier, lines: lines() };
      errorSpy.mockClear();
      act(() => woundDragon(useGameStore.getState().damageBoss, bossTierStats(0).health + 1));
      rerender({ lvl: 10 });
      return { arrival, kill: { lines: lines(), tier: useGameStore.getState().bossTier } };
    } finally {
      unmount();
      GameMethods.grantXP = origGrant;
    }
  }
  const throwingNotify = (key) => { if (key === 'notice.bossAwakens' || key === 'notice.bossDefeated') throw new Error(`notify broke: ${key}`); };
  const throwingXP = () => { throw new Error('grantXP broke'); };

  it('presence: effects that log on their own are seen by the spy on both paths', () => {
    const r = scenario({ notify: () => console.error('instrument-notify'), grantXP: () => console.error('instrument-grantXP') });
    expect(r.arrival.active, 'the real arrival poll did not wake the dragon').toBe(true);
    expect(r.arrival.lines.some((l) => l.includes('instrument-notify'))).toBe(true);
    expect(r.kill.lines.some((l) => l.includes('instrument-grantXP'))).toBe(true);
  });

  it('a throwing entrance notice and a throwing grantXP are logged, and the kill still counts', () => {
    const before = seen();
    const r = scenario({ notify: throwingNotify, grantXP: throwingXP });
    expect(r.arrival.active, 'presence: the arrival poll woke the dragon').toBe(true);
    expect(r.arrival.tier, 'the kill had not happened during the arrival').toBe(0);
    expect(r.kill.tier, 'presence: the kill ran').toBe(1);
    expect(r.arrival.lines.some((l) => l.includes('Error(notify broke: notice.bossAwakens)')), `the entrance's failure was dropped: ${JSON.stringify(r.arrival.lines)}`).toBe(true);
    expect(r.kill.lines.some((l) => l.includes('Error(grantXP broke)')), `the kill's grantXP failure was dropped: ${JSON.stringify(r.kill.lines)}`).toBe(true);
    expect(seen() - before, 'the DEV counter did not rise once per failure (2)').toBe(2);
  });
});

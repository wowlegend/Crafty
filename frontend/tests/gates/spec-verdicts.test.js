import { describe, it, expect, afterEach, vi } from 'vitest';
import { judgeMotion } from '../e2e/_motionSample.js';
import { BURST_M, flown, stoppedShort } from '../e2e/_spellEnd.js';
import { viewmodelVerdict } from '../e2e/_viewmodelVerdict.js';
import { phaseBVerdict, B_QUIET_S, B_SETTLE_S } from '../e2e/_governorPhases.js';
import { floorEvidence } from '../e2e/_floorSamples.js';
import { installVoidResetCount } from '../e2e/_voidReset.js';
import { marches } from '../e2e/_firstNightMarch.js';
import { respawnCases, caseHolds, roseRight, HEARTH_XZ } from '../e2e/_firstNightRespawn.js';
import { skySteps, firstCut } from '../e2e/_firstNightSky.js';
import { paidRate } from '../e2e/_firstNightClock.js';
import { ISOLATED_PREFIX, isolatedFailureTracker } from '../e2e/_isolatedFailures.js';

// The browser specs decide through these helpers. Each case hands one the reading a broken game gives and wants a no:
// a helper that said yes to it would turn its spec green over the fault. How they read a slow page is not tested here;
// getting that wrong shows as a red spec.

describe('a spec\'s verdict says no to a broken game', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a panel that is frozen at its start, or jumps to its end', () => {
    const start = { scale: 0.9, y: 30, opacity: 0 }, end = { scale: 1, y: 0, opacity: 1 };
    expect(judgeMotion([start, start, start, start, start]).kind).toBe('fail');
    expect(judgeMotion([start, end, end, end, end]).kind).toBe('fail');
    expect(judgeMotion([start, { scale: 0.95, y: 15, opacity: 0.5 }, end, end]).kind).toBe('ok');
  });

  it('a spell that bursts on the ground at the muzzle is judged, not set aside', () => {
    const cast = (by, x) => ({ muzzle: { x: 0, y: 0, z: 0 }, end: { by, x, y: 0, z: 0 } });
    expect(stoppedShort(cast('ground', 0.5))).toBe(false);
    expect(flown(cast('ground', 0.5))).toBeLessThan(BURST_M);
    expect(stoppedShort(cast('mob', 2)), 'a mob in the way proves nothing: recast').toBe(true);
    expect(stoppedShort(cast('mob', BURST_M + 1)), 'a mob hit past the muzzle flew').toBe(false);
  });

  it('hands drawn over the effects, lit from the wrong side, or on a disabled pass', () => {
    const good = {
      lost: false, drawn: 6, hands: 9, pitch: -0.3, worldKey: [0, 1, 0], key: [0, 1, 0], skyUp: 1, aspect: 1.6, canvasAspect: 1.6,
      passes: ['RenderPass', 'ViewmodelPass', 'EffectPass'], enabled: true, calls: 6,
    };
    const why = (broken) => viewmodelVerdict({ ...good, ...broken }).map((f) => f.line).join('; ');
    expect(why({})).toBe('');
    expect(why({ passes: ['RenderPass', 'EffectPass', 'ViewmodelPass'] })).toMatch(/not right after the world/);
    expect(why({ enabled: false })).toMatch(/disabled/);
    expect(why({ handDraws: 0 })).toMatch(/hands on 0/);
    expect(why({ key: [1, 0, 0] })).toMatch(/world's key/);
    expect(why({ skyUp: 0.5 })).toMatch(/world's up/);
  });

  it('a quality tier that keeps switching', () => {
    const twice = phaseBVerdict([{ s: B_SETTLE_S + 2 }, { s: B_SETTLE_S + 30 }], 82.5);
    expect(Math.max(...twice.windows.map((w) => w.n))).toBe(2);
    expect(phaseBVerdict([{ s: B_QUIET_S + 1 }], 82.5).late).toHaveLength(1);
    expect(phaseBVerdict([{ s: 0.1 }, { s: 5 }], 82.5)).toMatchObject({ late: [] });
  });

  it('a mob that only fell has not walked', () => {
    const site = { cx: 0, cz: 0, grounds: { '0,0': 50 } };
    expect(floorEvidence([{ x: 0.2, y: 60, z: 0.2 }, { x: 0.2, y: 50, z: 0.2 }], site)).toEqual({ replied: -1, under: [] });
  });

  it('a fall through the world is counted', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('window', {});
    installVoidResetCount();
    console.warn('Player fell into void, resetting');
    console.warn('something else');
    expect(window.__e2eVoidResets).toBe(1);
    console.warn = warn;
    vi.unstubAllGlobals();
  });

  it('a sound or a quest that threw while the game carried on, or a page nobody listened to', () => {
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

describe('the First Night\'s beats say no to a broken night', () => {
  it('a hunter after the player, or a wanderer drifting in, is not a march on the Hearth', () => {
    const track = (dH, dP) => dH.map((h, i) => ({ dH: h, dP: dP[i] }));
    expect(marches(track([40, 36, 32, 28, 24], [30, 32, 34, 36, 38]))).toBe(true);
    expect(marches(track([40, 36, 32, 28, 24], [30, 26, 22, 18, 14])), 'it ends nearer the player').toBe(false);
    expect(marches(track([40, 34, 35, 30, 26], [30, 32, 34, 36, 38])), 'it paused on the way').toBe(false);
  });

  it('rising anywhere but at the nearest lit light', () => {
    const lantern = { x: 30, z: 10 };
    const hearth = { x: HEARTH_XZ[0], z: HEARTH_XZ[1] };
    const cases = respawnCases(lantern);
    expect(cases.every((c) => caseHolds(c, lantern))).toBe(true);
    const answers = (rule) => cases.map((c) => roseRight(c, rule(c), lantern));
    expect(answers((c) => (c.at === 'lantern' ? lantern : hearth))).toEqual([true, true, true]);
    expect(answers(() => hearth), 'always the Hearth').toEqual([false, true, true]);
    expect(answers(() => lantern), 'always the lantern, mined or not').toEqual([true, false, false]);
    expect(answers((c) => c.death), 'where the player fell').toEqual([false, false, false]);
  });

  it('a sky that jumps to morning, and not one that is rushed there', () => {
    const at = (units, i) => ({ at: i * 50, cycle: units / 480 });
    expect(firstCut(skySteps([300, 303, 306, 309].map(at), 480, 60))).toBeNull();
    expect(firstCut(skySteps([300, 303, 363, 366].map(at), 480, 60))).not.toBeNull();
  });

  it('health that never comes back has no rate', () => {
    const at = (s, health) => ({ at: s * 1000, health, max: 100 });
    const seconds = [5, 6, 7, 8, 9, 10];
    expect(paidRate(seconds.map((s) => at(s, 40)), at(0, 40), 5, 2000).rate).toBeNull();
    expect(paidRate(seconds.map((s) => at(s, 40 + s)), at(0, 40), 5, 2000).rate).toBeCloseTo(1);
  });
});

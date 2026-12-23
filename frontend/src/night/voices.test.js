import { describe, it, expect, afterEach } from 'vitest';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import {
  NIGHT_VOICES, BLOOD_VOICES, VOICE_MS, MAX_WINDUP_VOICES, VOICE_COOLDOWN_MS, WINDUP_VOICE_OF_TYPE, installNightVoices,
} from './voices.ts';

/**
 * The night's voices (W3-A S1), driven through the real event bus: a windup's voice plays at its mob, at most
 * MAX_WINDUP_VOICES at once, nearest the listener first, one voice not again within its cooldown; the kindle, each later
 * wave and the dawn each have their own voice. The buffers are checked on a fake context. The running game (a real windup
 * heard within 100 ms) is tests/e2e/night-voices.spec.js; the mix by ear is Kevin's.
 */

function fakeCtx(sampleRate = 8000) {
  return {
    sampleRate,
    createBuffer(channels, length, rate) {
      const data = new Float32Array(Math.trunc(length));
      return { length: data.length, sampleRate: rate, getChannelData: () => data };
    },
  };
}

let off = null;
afterEach(() => { off?.(); off = null; });

/** Install on the real bus with a clock and a deferral the test steps; returns what was played and the controls. */
function rig({ listener = [0, 0, 0], mobs = [] } = {}) {
  const played = [];
  const deferred = [];
  const clock = { t: 1000 };
  off = installNightVoices({
    on,
    play: (voice, at, distance, jitter) => played.push({ voice, at, distance, jitter }),
    listener: () => listener,
    mobs: () => mobs,
    now: () => clock.t,
    defer: (fn) => deferred.push(fn),
  });
  const settle = () => { while (deferred.length) deferred.shift()(); };
  return { played, clock, settle, windup: (type, at) => emit(EVENTS.windupStart, type, at, {}) };
}

describe('a windup plays its voice at the mob', () => {
  it('every hostile archetype has a voice the night registers, and a windup plays it where the mob stands', () => {
    for (const voice of Object.values(WINDUP_VOICE_OF_TYPE)) expect(NIGHT_VOICES[voice], `${voice} has no maker`).toBeTypeOf('function');
    const r = rig();
    r.windup('zombie', [3, 50, 4]);
    expect(r.played, 'the voice played before the windups of its run were gathered').toEqual([]);
    r.settle();
    expect(r.played).toEqual([{ voice: 'windupHusk', at: [3, 50, 4], distance: 18, jitter: true }]);
  });

  it('a creature with no voice winds up silently', () => {
    const r = rig();
    r.windup('coalkid', [1, 0, 1]);
    r.windup('pig', [1, 0, 1]);
    r.settle();
    expect(r.played).toEqual([]);
  });
});

describe('the picker', () => {
  it('sounds at most three at once, nearest first', () => {
    const r = rig({ listener: [0, 0, 0] });
    const far = [['spider', [20, 0, 0]], ['duskhound', [9, 0, 0]], ['skeleton', [2, 0, 0]], ['moss_brute', [14, 0, 0]], ['skitterling', [5, 0, 0]]];
    for (const [type, at] of far) r.windup(type, at);
    r.settle();
    expect(MAX_WINDUP_VOICES).toBe(3);
    expect(r.played.map((p) => p.voice), 'not the three nearest, nearest first').toEqual(['windupBowDraw', 'windupSkitterling', 'windupDuskhound']);
  });

  it('a voice holds its place until it ends, then frees it', () => {
    const r = rig();
    for (const [type, x] of [['skeleton', 1], ['skitterling', 2], ['duskhound', 3]]) r.windup(type, [x, 0, 0]);
    r.settle();
    r.clock.t += 100; // inside the shortest of the three
    r.windup('spider', [1, 0, 0]);
    r.settle();
    expect(r.played.length, 'a fourth voice sounded over three still sounding').toBe(3);
    r.clock.t += Math.max(VOICE_MS.windupSkitterling, VOICE_MS.windupBowDraw, VOICE_MS.windupDuskhound);
    r.windup('spider', [1, 0, 0]);
    r.settle();
    expect(r.played.map((p) => p.voice).at(-1), 'the places never freed').toBe('windupSpider');
  });

  it('one voice does not start again within its cooldown: two husks in one run sound once, the nearer', () => {
    const r = rig();
    r.windup('emberhusk', [8, 0, 0]);
    r.windup('zombie', [2, 0, 0]);
    r.settle();
    expect(r.played.map((p) => p.at)).toEqual([[2, 0, 0]]);
    r.clock.t += VOICE_COOLDOWN_MS - 1;
    r.windup('zombie', [2, 0, 0]);
    r.settle();
    expect(r.played.length, 'the husk spoke again inside its cooldown').toBe(1);
    r.clock.t += VOICE_MS.windupHusk;
    r.windup('zombie', [2, 0, 0]);
    r.settle();
    expect(r.played.length, 'the husk never spoke again after its cooldown').toBe(2);
  });
});

describe('the night\'s moments', () => {
  it('the kindle sounds at the Hearth\'s brazier', () => {
    const r = rig();
    emit(EVENTS.kindle);
    expect(r.played.map((p) => [p.voice, p.at[0], p.at[2], p.jitter])).toEqual([['kindleFlare', HEARTH_BRAZIER.x, HEARTH_BRAZIER.z, false]]);
  });

  it('a later wave calls once, from where its marchers stand; the first wave is the horn\'s', () => {
    const mob = (id, x, z) => ({ id, position: { x, y: 50, z } });
    const r = rig({ mobs: [mob(1, 10, 0), mob(2, 20, 10), mob(3, -40, -40)] });
    emit(EVENTS.siegeWave, 1, 1, [3]);
    emit(EVENTS.siegeWave, 1, 2, [1, 2]);
    emit(EVENTS.siegeWave, 1, 2, [3]);
    expect(r.played).toEqual([{ voice: 'waveCall', at: [15, 50, 5], distance: 60, jitter: false }]);
    emit(EVENTS.siegeWave, 2, 2, [1]);
    expect(r.played.length, 'the next night\'s wave 2 was heard as this night\'s').toBe(2);
  });

  it('the dawn swells at the listener', () => {
    const r = rig({ listener: { x: 4, y: 52, z: -3 } });
    emit(EVENTS.dawn, 1, 0);
    expect(r.played).toEqual([{ voice: 'dawnSwell', at: [4, 52, -3], distance: 60, jitter: false }]);
  });

  it('nothing is heard once the voices are uninstalled', () => {
    const r = rig();
    off();
    off = null;
    r.windup('zombie', [1, 0, 0]);
    emit(EVENTS.kindle);
    r.settle();
    expect(r.played).toEqual([]);
  });
});

describe('the buffers', () => {
  it('each voice is its length, audible and unclipped', () => {
    const ctx = fakeCtx();
    for (const [name, make] of Object.entries({ ...NIGHT_VOICES, ...BLOOD_VOICES })) {
      const buf = make(ctx);
      expect(buf.length, `${name} is not its length`).toBe(Math.floor(ctx.sampleRate * VOICE_MS[name] / 1000));
      const d = buf.getChannelData(0);
      let peak = 0;
      for (const v of d) peak = Math.max(peak, Math.abs(v));
      expect(peak, `${name} is silent`).toBeGreaterThan(0.05);
      expect(peak, `${name} clips`).toBeLessThanOrEqual(0.9 + 1e-6);
    }
    for (const make of [NIGHT_VOICES.windupHusk, ...Object.values(BLOOD_VOICES)]) expect(make(null)).toBeNull();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { SoundProvider, useSounds } from './SoundManager';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';

// What reads the sound from the provider's context must be drawn again once the context stands, or footsteps and swings are silent
// until something else redraws it.

// Every node and param answers with a stub that takes any call.
const audioParam = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} };
const makeNode = () => new Proxy(function noop() {}, {
  get(_t, p) {
    if (['gain', 'threshold', 'knee', 'ratio', 'attack', 'release', 'frequency', 'Q', 'detune', 'pan', 'delayTime', 'playbackRate'].includes(p)) return audioParam;
    if (p === 'then') return undefined; // not a thenable
    return () => makeNode();
  },
  set() { return true; },
});
function makeCtx() {
  const base = {
    sampleRate: 44100, currentTime: 0, state: 'running', destination: makeNode(),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    resume: () => Promise.resolve(), close: () => Promise.resolve(), suspend: () => Promise.resolve(),
    addEventListener() {}, removeEventListener() {},
  };
  return new Proxy(base, { get(t, p) { return p in t ? t[p] : () => makeNode(); } });
}

let captured;
function Probe() { captured = useSounds(); return null; }

describe('the sound once it stands', () => {
  beforeEach(() => {
    captured = undefined;
    globalThis.AudioContext = function AudioContext() { return makeCtx(); };
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('exposes the initialized audioContext + sounds to consumers at the first press, and the synth voices when they load', async () => {
    render(<SoundProvider openAfterMs={900}><Probe /></SoundProvider>);
    expect(captured.audioContext, 'the title is drawn before the sound device is opened').toBeFalsy();
    act(() => { fireEvent.pointerDown(window); });
    expect(captured.audioContext, 'nobody was told that the sound stands').toBeTruthy();
    // The voices are their own chunk; they fill the bank the consumer already holds.
    const { sounds } = captured;
    expect(await whenLoaded(() => Object.keys(sounds).length), 'the synth voices never reached the bank').toBeGreaterThan(0);
  });
});

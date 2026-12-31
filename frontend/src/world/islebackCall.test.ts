import { expect, it, vi } from 'vitest';
import { setAudioBridge } from '../audio/audioBridge.ts';
import { callOver, readyCall } from './islebackCall.ts';
import { whenDrawn } from '../../tests/_support/whenLoaded.js';

/** A sound card that plays nothing: its nodes take whatever is asked of them, and `heard` is what the valley answers with. */
function card() {
  const heard: { ears: Float32Array[] | null } = { ears: null };
  const node = (): object => new Proxy({}, { get: (of: Record<string, unknown>, k: string) => (of[k] ??= k === 'then' ? undefined : Object.assign(() => {}, { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })), set: (of, k, v) => { if (k === 'buffer') heard.ears = v as Float32Array[]; (of as Record<string, unknown>)[k as string] = v; return true; } });
  const ctx = {
    state: 'running', currentTime: 0, sampleRate: 48_000, createPeriodicWave: node, createGain: node, createConvolver: node, createBiquadFilter: node, createOscillator: node,
    createBuffer: (ears: number, long: number) => Object.assign(Array.from({ length: ears }, () => new Float32Array(long)), { getChannelData(this: Float32Array[], c: number) { return this[c]; }, copyToChannel(this: Float32Array[], from: Float32Array, c: number) { this[c]!.set(from); } }),
  };
  setAudioBridge(ctx as never, node() as never);
  return heard;
}

it('the valley answers each call, and its echo is not made in the frame that calls', async () => {
  const dice = vi.spyOn(Math, 'random');
  for (let visit = 0; visit < 2; visit++) {
    const heard = card();
    readyCall();
    await whenDrawn(() => dice.mock.calls.length > 300_000, () => {});
    await new Promise((go) => { setTimeout(go, 0); });
    dice.mockClear();
    callOver(300);
    expect(dice).not.toHaveBeenCalled();
    expect(heard.ears?.map((e) => e.some((v) => Math.abs(v) > 0.05))).toEqual([true, true]);
    expect(heard.ears![0]).not.toEqual(heard.ears![1]);
  }
});

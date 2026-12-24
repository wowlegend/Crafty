import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTake, packedTakes } from './takes.ts';
import { pickVoice, type Bank } from './voicePick.ts';

const take = (i: number) => ({ i }) as unknown as AudioBuffer;
const bank = (left: number[]) => (i: number) => { left.push(i); return Promise.resolve(take(i)); };

describe('the takes of a recorded sound', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('has its first out, the rest once it is heard, and puts them away when nobody has heard it for a while', async () => {
    const unpacked: number[] = [], step = (await packedTakes(4, bank(unpacked), true))!, other = (await packedTakes(1, bank([]), true))!;
    expect([unpacked, step.takes.length]).toEqual([[0], 1]);
    await step.heard!();
    expect([unpacked, step.takes.length]).toEqual([[0, 1, 2, 3], 4]);
    expect(step.heard!()).toBeNull();
    vi.advanceTimersByTime(50_000); other.heard!();
    expect(step.takes.length).toBe(4);
    vi.advanceTimersByTime(20_000); other.heard!();
    expect(step.takes).toEqual([take(0)]);
    await step.heard!();
    expect(step.takes.length).toBe(4);
  });

  it('unpacks once for the many who hear it at a time', async () => {
    const unpacked: number[] = [], roar = (await packedTakes(2, bank(unpacked), false))!;
    expect(roar.takes.length).toBe(0);
    expect(roar.heard!()).toBe(roar.heard!());
    await roar.heard!();
    expect(unpacked).toEqual([0, 1]);
  });

  it('says to wait for a long one, and falls back to the synth voice when it will not decode', async () => {
    const sounds: Bank = { roar: (await packedTakes(2, bank([]), false))!, thunder: (await packedTakes(1, () => Promise.resolve(null), false))! };
    const first = pickVoice(sounds, 'roar');
    await first!.soon;
    expect(pickVoice(sounds, 'roar')).toMatchObject({ rate: 1, buffer: expect.anything() });
    await pickVoice(sounds, 'thunder')!.soon;
    expect(pickVoice(sounds, 'thunder')).toBeNull();
    expect(await packedTakes(2, () => Promise.resolve(null), true)).toBeNull();
  });

  it('never plays the same take twice running', () => {
    const t = { takes: [0, 1, 2].map(take) }, heard = Array.from({ length: 60 }, () => nextTake(t, Math.random));
    for (let i = 1; i < heard.length; i++) expect(heard[i]).not.toBe(heard[i - 1]);
  });
});

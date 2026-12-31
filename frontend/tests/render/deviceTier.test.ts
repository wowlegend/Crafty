import { describe, it, expect, vi } from 'vitest';
import { tierFor, cardMs, easedTo, openingShare, openingTier, leftTier, measureDevice, strained, DEVICE_KEY } from '../../src/render/deviceTier.ts';

const phone = { cssWidth: 956, cssHeight: 440, devicePixelRatio: 3, touch: true };
const laptop = { cssWidth: 1440, cssHeight: 900, devicePixelRatio: 2, touch: false };
const box = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } } as unknown as Storage; };
const DAY = 86400000;
/** A speed at which `tier` takes exactly `share` of a 60 Hz frame. */
const speedFor = (tier: 'med' | 'high', screen: typeof phone, share: number) => cardMs(tier, 1, screen) / (share * 1000 / 60);

describe('the tier a device opens on', () => {
  it('is the best one its card holds with room to spare, and a phone leaves more', () => {
    for (const screen of [phone, laptop]) {
      expect(tierFor(speedFor('high', screen, 0.3), screen)).toBe('high');
      expect(tierFor(speedFor('high', screen, 0.9), screen), 'a card that would run flat out').not.toBe('high');
      expect(tierFor(speedFor('med', screen, 1.5), screen)).toBe('low');
    }
    const s = speedFor('high', phone, 0.5);
    expect([tierFor(s, phone), tierFor(s, { ...phone, touch: false })]).toEqual(['med', 'high']);
  });

  it('is measured once, kept, and measured again a month later', async () => {
    const storage = box(), measure = vi.fn(async () => speedFor('high', phone, 0.2));
    expect(openingTier(storage, 0, phone).measured).toBe(false);
    await measureDevice(measure, undefined, storage, 0);
    expect(openingTier(storage, DAY, phone)).toEqual({ tier: 'high', measured: true });
    expect(await measureDevice(measure, undefined, storage, 10 * DAY)).toBeNull();
    expect(measure).toHaveBeenCalledTimes(1);
    await measureDevice(measure, undefined, storage, 31 * DAY);
    expect(measure).toHaveBeenCalledTimes(2);
  });

  it('asks again about an answer from before the test could tell a busy page from a slow card, and plays on it until then', async () => {
    const storage = box();
    storage.setItem(DEVICE_KEY, JSON.stringify({ speed: 1, at: 0 }));
    expect(openingTier(storage, DAY, phone)).toEqual({ tier: 'low', measured: true });
    expect(await measureDevice(async () => null, undefined, storage, DAY)).toBeNull();
    expect(openingTier(storage, DAY, phone).measured).toBe(true);
    await measureDevice(async () => speedFor('high', phone, 0.2), undefined, storage, DAY);
    expect(openingTier(storage, 2 * DAY, phone).tier).toBe('high');
  });

  it('is played at once where the browser can keep nothing', async () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); } } as unknown as Storage;
    expect(await measureDevice(async () => 1000, undefined, full, 0)).toBe('high');
  });

  it('stays below a tier that play had to leave, for a few days', async () => {
    const storage = box();
    await measureDevice(async () => speedFor('high', phone, 0.2), undefined, storage, 0);
    leftTier('high', storage, DAY);
    expect(openingTier(storage, 2 * DAY, phone).tier).toBe('med');
    leftTier('med', storage, 2 * DAY);
    expect(openingTier(storage, 3 * DAY, phone).tier).toBe('low');
    expect(openingTier(storage, 6 * DAY, phone).tier).toBe('high');
  });

  it('begins the next visit with the points the last one came down to, at the lowest tier and for a few days', () => {
    const storage = box();
    expect(openingShare('low', storage, 0)).toBe(1);
    easedTo(0.5, storage, 0);
    expect(openingShare('low', storage, 2 * DAY)).toBe(0.5);
    expect(openingShare('med', storage, 2 * DAY)).toBe(1);
    expect(openingShare('low', storage, 4 * DAY)).toBe(1);
    easedTo(1, storage, 2 * DAY);
    expect(openingShare('low', storage, 3 * DAY)).toBe(1);
  });

  it('opens the first visit of a very slow card at half its points, until play finds what it holds', async () => {
    const storage = box();
    await measureDevice(async () => 2, undefined, storage, 0);
    expect([openingTier(storage, 0, phone).tier, openingShare('low', storage, 0), strained(storage, 0)]).toEqual(['low', 0.5, true]);
    easedTo(1, storage, 0);
    expect(openingShare('low', storage, DAY)).toBe(1);
    await measureDevice(async () => 7, undefined, box(), 0);
  });

  it('is a guess again when nothing answers or the kept answer is broken', async () => {
    const storage = box();
    expect(await measureDevice(async () => null, undefined, storage, 0)).toBeNull();
    expect(openingTier(storage, 0, phone).measured).toBe(false);
    for (const bad of ['{', '{"speed":-1,"at":0}', '[]', 'null']) { storage.setItem(DEVICE_KEY, bad); expect(openingTier(storage, 0, phone).measured, bad).toBe(false); }
  });
});

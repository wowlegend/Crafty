import { describe, it, expect } from 'vitest';
import { isCalm, regenTick, CALM_REGEN_MS, REGEN_HP_PER_S, MAX_SPAN_MS } from './vitality.ts';

const calm = { engaged: false };
const alive = { isAlive: true, playerHealth: 50, maxHealth: 100, stance: calm };

describe('isCalm: no engaged stance, and 4 s of world time since the last hit', () => {
  it('not before 4 s after a hit, and from then on', () => {
    expect(isCalm(calm, 1000, 1000 + 3900)).toBe(false);
    expect(isCalm(calm, 1000, 1000 + 4100)).toBe(true);
    expect(isCalm({ engaged: true }, null, 1e9)).toBe(false);
    expect(isCalm(calm, null, 0)).toBe(true);
    expect(CALM_REGEN_MS).toBe(4000);
  });
});

describe('regenTick: health by the calm world time a tick covers', () => {
  it('a tick of 500 ms of calm gives 3 HP; a long tick is paid by its span, up to the cap', () => {
    expect(regenTick(0, { ...alive, now: 10500, last: 10000, lastHurtAt: null })).toEqual({ hp: 3, carry: 0 });
    expect(regenTick(0, { ...alive, now: 11500, last: 10000, lastHurtAt: null }).hp, 'a late timer healed at the step, not the span').toBe(9);
    expect(regenTick(0, { ...alive, now: 20000, last: 10000, lastHurtAt: null }).hp, 'a stall paid in one lump').toBe((MAX_SPAN_MS * REGEN_HP_PER_S) / 1000);
  });

  it('nothing inside 4 s of a hit; a tick straddling the 4 s credits only the part after it', () => {
    expect(regenTick(0, { ...alive, now: 3900, last: 3400, lastHurtAt: 0 }).hp).toBe(0);
    expect(regenTick(0, { ...alive, now: 4500, last: 3900, lastHurtAt: 0 })).toEqual({ hp: 3, carry: 0 });
    const r = regenTick(0, { ...alive, now: 4100, last: 3900, lastHurtAt: 0 });
    expect(r.hp).toBe(0);
    expect(r.carry).toBeCloseTo(0.6, 9);
  });

  it('the fraction carries to the next tick', () => {
    const a = regenTick(0, { ...alive, now: 1250, last: 1000, lastHurtAt: null });
    expect(a).toEqual({ hp: 1, carry: 0.5 });
    expect(regenTick(a.carry, { ...alive, now: 1500, last: 1250, lastHurtAt: null })).toEqual({ hp: 2, carry: 0 });
  });

  it('nothing on the first tick, for an engaged stance, the dead, or a full bar; never past the maximum', () => {
    expect(regenTick(0.9, { ...alive, now: 1000, last: null, lastHurtAt: null })).toEqual({ hp: 0, carry: 0.9 });
    expect(regenTick(0.9, { ...alive, stance: { engaged: true }, now: 1500, last: 1000, lastHurtAt: null })).toEqual({ hp: 0, carry: 0 });
    expect(regenTick(0, { ...alive, isAlive: false, now: 1500, last: 1000, lastHurtAt: null }).hp).toBe(0);
    expect(regenTick(0, { ...alive, playerHealth: 0, now: 1500, last: 1000, lastHurtAt: null }).hp).toBe(0);
    expect(regenTick(0, { ...alive, playerHealth: 100, now: 1500, last: 1000, lastHurtAt: null }).hp).toBe(0);
    expect(regenTick(0, { ...alive, playerHealth: 99, now: 1500, last: 1000, lastHurtAt: null })).toEqual({ hp: 1, carry: 0 });
  });
});

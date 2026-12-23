import { describe, expect, it } from 'vitest';
import { poiseOf, pressPoise } from './poise.js';

const mob = (type, extra) => ({ type, maxHealth: 100, ...extra });

describe('a monster reels when its poise breaks', () => {
  it('a husk on the second sword blow, and it drops the swing it had raised', () => {
    const e = mob('zombie', { windupUntil: 0 });
    expect(pressPoise(e, 30, 1000)).toBeNull();
    expect(pressPoise(e, 30, 1300)).toBe('broke');
    expect(e.staggerUntil).toBeGreaterThan(1300);
  });

  it('on the first, when that blow catches its arm raised', () => {
    const e = mob('zombie', { windupUntil: 1400 });
    expect(pressPoise(e, 32, 1000)).toBe('counter');
    expect(e.windupUntil).toBe(0);
  });

  it('a brute shrugs off what fells a husk, and a captain more than its kind', () => {
    const brute = mob('moss_brute');
    for (let i = 0; i < 5; i++) expect(pressPoise(brute, 30, 1000 + i * 300)).toBeNull();
    expect(poiseOf(mob('zombie', { elite: 'captain' }))).toBeGreaterThan(poiseOf(mob('zombie')) * 1.5);
  });

  it('steadies itself when left alone', () => {
    const e = mob('zombie');
    pressPoise(e, 40, 1000);
    expect(pressPoise(e, 40, 5000)).toBeNull();
  });

  it('cannot be held still by a fast blade: it is on its feet more than it reels', () => {
    const e = mob('zombie');
    let reeling = 0;
    for (let t = 0; t < 12000; t += 50) {
      if (t % 200 === 0) pressPoise(e, 16, t);
      if (e.staggerUntil > t) reeling += 50;
    }
    expect(reeling).toBeGreaterThan(1500);
    expect(reeling).toBeLessThan(5000);
  });
});

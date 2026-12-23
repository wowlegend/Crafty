import { describe, expect, it } from 'vitest';
import { poiseOf, pressPoise } from './poise.js';

const mob = (type, extra) => ({ type, maxHealth: 100, ...extra });

describe('a monster reels when its poise breaks', () => {
  it('a husk on the third sword blow', () => {
    const e = mob('zombie');
    expect(pressPoise(e, 25, 1000)).toBeNull();
    expect(pressPoise(e, 25, 1300)).toBeNull();
    expect(pressPoise(e, 25, 1600)).toBe('broke');
    expect(e.staggerUntil).toBeGreaterThan(1600);
  });

  it('a blow sooner when it catches its arm raised, and it drops the swing', () => {
    const e = mob('zombie', { windupMs: 700, windupUntil: 2000 });
    expect(pressPoise(e, 25, 1000)).toBeNull();
    expect(pressPoise(e, 25, 1300)).toBe('counter');
    expect(e.windupUntil).toBe(0);
  });

  it('to the same number of blows however strong the player has grown', () => {
    const breaks = (damage, light) => {
      const e = mob('zombie');
      for (let n = 1; ; n++) if (pressPoise(e, damage, n * 300, light)) return n;
    };
    expect(breaks(25, 25)).toBe(3);
    expect(breaks(90, 90)).toBe(3);
    expect(breaks(90 * 3, 90), 'and a great spell breaks it alone').toBe(1);
  });

  it('early in a tell any blade stops it; once the blow is on its way, only a heavy one does', () => {
    const raised = (left, extra) => mob('zombie', { pressed: 60, pressedAt: 1000, windupMs: 700, windupUntil: 1000 + left, ...extra });
    expect(pressPoise(raised(600), 25, 1000)).toBe('counter');
    expect(pressPoise(raised(200), 25, 1000)).toBeNull();
    expect(pressPoise(raised(200), 70, 1000)).toBe('counter');
    expect(pressPoise(mob('duskhound', { pressed: 60, pressedAt: 1000, rushing: true }), 25, 1000)).toBeNull();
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

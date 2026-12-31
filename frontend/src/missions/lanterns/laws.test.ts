import { describe, expect, it } from 'vitest';
import { ALL_LAWS, foesUnder, lawful, lawsOf } from './laws.ts';
import { roadNo } from './rules.ts';

const days = Array.from({ length: 400 }, (_, i) => 20818 + i);
describe('the laws of a day', () => {
  it('are one to three, never twice the same, and the same whenever they are asked', () => {
    for (const d of days) { const l = lawsOf(d); expect(l.length).toBeGreaterThan(0); expect(l.length).toBeLessThan(4); expect(new Set(l).size).toBe(l.length); expect(lawsOf(d)).toBe(l); }
  });
  it('each lead a day in every round of them, and none leads two days running', () => {
    for (let i = 1; i < days.length; i++) expect(lawsOf(days[i]!)[0]).not.toBe(lawsOf(days[i - 1]!)[0]);
    const start = days.find((d) => d % ALL_LAWS.length === 0)!;
    expect(new Set(Array.from({ length: ALL_LAWS.length }, (_, i) => lawsOf(start + i)[0])).size).toBe(ALL_LAWS.length);
  });
  it('never put together what undoes itself', () => {
    for (const d of days) { const l = lawsOf(d); expect(l.includes('giants') && l.includes('tiny')).toBe(false); expect(l.includes('tiny') && l.includes('twice')).toBe(false); }
  });
  it('are others on every flight of an evening, two or three, and one more on the road beyond', () => {
    const flights = Array.from({ length: 60 }, (_, i) => lawsOf(roadNo(20818, 0, i + 1)));
    for (const l of flights) { expect(l.length === 2 || l.length === 3).toBe(true); expect(new Set(l).size).toBe(l.length); expect(l.includes('giants') && l.includes('tiny')).toBe(false); }
    expect(new Set(flights.slice(0, ALL_LAWS.length).map((l) => l[0])).size).toBe(ALL_LAWS.length);
    expect(lawsOf(roadNo(20818, 1, 3)).slice(0, -1)).toEqual(lawsOf(roadNo(20818, 0, 3)));
  });
  it('are nearly never the ones of the day before', () => {
    let same = 0;
    for (let i = 1; i < days.length; i++) same += lawsOf(days[i]!).filter((l) => lawsOf(days[i - 1]!).includes(l)).length;
    expect(same).toBeLessThan(days.length / 6);
  });
});
describe('what they do', () => {
  it('double every blow both ways, over what a player holds', () => {
    const p = lawful(['glass'], { might: 25, hide: 20 });
    expect(1 + p.might! / 100).toBeCloseTo(2 * 1.25); expect(1 - p.hide! / 100).toBeCloseTo(2 * 0.8);
  });
  it('leave a day without them as it was', () => {
    expect(lawful([], { might: 5 })).toEqual({ might: 5 }); expect(foesUnder([])).toEqual({ many: 1, size: 1, health: 1, damage: 1, speed: 1 });
  });
});

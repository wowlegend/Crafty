import { describe, it, expect } from 'vitest';
import { FRESH, objective, sanitize, step } from './rules.js';
import { BELLS } from './plan.js';
import { WORDS } from './words.ts';

const play = (events) => events.reduce((s, [e, a]) => step(s, e, a), { ...FRESH });
const EVENTS = [['heard'], ['seen'], ['ring', 'low'], ['ring', 'mid'], ['ring', 'high'], ['power'], ['toll'], ['warden'], ['treasure']];

describe('the Sunken Bell: its record', () => {
  it('the told order ends it, each step asking for the next', () => {
    const goals = [];
    let s = { ...FRESH };
    for (const [e, a, inShaft] of [['seen'], ['ring', 'mid'], ['ring', 'low'], ['ring', 'high'], ['power', null, true], ['toll'], ['warden'], ['treasure']]) {
      goals.push(objective(s, inShaft, inShaft));
      s = step(s, e, a);
    }
    expect(goals).toEqual(['dig', 'ring', 'bars', 'plug', 'rise', 'toll', 'warden', 'treasure'].map((k) => `mission.bell.go.${k}`));
    expect(objective(s)).toBe(null);
    expect(s.done).toBe(true);
  });

  it('from any point any order can reach, the mission can still be ended', () => {
    // Every record a player can be in, by walking every order of every event.
    const seen = new Map([[JSON.stringify(FRESH), { ...FRESH }]]);
    for (const s of seen.values()) {
      for (const [e, a] of EVENTS) {
        const n = step(s, e, a);
        if (!seen.has(JSON.stringify(n))) seen.set(JSON.stringify(n), n);
      }
    }
    expect(seen.size).toBeGreaterThan(20);
    for (const s of seen.values()) {
      const end = [['power'], ['toll'], ['warden'], ['treasure']].reduce((r, [e]) => step(r, e), s);
      expect(end.done, JSON.stringify(s)).toBe(true);
      expect(objective(s) === null, JSON.stringify(s)).toBe(s.done);
      expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
    }
  });

  it('asks for the bells again whenever the water is back over the sand, but not of a player it is lifting', () => {
    const back = play([['seen'], ['ring', 'low'], ['ring', 'high']]);
    for (const dug of [true, false]) {
      expect(objective(back, dug)).toBe('mission.bell.go.ring');
      expect(objective(step(back, 'ring', 'mid'), dug)).toBe('mission.bell.go.bars');
      expect(objective(step(back, 'ring', 'low'), dug)).toBe(dug ? 'mission.bell.go.rise' : 'mission.bell.go.plug');
    }
    expect(objective(back, true, true)).toBe('mission.bell.go.rise');
  });

  it('nothing is won early: no toll without its power, no treasure past a living Warden', () => {
    expect(play([['toll']]).tolled).toBe(false);
    expect(play([['power'], ['warden'], ['treasure']])).toMatchObject({ warden: false, done: false });
  });

  it('a spoiled save is made one the hall can stand in', () => {
    for (const bad of [null, 7, 'x', [], { tide: 9, done: 'yes' }]) expect(sanitize(bad)).toEqual({ ...FRESH });
    expect(sanitize({ done: true, tide: 2 })).toMatchObject({ tide: 0, power: true, tolled: true, warden: true });
  });

  it('every line it can ask for is written in both languages', () => {
    const keys = Object.keys(WORDS.en);
    expect(Object.keys(WORDS['zh-CN'])).toEqual(keys);
    for (const dug of [true, false]) for (const s of [FRESH, play([['seen']]), play([['ring', 'low']]), play([['power']])]) expect(keys).toContain(objective(s, dug));
    expect(Object.keys(BELLS)).toEqual(['mid', 'high', 'low']);
  });
});

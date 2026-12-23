import { describe, expect, it } from 'vitest';
import { BLOWS, FRESH, PIECES, joined, objective, sanitize, step, type MapsStory } from './rules.ts';

const EVENTS: [string, unknown?][] = [
  ['heard'], ['seen'], ['wreck'], ['eye', 0], ['eye', 1], ['blow', { x: -300, z: -60 }], ['piece', 'wreck'], ['piece', 'skull'], ['piece', 'reef'],
  ['island'], ['dig'], ['chest'], ['hoard', 2], ['hoard', 4], ['nonsense'], ['eye', 7], ['hoard', -1], ['piece', 'moon'],
];

describe('the Three Maps, as a record', () => {
  it('any order of anything ends: from every state a player can be in there is a next step, and it can be taken', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let game = 0; game < 200; game++) {
      let s: MapsStory = { ...FRESH };
      for (let i = 0; i < 400 && !s.done; i++) {
        const [e, a] = EVENTS[Math.floor(rnd() * EVENTS.length)];
        const next = step(s, e, a);
        expect(sanitize(JSON.parse(JSON.stringify(next))), 'a save of it is the same story').toEqual(next);
        if (!next.done) expect(objective(next)).toMatch(/^mission\.maps\.go\./);
        s = next;
      }
      expect(s.done).toBe(true);
    }
  });

  it('nothing is won before what it hangs on', () => {
    expect(step(FRESH, 'piece', 'wreck')).toBe(FRESH);
    expect(step(FRESH, 'piece', 'skull')).toBe(FRESH);
    expect(step(FRESH, 'piece', 'reef')).toBe(FRESH);
    expect(step(FRESH, 'island')).toBe(FRESH);
    expect(step(FRESH, 'dig')).toBe(FRESH);
    expect(step(step(FRESH, 'eye', 1), 'piece', 'skull').m2).toBe(false);
  });

  it('a lit eye stays lit, and the ghost ship leaves her bottle with the last blow', () => {
    const one = step(FRESH, 'eye', 1);
    expect(one.eyes).toBe(2);
    expect(step(one, 'eye', 1)).toBe(one);
    expect(step(one, 'eye', 0).eyes).toBe(3);
    let s: MapsStory = FRESH;
    for (let i = 0; i < BLOWS; i++) { expect(s.bottle).toBe(null); s = step(s, 'blow', { x: 10.4, z: -20 }); }
    expect(s.bottle).toEqual({ x: 10, z: -20 });
    expect(step(s, 'blow', { x: 1, z: 1 })).toBe(s);
  });

  it('the giant under the sand ends the story at the last spade; without it a chest comes up to be opened', () => {
    const ready = sanitize({ m1: true, m2: true, m3: true });
    expect(joined(ready)).toBe(true);
    const dug = (arg?: string) => [1, 2, 3].reduce((s) => step(s, 'dig', arg), ready);
    expect(dug('giant')).toMatchObject({ dig: true, done: true, island: true });
    expect(dug()).toMatchObject({ dig: true, done: false });
    expect(step(dug(), 'chest').done).toBe(true);
  });

  it('a broken save is mended upward: what it says was won stays won', () => {
    expect(sanitize({ done: true })).toMatchObject({ seen: true, wreck: true, m1: true, eyes: 3, m2: true, ghost: 5, m3: true, island: true, digs: 3, dig: true });
    expect(sanitize({ eyes: 'x', ghost: -4, hoards: 1e9, bottle: { x: 1e6, z: 0 }, sail: 99 })).toMatchObject({ eyes: 0, ghost: 0, bottle: null, sail: 5 });
    for (const junk of [null, undefined, 3, 'done', [1]]) expect(sanitize(junk as never)).toEqual(FRESH);
  });

  it('the line on screen follows the piece the player is after', () => {
    const met = step(FRESH, 'seen');
    expect(PIECES.map((p) => objective(met, p))).toEqual(['mission.maps.go.hull', 'mission.maps.go.eyes', 'mission.maps.go.ghost']);
    expect(objective(step(met, 'wreck'), 'wreck', true)).toBe('mission.maps.go.crew');
    expect(objective(sanitize({ done: true, hoards: 31 }))).toBe(null);
  });
});

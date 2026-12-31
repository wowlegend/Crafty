import { describe, it, expect } from 'vitest';
import { EMPTY_GUIDE, SEEN_M, liveGuide, noteInGuide, guideState, sightings, starterOffered } from './fieldGuide.js';

describe('the field guide\'s record', () => {
  it('notes a sighting and a bind, in roster order, and a bound creature as seen', () => {
    let g = noteInGuide(EMPTY_GUIDE, ['coilet', 'scorchnewt']);
    expect(g).toEqual({ seen: ['scorchnewt', 'coilet'], bound: [], starlit: [] });
    g = noteInGuide(g, [], ['frostkit']);
    expect(g.bound).toEqual(['frostkit']);
    expect(g.seen).toContain('frostkit');
    expect([guideState(g, 'frostkit'), guideState(g, 'coilet'), guideState(g, 'orrery')]).toEqual(['bound', 'seen', 'unseen']);
  });

  it('is the same record when nothing is new, and takes no mob that is not a creature', () => {
    const g = noteInGuide(EMPTY_GUIDE, ['coilet']);
    expect(noteInGuide(g, ['coilet', 'zombie'], ['pig'])).toBe(g);
  });

  it('comes back from a save as creatures only, with the bound among the seen', () => {
    expect(liveGuide({ seen: ['coilet', 'zombie', 'coilet'], bound: ['frostkit', 7] })).toEqual({ seen: ['coilet', 'frostkit'], bound: ['frostkit'], starlit: [] });
    expect(liveGuide(null)).toBe(EMPTY_GUIDE);
    expect(liveGuide('broken')).toBe(EMPTY_GUIDE);
  });
});

describe('a sighting', () => {
  const at = (type, x, z, health = 10) => ({ type, position: { x, y: 0, z }, health });

  it('is a living creature not yet seen, near enough, once a type', () => {
    const mobs = [at('coilet', 3, 4), at('coilet', 1, 1), at('frostkit', SEEN_M + 1, 0), at('zombie', 0, 0), at('runekit', 2, 0, 0)];
    expect(sightings(EMPTY_GUIDE, mobs, 0, 0)).toEqual(['coilet']);
    expect(sightings(noteInGuide(EMPTY_GUIDE, ['coilet']), mobs, 0, 0)).toEqual([]);
  });

  it('offers a first creature to a world that has bound none and has no squad, and to no other', () => {
    expect(starterOffered(EMPTY_GUIDE, [])).toBe(true);
    expect(starterOffered(EMPTY_GUIDE, undefined)).toBe(true);
    expect(starterOffered(EMPTY_GUIDE, [{ type: 'zombie' }]), 'a squad of bound mobs was offered a starter').toBe(false);
    expect(starterOffered(noteInGuide(EMPTY_GUIDE, [], ['rimelet']), []), 'a world that once bound a creature was offered another').toBe(false);
    expect(starterOffered(noteInGuide(EMPTY_GUIDE, ['coilet']), []), 'a sighting took the offer away').toBe(true);
  });
});

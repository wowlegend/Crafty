import { afterEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { chooseHero, HEROES, heroIndex, useOwnHero } from './heroes.ts';

afterEach(() => chooseHero(0));

describe('the heroes', () => {
  it('takes whatever a friend sends for one of them', () => {
    expect([0, 2, 3, -1, 1.5, NaN, '1', null, undefined, 'length'].map(heroIndex)).toEqual([0, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('keeps the choice, and never one that is not there', () => {
    chooseHero(1);
    expect(useOwnHero.getState().hero).toBe(1);
    chooseHero(9);
    expect(useOwnHero.getState().hero).toBe(0);
  });

  it('each has a body, two hands and a picture', () => {
    for (const { id } of HEROES) for (const f of [`render/models/hero-${id}.glb`, `render/models/hand-${id}-left.glb`, `render/models/hand-${id}-right.glb`, `ui/heroes/${id}.webp`]) {
      expect(existsSync(new URL(`../${f}`, import.meta.url)), f).toBe(true);
    }
  });
});

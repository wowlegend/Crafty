// @vitest-environment jsdom
// An address with a law in it opens the player's own valley under that law, once.
import { beforeEach, expect, it } from 'vitest';
import { lawOf, underLaw } from '../world/law.ts';
import { FIRST_WORLD_SEED } from '../world/worldSeed.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { openLaw } from './openLaw.ts';
import { bootWorld } from '../game/worldBoot.ts';
import { emptyPlaceholder, listWorlds, pruneEmptySlots, readWorld } from '../game/worldSaves.ts';
import { sessionStore } from '../game/worldSwitch.ts';

const boot = () => { bootWorld({ store: useGameStore, session: sessionStore(), saves: { listWorlds, readWorld, pruneEmptySlots, emptyPlaceholder } } as unknown as Parameters<typeof bootWorld>[0]); return useGameStore.getState(); };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); useGameStore.setState(useGameStore.getInitialState(), true); });

it('opens the first valley under a law for whoever has none, and that same world the next time', () => {
  expect(openLaw('none')).toBe(false);
  expect(openLaw('nonsense')).toBe(false);
  expect(openLaw('flood')).toBe(true);
  const s = boot();
  expect({ seed: s.worldSeed, day: s.isDay, lit: s.hearthLit }).toEqual({ seed: underLaw(FIRST_WORLD_SEED, 'flood'), day: true, lit: true });
  expect(listWorlds().map((w) => w.name)).toEqual(['The Drowned Year']);
  expect(openLaw('flood')).toBe(true);
  expect(listWorlds()).toHaveLength(1);
});

it('gives whoever comes to the great wind a kite to fly on it, and nobody else one', () => {
  openLaw('winter');
  expect(boot().travelGear?.glider).toBeFalsy();
  openLaw('wind');
  expect(boot().travelGear?.glider).toBe(true);
});

it('opens a player\'s own valley under it, though the last they played was under another', () => {
  openLaw('winter');
  boot();
  expect(openLaw('moon')).toBe(true);
  expect(lawOf(boot().worldSeed)).toBe('moon');
  expect(listWorlds()).toHaveLength(2);
});

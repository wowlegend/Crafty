// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { bootWorld, saveWorldInPlay } from './worldBoot.ts';
import { listWorlds, readWorld, writeWorld } from './worldSaves.ts';
import { buildSaveData, type Stored } from './saveSchema.ts';

const OLD = import.meta.glob<object>('../../tests/saves/*.json', { eager: true, import: 'default' });
const YESTERDAY = '2026-12-23T10:00:00.000Z', TODAY = '2026-12-24T10:00:00.000Z';
/** The page runs a game built at `at`. */
const playing = (at: string) => { document.head.innerHTML = `<meta name="build" content="5dda4063 ${at}">`; useGameStore.setState(useGameStore.getInitialState(), true); };
const opens = () => bootWorld({ store: useGameStore, session: null, saves: { listWorlds, readWorld } } as Parameters<typeof bootWorld>[0]).kind;
const lies = (save: object) => writeWorld('local_1', { name: 'Foxholm', is_owner: true, saved_at: TODAY }, save as Stored);
/** `file`, opened and saved again by the game of `at`. */
function savedBy(at: string, file: string): any {
  playing(YESTERDAY);
  lies(OLD[file]!);
  expect(opens()).toBe('world');
  playing(at);
  opens();
  useGameStore.setState({ gameStarted: true });
  expect(saveWorldInPlay(useGameStore.getState)).toBe(true);
  return readWorld('local_1');
}
beforeEach(() => { localStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); document.head.innerHTML = ''; });

// Several versions a day go out: were a world shut to yesterday's by its date alone, nobody could play on a train.
it.each(Object.keys(OLD))('a world a newer game saved is played by the older one that is kept, while it knows all that is in it: %s', (file) => {
  expect(savedBy(TODAY, file).built).toBe(TODAY);
  playing(YESTERDAY);
  expect(opens()).toBe('world');
});

const LAST = '../../tests/saves/2026-12-23-pup-and-glider.json';
it.each<[string, (save: any) => void]>([
  ['a creature in the squad', (s) => { s.progression.squad = [...s.progression.squad, { type: 'husk_of_next_week' }]; }],
  ['a creature in the guide', (s) => { s.progression.fieldGuide.seen.push('husk_of_next_week'); }],
  ['a rune', (s) => { s.progression.runeBook.owned.rune_of_next_week = 2; }],
  ["a relic's tier", (s) => { s.progression.relicTiers = { 'Relic of Next Week': 3 }; }],
  ['a tier past the last', (s) => { s.progression.weaponTemper = Object.fromEntries(Object.keys(s.progression.weaponTemper).map((k) => [k, 99])); }],
  ['something to travel with', (s) => { s.progression.travelGear.sail_of_next_week = true; }],
  ["something new of the player's", (s) => { s.player_data.mount = { name: 'Bramble', speed: 2 }; }],
  ['something new beside all of it', (s) => { s.garden = [['1_40_2', 'rose']]; }],
])('one with %s it does not know stays shut, and whole', (_, add) => {
  const save = savedBy(TODAY, LAST);
  add(save);
  lies(save);
  const before = localStorage.getItem('crafty_world_save_local_1');
  playing(YESTERDAY);
  expect([opens(), useGameStore.getState().bootHeld, useGameStore.getState()._sessionWorldId]).toEqual(['none', { id: 'local_1', name: 'Foxholm', reason: 'newer' }, null]);
  useGameStore.setState({ gameStarted: true, coins: 3 });
  saveWorldInPlay(useGameStore.getState);
  expect([listWorlds().length, localStorage.getItem('crafty_world_save_local_1') === before], 'a new world is played beside it').toEqual([2, true]);
  localStorage.clear();
  lies(save);
  playing(TODAY);
  expect(opens(), 'control: its own game opens it').toBe('world');
});

it('a whole new field of the story of a world rides along, so it shuts nothing', () => {
  const save = savedBy(TODAY, LAST);
  Object.assign(save.progression, { stars: 7 });
  Object.assign(save.game_state.missions, { orchard: { seen: true, apples: 3 } });
  lies(save);
  playing(YESTERDAY);
  expect(opens()).toBe('world');
  expect(JSON.parse(JSON.stringify(buildSaveData(useGameStore.getState())))).toMatchObject({ built: YESTERDAY, progression: { stars: 7 }, game_state: { missions: { orchard: { apples: 3 } } } });
});

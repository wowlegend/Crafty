// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';

const story = { id: 'local_story', name: 'Mine', created_at: 'a', is_owner: true, saved_at: 'a' };
/** The game's page at `search`, with one story world of level 15 in the browser, and what the tab was told. */
async function page(search: string, note: object | null = null) {
  vi.resetModules();
  history.replaceState(null, '', `/${search}`);
  if (note) sessionStorage.setItem('crafty.boot', JSON.stringify(note));
  const [{ askedToHold, startHolding }, { bootWorld }, saves, { useGameStore }] = await Promise.all([import('./start.ts'), import('../game/worldBoot.ts'), import('../game/worldSaves.ts'), import('../store/useGameStore.tsx')]);
  const load = () => { bootWorld({ store: useGameStore, session: sessionStorage, saves } as never); };
  if (askedToHold) startHolding(load); else load();
  return useGameStore.getState();
}
const keep = (s: Awaited<ReturnType<typeof page>>) => { s.saveActiveWorld({ x: 0, y: 53, z: 0 }); };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('crafty_world_saves', JSON.stringify([story]));
  localStorage.setItem('crafty_world_save_local_story', JSON.stringify({ progression: { level: 15 }, game_state: { worldSeed: 7, gameTime: 100 } }));
});

it('?hold makes a world of its own beside the story, goes on with it the next time, and a plain visit still finds the story', async () => {
  const s = await page('?hold');
  expect([s.level, s.vigil?.held, s.vigil?.loads.length]).toEqual([1, 0, 1]);
  keep(s);
  const again = await page('?hold');
  expect([again.worldSeed, again.vigil?.next]).toEqual([s.worldSeed, 2]);
  keep(again);
  const plain = await page('');
  expect([plain.level, plain.vigil]).toEqual([15, null]);
});

it('a world that the player chose on that page is the one that opens', async () => {
  const s = await page('?hold', { world: 'local_story' });
  expect([s.level, s.vigil, location.search]).toEqual([15, null, '']);
  const fresh = await page('?hold', { fresh: true, world: 'local_new' });
  expect([fresh.level, fresh.vigil, location.search]).toEqual([1, null, '']);
});

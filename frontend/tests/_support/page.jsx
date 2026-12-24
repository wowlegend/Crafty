// One page of the game after another in one tab, as a browser makes them: fresh modules over the storage that is left, through the real entry
// (startGame.tsx), with the real title, boot and autosave. What jsdom cannot run is stood in for: the scene, which only runs its first frame, the
// HUD, the touch layer, the dragon and the sound. Import this before anything of the game.
import { vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { whenLoaded } from './whenLoaded.js';

const tab = vi.hoisted(() => ({ reloads: [], frame: null, breaksIn: null, store: null, scenes: 0 }));
vi.mock('../../src/render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(true) }));
vi.mock('../../src/GameScene.tsx', () => ({
  GameScene: () => {
    tab.scenes += 1;
    if (tab.breaksIn && tab.store?.getState()._sessionWorldId === tab.breaksIn) throw new Error('the world broke as it mounted');
    tab.frame?.();
    return null;
  },
}));
vi.mock('../../src/ui/HUD.tsx', () => ({ HUD: () => null }));
vi.mock('../../src/ui/TouchControls.tsx', () => ({ default: () => null }));
vi.mock('../../src/devtest/devBridge.ts', () => ({ installDevBridge: () => {} }));
vi.mock('../../src/dragon/loader.ts', () => ({ preloadDragon: () => {}, shouldPreloadAtMount: () => false }));
vi.mock('../../src/audio/SoundManager.tsx', () => ({
  SoundProvider: ({ children }) => children,
  useSounds: () => ({ musicEnabled: false, playBackgroundMusic: () => {}, resumeAudio: () => {} }),
  useGameSounds: () => ({ playAttack: () => {}, playSwing: () => {}, playHit: () => {}, playDefeat: () => {} }),
}));
vi.mock('../../src/game/pageReload.ts', () => ({ reloadPage: () => { tab.reloads.push(note()); } }));

export { tab };

/** What the last page left for the next to open. */
export const note = () => JSON.parse(sessionStorage.getItem('crafty.boot') || 'null');
export const onDisk = (id) => JSON.parse(localStorage.getItem(`crafty_world_save_${id}`) || 'null');
export const listed = () => JSON.parse(localStorage.getItem('crafty_world_saves') || '[]');
export const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
/** Past the autosave's delay. */
export const saved = () => wait(5200);

let clock = 0;
/** `minutes` go by between two pages, or two tabs. */
export const later = (minutes = 1) => { clock += minutes * 60000; vi.setSystemTime(new Date(clock)); };

/** For a test's beforeEach: an empty browser at noon. */
export function freshBrowser() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  clock = Date.parse('2026-10-31T12:00:00Z');
  later(0);
  localStorage.clear();
  sessionStorage.clear();
  Object.assign(tab, { reloads: [], frame: null, breaksIn: null, store: null });
}
export function closeBrowser() {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
}

/** A world on disk that an earlier page, or another tab, saved now: a new world's state with `state` over it. */
export async function put(id, state = {}, { name = `Save_${new Date(clock).toLocaleString()}`, position = { x: 0.5, y: 40, z: 0.5 }, player = {} } = {}) {
  later();
  const { writeWorld } = await import('../../src/game/worldSaves.ts');
  const { buildSaveData } = await import('../../src/game/saveSchema.ts');
  const { useGameStore } = await import('../../src/store/useGameStore.tsx');
  const save = buildSaveData({ ...useGameStore.getInitialState(), ...state }, { position });
  Object.assign(save.player_data, player);
  writeWorld(id, { name, created_at: '2026-10-01T09:00:00.000Z', is_public: true, is_owner: true, saved_at: new Date(clock).toISOString() }, save);
}

/** The page opened, or opened again. `runs`: its world comes as far as a frame. Answers its store. */
export async function open({ runs = true } = {}) {
  later();
  vi.resetModules();
  const { useGameStore } = await import('../../src/store/useGameStore.tsx');
  const { startGame } = await import('../../src/startGame.tsx');
  const { settleBoot } = await import('../../src/game/worldBoot.ts');
  tab.store = useGameStore;
  tab.frame = runs ? () => settleBoot(sessionStorage, useGameStore.getState()._bootAttempt) : null;
  const { scenes } = tab;
  await act(async () => { startGame({ render: (el) => render(el) }); });
  if (!await whenLoaded(() => tab.scenes > scenes)) throw new Error('the scene, a download of its own, never came');
  return useGameStore.getState;
}

/** The page goes, as a refresh takes it, or `kept` alive for the way back. */
export function leave({ beforeunload = true, kept = false } = {}) {
  act(() => {
    if (beforeunload) window.dispatchEvent(new Event('beforeunload'));
    window.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: kept }));
  });
  cleanup();
}

/** The World Manager, over the page. */
export async function manageWorlds() {
  const { mergeStrings } = await import('../../src/night/nightStrings.ts');
  mergeStrings((await import('../../src/i18n/counterStrings.ts')).COUNTER_STRINGS);
  const { WorldManager } = await import('../../src/ui/menu/WorldManager.tsx');
  render(<WorldManager onClose={() => {}} />);
  await act(async () => { await Promise.resolve(); });
}

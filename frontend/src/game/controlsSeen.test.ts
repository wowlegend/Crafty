import { afterEach, expect, it, vi } from 'vitest';
import { useGameStore } from '../store/useGameStore.tsx';
import { readControls } from './controlsSeen.ts';
import { arriveWithWorlds } from './worldArrival.ts';
import { packWorlds } from './worldCode.ts';
import { writeWorld } from './worldSaves.ts';

const browser = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
afterEach(() => { vi.unstubAllGlobals(); });

it('who takes their worlds to another browser is not taught the keys there anew: the page made its store before they came', async () => {
  vi.stubGlobal('localStorage', browser());
  writeWorld('local_1', { name: 'Mine', saved_at: '2026-12-20T10:00:00Z', is_owner: true }, { progression: { level: 12 } } as unknown as Parameters<typeof writeWorld>[2]);
  for (const key of ['crafty_controls_seen', 'crafty_controls_card_done']) localStorage.setItem(key, '1');
  const code = await packWorlds(['local_1']);
  vi.stubGlobal('localStorage', browser());
  vi.stubGlobal('location', { hash: `#${code}`, pathname: '/', search: '' });
  vi.stubGlobal('history', { replaceState() {} });
  vi.stubGlobal('window', { sessionStorage: browser() });
  expect(await arriveWithWorlds()).toBe('menu.brought');
  const { controlsSeen, controlsCardDone } = useGameStore.getState();
  expect({ controlsSeen, controlsCardDone }, 'control: as the store was made').toEqual({ controlsSeen: false, controlsCardDone: false });
  useGameStore.setState(readControls()); // index.tsx, before the first render
  expect(useGameStore.getState()).toMatchObject({ controlsSeen: true, controlsCardDone: true });
});

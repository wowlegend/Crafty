import { it, expect, vi } from 'vitest';
import { globSync, readFileSync } from 'node:fs';
import { VOICES } from './synthVoices.js';
import { CHAIN_VOICES } from './voices.ts';
import { MISSIONS } from '../missions/list.ts';

const SRC = new URL('..', import.meta.url).pathname;
/** Every file that calls registerVoices, with the voices of the file it imports them from. */
const registered = globSync('**/*.{js,jsx,ts,tsx}', { cwd: SRC }).filter((f) => !f.includes('.test.')).flatMap((f) => {
  const text = readFileSync(SRC + f, 'utf8');
  if (!/\bregisterVoices\(/.test(text) || f.startsWith('audio/SoundManager')) return [];
  return [...text.matchAll(/import \{[^}]*VOICES[^}]*\} from '([^']+)'/g)].map((m) => new URL(m[1], `file://${SRC}${f}`).pathname);
});

// A voice the job does not know is made on the page, as a frozen frame.
it('the voice job makes every voice the game registers, and those that play through a chain of their own', async () => {
  const said = [];
  const { job } = await import('./voice.job.ts');
  const sets = (await Promise.all(registered.map((path) => import(path)))).flatMap((m) => Object.values(m).filter((v) => typeof v === 'object'));
  const names = [VOICES, CHAIN_VOICES, ...sets, ...MISSIONS.map((m) => m.voices ?? {})].flatMap((set) => Object.keys(set).filter((name) => typeof set[name] === 'function'));
  expect(names).toEqual(expect.arrayContaining(['splash', 'biteDown', 'shipGun']));
  for (const name of [...names, 'nobody']) job({ name, sampleRate: 4000 }, (m) => said.push(m));
  expect(said.filter((m) => !m.channels).map((m) => m.name)).toEqual(['nobody']);
  expect(said.every((m) => !m.channels || (m.channels[0].length > 0 && m.channels[0].some((x) => x !== 0)))).toBe(true);
});

it('and carries none of the running game, which a second copy of would be fetched and started beside the first', async () => {
  vi.resetModules();
  const carried = [];
  for (const path of ['../store/useGameStore.tsx', '../GameMethods.ts', '../world/climate.ts']) vi.doMock(path, () => { carried.push(path); return {}; });
  await import('./voice.job.ts');
  expect(carried).toEqual([]);
});

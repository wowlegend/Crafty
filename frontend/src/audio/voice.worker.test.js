import { it, expect, vi } from 'vitest';
import { VOICES } from './synthVoices.ts';
import { MISSIONS } from '../missions/list.ts';
import { MISSION_VOICES } from '../missions/voices.ts';
import { NIGHT_VOICES } from '../night/voices.ts';
import { TRAVEL_VOICES } from '../travel/voices.js';

// A voice the worker does not know is made on the page, as a frozen frame.
it('the voice worker makes every voice the game registers', async () => {
  const said = [];
  vi.stubGlobal('self', { postMessage: (m) => said.push(m) });
  await import('./voice.worker.js');
  const names = [VOICES, NIGHT_VOICES, TRAVEL_VOICES, MISSION_VOICES, ...MISSIONS.map((m) => m.voices ?? {})].flatMap((v) => Object.keys(v));
  for (const name of [...names, 'nobody']) self.onmessage({ data: { name, sampleRate: 4000 } });
  vi.unstubAllGlobals();
  expect(said.filter((m) => !m.channels).map((m) => m.name)).toEqual(['nobody']);
  expect(said.every((m) => !m.channels || (m.channels[0].length > 0 && m.channels[0].some((x) => x !== 0)))).toBe(true);
});

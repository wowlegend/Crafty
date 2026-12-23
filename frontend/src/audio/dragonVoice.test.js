import { expect, it } from 'vitest';
import manifest from './sfxManifest.json';
import { DRAGON_MOVES } from '../game/dragonMoves.js';
import { dragonVoice } from './dragonVoice.js';

it('every move of the dragon is heard as it winds up, in a voice the bank has', () => {
  for (const move of Object.keys(DRAGON_MOVES)) {
    const voice = dragonVoice({ type: 'windup', move });
    expect(manifest.voices, move).toHaveProperty([voice[0]]);
  }
  expect(dragonVoice({ type: 'summon', at: [] })).toBeNull();
});

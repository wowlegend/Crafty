import { expect, it } from 'vitest';
import manifest from './sfxManifest.json';
import { DRAGON_MOVES } from '../game/dragonMoves.js';
import { dragonVoice } from './dragonVoice.js';

it('every move of the dragon is heard as it winds up, and it never opens its mouth without a voice the bank has', () => {
  for (const move of Object.keys(DRAGON_MOVES)) {
    expect(dragonVoice({ type: 'windup', move }), move).not.toBeNull();
    for (const type of ['windup', 'strike', 'whiff', 'release', 'fall', 'launch']) {
      const voice = dragonVoice({ type, move });
      if (voice) expect(manifest.voices, `${type} ${move}`).toHaveProperty([voice[0]]);
    }
  }
  expect(dragonVoice({ type: 'fall' }), 'it falls without a cry').not.toBeNull();
  expect(dragonVoice({ type: 'summon', at: [] })).toBeNull();
});

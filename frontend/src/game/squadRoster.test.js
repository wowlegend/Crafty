import { describe, it, expect } from 'vitest';
import { rosterOf, liveSquad } from './squadRoster.js';

describe('a roster creature\'s victories', () => {
  it('rides on the roster where it has any, and nowhere else', () => {
    expect(rosterOf([{ type: 'scorchnewt', creatureWins: 4 }, { type: 'zombie' }, { type: 'coilet', creatureWins: 0 }]))
      .toEqual([{ type: 'scorchnewt', wins: 4 }, { type: 'zombie' }, { type: 'coilet' }]);
  });

  it('comes back from a save as a whole count, and a broken one as none', () => {
    expect(liveSquad([{ type: 'scorchnewt', wins: 7 }, { type: 'coilet', wins: -3 }, { type: 'coilet', wins: 2.5 }, { type: 'coilet', wins: '9' }]))
      .toEqual([{ type: 'scorchnewt', wins: 7 }, { type: 'coilet' }, { type: 'coilet' }, { type: 'coilet' }]);
  });
});

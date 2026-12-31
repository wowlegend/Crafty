import { it, expect } from 'vitest';
import { nametagFor } from '../../src/game/nametagData.ts';
import { SNARE_HP_FRAC } from '../../src/game/soulbind.ts';

const JADE = '#3DFFB0';
const tagOf = (mob, distance = 10) => nametagFor({ type: 'zombie', health: 60, maxHealth: 60, passive: false, ...mob }, distance);

it('a common monster wears a bar once it is hurt, and no name; one that is somebody wears both from the start', () => {
  expect(tagOf({})).toMatchObject({ visible: false, color: '#F2F2F2' });
  expect(tagOf({ health: 30 })).toMatchObject({ visible: true, text: '', showBar: true, hpFrac: 0.5 });
  expect(tagOf({ elite: 'champion' })).toMatchObject({ visible: true, text: expect.stringMatching(/./), showBar: true });
  expect(tagOf({ health: 30 }, 999).visible, 'too far away to read').toBe(false);
});

it('a villager wears their name, with the mark of what they do, and no bar', () => {
  expect(tagOf({ type: 'villager', passive: true, npcName: 'Bram the Trader' })).toMatchObject({ text: 'Bram the Trader', showBar: false });
  expect(tagOf({ type: 'villager', passive: true, npcName: 'Bram the Trader', glyph: '?' }).text).toMatch(/^\?\s+Bram the Trader$/);
});

it('jade is what is the player\'s, and what the snare can take now', () => {
  const at = (health) => tagOf({ health, maxHealth: 1000 }).color, weak = SNARE_HP_FRAC * 1000;
  expect([at(weak), at(weak + 1) === JADE, tagOf({ health: 50, isAlly: true }).color]).toEqual([JADE, false, JADE]);
});

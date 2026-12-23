import { expect, it } from 'vitest';
import { NIGHT_STRINGS } from '../night/nightStrings.js';
import { MENU_STRINGS } from './menuStrings.ts';
import { ZH_STRINGS } from './zhStrings.ts';

// A thing with two names in one language is two things to a player: the warning at the gate named a monster nobody meets.
it('Chinese calls a thing by one name wherever it is told', () => {
  const zh: Readonly<Record<string, string>> = { ...ZH_STRINGS, ...MENU_STRINGS['zh-CN'], ...NIGHT_STRINGS['zh-CN'] };
  expect(zh['notice.lightHearth']).toContain(zh['mob.zombie.one']);
  expect(zh['coach.brute']).toContain(zh['mob.moss_brute.one']);
  expect(zh['coach.husk']).toContain(zh['mob.zombie.one']);
  expect(zh['quest.pilgrim.lore']).toContain(zh['spine.dragon.title']);
  expect(zh['quest.champion.lore']).toContain(zh['spine.dragon.title']);
  expect(zh['ui.backpack']).toBe(zh['ui.inventory']);
  expect(zh['item.Mana Potion']).toContain(zh['hud.mana']);
});

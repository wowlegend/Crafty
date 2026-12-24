import { expect, it } from 'vitest';
import { NIGHT_STRINGS } from '../night/nightStrings.js';
import { STORY_STRINGS } from '../night/storyWords.ts';
import { WORDS as BELL } from '../missions/bell/words.ts';
import { WORDS as MIRROR } from '../missions/mirror/words.ts';
import { WORDS as TOWER } from '../missions/tower/words.ts';
import { WORDS as GIANT } from '../missions/giant/words.ts';
import { MENU_STRINGS } from './menuStrings.ts';
import { ZH_STRINGS } from './zhStrings.ts';

// A thing with two names in one language is two things to a player: the warning at the gate named a monster nobody meets.
it('Chinese calls a thing by one name wherever it is told', () => {
  const zh: Readonly<Record<string, string>> = { ...ZH_STRINGS, ...MENU_STRINGS['zh-CN'], ...NIGHT_STRINGS['zh-CN'], ...STORY_STRINGS['zh-CN'], ...BELL['zh-CN'], ...MIRROR['zh-CN'], ...TOWER['zh-CN'], ...GIANT['zh-CN'] };
  expect(zh['coach.brute']).toContain(zh['mob.moss_brute.one']);
  expect(zh['coach.husk']).toContain(zh['mob.zombie.one']);
  for (const line of ['worn', 'bag'] as const) expect(zh[`story.shield.${line}`]).toContain(zh['item.Wooden Shield']);
  for (const id of ['bell', 'mirror', 'tower', 'giant'] as const) expect(zh[`road.${id}`]).toContain(zh[`mission.${id}.title`]);
  expect(zh['ui.backpack']).toBe(zh['ui.inventory']);
  expect(zh['item.Mana Potion']).toContain(zh['hud.mana']);
});

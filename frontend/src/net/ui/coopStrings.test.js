import { describe, it, expect } from 'vitest';
import { STRINGS } from '../../i18n/strings.ts';
import { COUNTER_STRINGS } from '../../i18n/counterStrings.ts';
import { MENU_STRINGS } from '../../i18n/menuStrings.ts';
import { COOP_STRINGS } from './coopStrings.ts';

// The title opens this page before the bag's part of the game is here, and a line that only that part holds shows its key: "hero.privacy" was live for a day.
describe('the page of friends', () => {
  it('says nothing in words that are not there yet', () => {
    const boot = { ...STRINGS.en }, late = { ...MENU_STRINGS.en, ...COUNTER_STRINGS.en };
    const here = Object.entries(import.meta.glob('./*.tsx', { query: '?raw', import: 'default', eager: true })).filter(([file]) => !file.includes('.test.'));
    expect(here.length).toBeGreaterThan(8);
    const said = here.flatMap(([file, code]) => [...code.matchAll(/'([a-z]\w*(?:\.\w+)+)'/g)].map(([, key]) => `${file} ${key}`));
    expect(said.filter((line) => { const key = line.split(' ')[1]; return key in late && !(key in boot) && !(key in COOP_STRINGS.en); })).toEqual([]);
  });
});

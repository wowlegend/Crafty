import { describe, it, expect } from 'vitest';
import { spellLabelKey } from './spellPicker.js';
import { SPELL_TYPES } from '../game/spells.js';
import { STRINGS } from '../i18n/strings.js';

describe('spellPicker — labels resolve in BOTH locales', () => {
  it('every spell has a real i18n key, en and zh-CN', () => {
    // The roster says `fireball`/`iceball`; the string tables say `spell.fire`/`spell.ice`. That mismatch
    // is mapped explicitly, and this is the assertion that stops a new spell shipping a blank button.
    for (const id of Object.keys(SPELL_TYPES)) {
      const key = spellLabelKey(id);
      expect(STRINGS.en, `${id} -> ${key} (en)`).toHaveProperty(key);
      expect(STRINGS['zh-CN'], `${id} -> ${key} (zh-CN)`).toHaveProperty(key);
    }
  });

  it('maps the two ids that differ from their key, and passes the rest through', () => {
    expect(spellLabelKey('fireball')).toBe('spell.fire');
    expect(spellLabelKey('iceball')).toBe('spell.ice');
    expect(spellLabelKey('lightning')).toBe('spell.lightning');
    expect(spellLabelKey('arcane')).toBe('spell.arcane');
  });
});

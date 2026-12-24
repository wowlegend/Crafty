import { describe, it, expect } from 'vitest';
import { KEY_MAP } from '../../src/game/keyMap.js';
import { INTENT_KEYS } from '../../src/input/inputState.js';

describe('KEY_MAP — the binding single-source-of-truth (anti-drift)', () => {
  it('teaches the powers: the four elements, the Heart, the binding and the page they are chosen on', () => {
    expect(KEY_MAP.filter((r) => r.group === 'Aspects').map((r) => r.key)).toEqual(['1–4', 'F', 'R', 'X']);
    expect(KEY_MAP.find((r) => r.key === 'K')).toMatchObject({ code: 'KeyK', labelKey: 'controls.powers' });
    for (const r of KEY_MAP) if (r.verb) expect(INTENT_KEYS, `${r.key} verb "${r.verb}" must be a live intent`).toContain(r.verb);
  });

  it('every row a player is taught has a label key both dictionaries carry', async () => {
    const { STRINGS } = await import('../../src/i18n/strings.js');
    const taught = KEY_MAP.filter((r) => !r.panelHide);
    expect(taught.length, 'SETUP: no taught rows').toBeGreaterThan(15);
    for (const r of KEY_MAP) {
      expect(STRINGS.en[r.labelKey], `${r.key} has no English label key`).toBeTruthy();
      expect(STRINGS['zh-CN'][r.labelKey], `${r.key} has no zh-CN label`).toBeTruthy();
    }
  });
});

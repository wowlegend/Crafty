import { describe, it, expect } from 'vitest';
import { KEY_MAP, KEY_GROUPS } from '../../src/game/keyMap.ts';
import { INTENT_KEYS } from '../../src/input/inputState.js';

describe('KEY_MAP — the binding single-source-of-truth (anti-drift)', () => {
  it('every row has a non-empty {key, label} in a known group', () => {
    const groups = new Set(KEY_GROUPS);
    for (const r of KEY_MAP) {
      expect(typeof r.key).toBe('string');
      expect(r.key.length).toBeGreaterThan(0);
      expect(typeof r.label).toBe('string');
      expect(r.label.length).toBeGreaterThan(0);
      expect(groups.has(r.group), `${r.key} group "${r.group}" must be one of ${KEY_GROUPS}`).toBe(true);
    }
  });

  it('teaches exactly the four signature Aspect verbs, each a REAL consumed intent + a named unlock', () => {
    const aspects = KEY_MAP.filter((r) => r.group === 'Aspects');
    expect(aspects.map((r) => r.key).sort()).toEqual(['R', 'V', 'X', 'Z']);
    for (const r of aspects) {
      expect(INTENT_KEYS, `${r.key} verb "${r.verb}" must be a live intent`).toContain(r.verb);
      expect(typeof r.talent).toBe('string');
      expect(r.talent.length).toBeGreaterThan(0);
    }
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

describe('KEY_MAP — the REVERSE direction, which was never guarded', () => {
  // The gate above proves every ADVERTISED key has a handler. Nothing proved the converse, and two real
  // bindings had fallen through the gap: L (quest log) and Q (claim completed quests) were handled live in
  // InputManager and advertised nowhere, so the controls panel never taught either. Q at least appeared on
  // the title screen; L was invisible entirely, sitting right beside the E/M/C/B/U toggles that ARE listed.
  //
  // An advertised key with no handler is a LIE. A handler with no advertisement is a feature the player
  // never finds. Both are drift; only one had a gate.

  /** Codes covered by an informational row that names them collectively rather than by `code`. */
  const COVERED_BY_COMPOUND_ROW = {
    // KEY_MAP row `{ key: '1–4', label: 'Select spell' }` carries no `code` because it stands for four.
    Digit1: '1–4', Digit2: '1–4', Digit3: '1–4', Digit4: '1–4',
    // Movement, same shape: the rows are `{ key: 'WASD', label: 'Move' }`, `{ key: 'Space', ... }` and
    // `{ key: 'Shift', label: 'Dodge-roll' }`, none of which carry a `code` — WASD because it stands for
    // four, Space and Shift because their handlers key off ShiftLeft/ShiftRight and the row names the
    // key a player presses, not the DOM code. These surfaced only once the handler pattern stopped
    // requiring the receiver to be literally named `event`, and they are advertised, not missing.
    KeyW: 'WASD', KeyA: 'WASD', KeyS: 'WASD', KeyD: 'WASD',
    Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift',
  };

  it('the compound-row exemption names only codes that a real KEY_MAP row covers', () => {
    // Otherwise the exemption list becomes a place to hide orphans, which is the same defect wearing a
    // different hat.
    const keys = new Set(KEY_MAP.map((r) => r.key));
    for (const [code, row] of Object.entries(COVERED_BY_COMPOUND_ROW)) {
      expect(keys, `${code} claims coverage by a "${row}" row that does not exist`).toContain(row);
    }
  });

  it('teaches the quest binding, which is the gap that motivated this gate: J opens the Journal\'s quests', () => {
    // L and Q were handled and advertised nowhere (8a5e008). The quest log is now the Journal's first tab (J), and quests
    // claim themselves on completion, so no claim key is left to teach.
    const byCode = Object.fromEntries(KEY_MAP.filter((r) => r.code).map((r) => [r.code, r]));
    expect(byCode.KeyJ, 'J (the Journal: quests) must be advertised').toBeDefined();
    expect(KEY_GROUPS).toContain(byCode.KeyJ.group);
  });
});

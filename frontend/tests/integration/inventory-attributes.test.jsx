// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { Inventory, MagicSystem } from '../../src/ui/GamePanels.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { levelAttributes } from '../../src/game/progression.js';
import { getWeaponBaseDamage } from '../../src/game/equipment.js';
import { SPELL_TYPES } from '../../src/game/spells.js';
import { solveSpellDamage } from '../../src/utils/combat.js';
import { resolveCastBaseDamage, resolveCastManaCost } from '../../src/utils/spellCast.js';
import { pinSimRolls } from '../../src/game/simRandom.js';

// THE INVENTORY HAS NO ATTRIBUTE PANEL (DECISIONS 2026-10-28 W1-H item 6). Hand allocation is gone: the "+" buttons, the
// "points to spend" line and the Core Attributes block. The combat readout stays, and it is derived from the level, so
// reaching a level moves it with no click. This renders the real Inventory and reads the readout's melee line.
const g = () => useGameStore.getState();
const ORIGINAL = { level: g().level, equipment: g().equipment, activeSpell: g().activeSpell };

afterEach(() => {
  cleanup();
  pinSimRolls(null);
  useGameStore.setState({ ...ORIGINAL });
});

const expectedMelee = (level) => Math.round(getWeaponBaseDamage(null) + levelAttributes(level).strength * 1.5);

describe('the Inventory (jsdom): no allocation, a readout that follows the level', () => {
  it('renders no allocate button and no Core Attributes block', () => {
    render(<Inventory onClose={() => {}} />);
    expect(screen.getByTestId('inventory-modal'), 'SETUP: the Inventory did not render').toBeTruthy();
    for (const id of ['alloc-strength', 'alloc-agility', 'alloc-intellect']) expect(screen.queryByTestId(id), id).toBeNull();
    expect(screen.queryByText(/Core Attributes/i)).toBeNull();
    expect(screen.queryByText(/to spend/i)).toBeNull();
  });

  it('shows melee damage from the level\'s own strength, and an open Inventory moves when the level does', () => {
    useGameStore.setState({ level: 1, equipment: { head: null, chest: null, boots: null, weapon: null, offhand: null, relic: null } });
    render(<Inventory onClose={() => {}} />);
    const atOne = screen.getAllByText(/ DMG$/)[0].textContent;
    expect(atOne).toBe(`${expectedMelee(1)} DMG`);
    // The same mounted panel: a level reached while it is open re-renders it through its store subscription.
    act(() => { useGameStore.setState({ level: 10 }); });
    const atTen = screen.getAllByText(/ DMG$/)[0].textContent;
    expect(atTen, 'the open readout did not move with the level').toBe(`${expectedMelee(10)} DMG`);
    expect(expectedMelee(10)).toBeGreaterThan(expectedMelee(1));
  });
});

// What EnhancedMagicSystem's castSpell does with these same functions, at no crit.
const cast = (id) => {
  pinSimRolls(0.999);
  const { damage } = solveSpellDamage(g().getEffectiveAttributes(), resolveCastBaseDamage(g().getSpellStats, SPELL_TYPES[id], id), id);
  return { damage, mana: resolveCastManaCost(g().getSpellStats, id, 0) };
};

describe('the spell numbers are the cast\'s', () => {
  const CROWN = { head: 'Golden Crown', chest: null, boots: null, weapon: null, offhand: null, relic: null };
  for (const [level, equipment] of [[1, ORIGINAL.equipment], [2, ORIGINAL.equipment], [5, CROWN]]) {
    it(`at level ${level}: each row of the Spells tab, and the loaded spell on the character sheet`, () => {
      useGameStore.setState({ level, equipment });
      render(<MagicSystem onClose={() => {}} />);
      for (const id of Object.keys(SPELL_TYPES)) {
        const { damage, mana } = cast(id);
        expect(screen.getByTestId(`spell-row-${id}`).textContent, id).toContain(`${damage} DMG${mana} MP`);
      }
      cleanup();
      useGameStore.setState({ activeSpell: 'lightning' });
      render(<Inventory onClose={() => {}} />);
      expect(screen.getByTestId('stat-spell').textContent).toBe(`Lightning${cast('lightning').damage} DMG`);
    });
  }
});

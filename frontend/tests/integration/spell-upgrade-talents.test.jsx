// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SpellUpgradePanel } from '../../src/ui/panels/panelBundle.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// The Talents page itself, over the live store: a node is looked at, then taken with its one button; the store pays and the
// verb changes.
const g = () => useGameStore.getState();
const ORIGINAL = {
  talentPoints: g().talentPoints,
  unlockedTalents: g().unlockedTalents,
  maxHealth: g().maxHealth,
  maxMana: g().maxMana,
  playerHealth: g().playerHealth,
  mana: g().mana,
};
const seed = (talentPoints) =>
  useGameStore.setState({
    talentPoints,
    unlockedTalents: {},
  });

beforeEach(() => {
  seed(2);
});
afterEach(() => {
  cleanup();
  useGameStore.setState({ ...ORIGINAL });
});

const look = (id) => fireEvent.click(screen.getByTestId(`talent-node-${id}`));
const take = (id) => { look(id); fireEvent.click(screen.getByTestId(`talent-take-${id}`)); };

describe('SpellUpgradePanel spends talent points', () => {
  it('unlocking a root spends a point, ranks it up, and folds no stat', () => {
    render(<SpellUpgradePanel onClose={() => {}} />);
    const strBefore = g().getEffectiveAttributes().strength;

    take('wildheart_roar'); // wildheart_roar: the verb unlock, prereq null

    expect(g().unlockedTalents.wildheart_roar).toBe(1);
    expect(g().talentPoints).toBe(1);
    expect(g().getEffectiveAttributes().strength, 'a talent added a stat').toBe(strBefore);
  });

  it('a modifier can be taken only after its root, and taking it changes the verb', () => {
    render(<SpellUpgradePanel onClose={() => {}} />);
    const roarBefore = g().getVerbMods().roarSec;

    look('wildheart_endurance');
    expect(screen.queryByTestId('talent-take-wildheart_endurance'), 'a gated node offered its button before its root').toBeNull();
    take('wildheart_roar'); // satisfy the prereq
    take('wildheart_endurance');

    expect(g().unlockedTalents.wildheart_roar).toBe(1);
    expect(g().unlockedTalents.wildheart_endurance).toBe(1);
    expect(g().talentPoints).toBe(0); // both points spent
    expect(g().getVerbMods().roarSec, 'Primal Endurance did not lengthen the roar').toBe(roarBefore + 3);
  });

  it('with zero talent points the Take button is disabled and the click is a no-op', () => {
    seed(0);
    render(<SpellUpgradePanel onClose={() => {}} />);

    take('wildheart_roar');

    expect(g().unlockedTalents.wildheart_roar).toBeUndefined();
    expect(g().talentPoints).toBe(0);
  });
});

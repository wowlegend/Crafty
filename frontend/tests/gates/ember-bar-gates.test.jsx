// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { EmberBar } from '../../src/ui/EmberBar.jsx';
import { EMBER_MAX, GRAB_COST, IMBUE_COST, SNARE_COST, FUSE_COST, ROAR_COST } from '../../src/game/ember.js';

// ONE EMBER-GOLD BAR IN PLACE OF FOUR (DECISIONS 2026-10-28 W1-H item 5). The bar reads the store's one bank, live,
// and takes no room when it is empty.
//
// WHAT THIS DOES NOT CHECK: that the HUD's stat stack mounts it in place of the four retired bars (tests/e2e/ember.spec.js
// reads the live stack), or how the colour looks on a real screen.
//
// Mutation-Proof: see the commit trailer.

beforeEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
afterEach(() => {
  cleanup();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

describe('the ember bar', () => {
  it('shows the bank, labelled, in its own colour, and follows it live; an empty bar takes no room', () => {
    useGameStore.setState({ ember: 40 });
    render(<EmberBar />);
    const bar = screen.getByTestId('ember-bar');
    expect(bar.textContent, 'the bar does not read its value').toContain(`40/${EMBER_MAX}`);
    expect(bar.textContent, 'the bar is not labelled').toContain('Ember');
    const fill = bar.querySelector('[data-fill]');
    expect(fill.className, 'the bar is not ember-gold').toMatch(/\bbg-ember\b/);
    expect(fill.style.width).toBe('40%');
    act(() => useGameStore.getState().gainEmber(16));
    expect(screen.getByTestId('ember-bar').textContent, 'the bar did not follow a kill').toContain(`56/${EMBER_MAX}`);
    act(() => useGameStore.setState({ ember: 0 }));
    expect(screen.queryByTestId('ember-bar'), 'an empty bar is still drawn').toBeNull();
  });

  it('is drawn from the first ember: a bar holding 1 shows, 0 does not', () => {
    useGameStore.setState({ ember: 1 });
    render(<EmberBar />);
    expect(screen.queryByTestId('ember-bar'), 'a bar holding 1 ember is hidden').not.toBeNull();
    expect(screen.getByTestId('ember-bar').textContent).toContain(`1/${EMBER_MAX}`);
    act(() => useGameStore.setState({ ember: 0 }));
    expect(screen.queryByTestId('ember-bar'), 'an empty bar is still drawn').toBeNull();
  });

  it('is labelled in the player\'s language', () => {
    useGameStore.setState({ ember: 12, locale: 'zh-CN' });
    render(<EmberBar />);
    expect(screen.getByTestId('ember-bar').textContent).toContain('余烬');
  });

  // REVIEW:w2f:ember-bar-no-readiness. Where each mark sits on screen is hud-at-rest.spec.js's (jsdom has no layout).
  it('marks the price of each unlocked Aspect verb along the track, and lights the ones the bar pays for', () => {
    useGameStore.setState({ ember: 30, unlockedTalents: {} });
    render(<EmberBar />);
    expect(screen.getByTestId('ember-bar').querySelectorAll('[data-testid="ember-mark"]').length, 'a bar with no Aspect unlocked carries marks').toBe(0);
    act(() => useGameStore.setState({ unlockedTalents: { voidhand_grasp: 1, elemancer_imbue: 1, soulbind_snare: 1, wildheart_roar: 1 } }));
    const read = () => [...screen.getByTestId('ember-bar').querySelectorAll('[data-testid="ember-mark"]')]
      .map((el) => [Number(el.getAttribute('data-cost')), el.getAttribute('data-lit'), el.style.left, el.parentElement.contains(el.parentElement.querySelector('[data-fill]'))]);
    const at = (c) => `calc(${(c / EMBER_MAX) * 100}% - 1px)`;
    expect(read()).toEqual([[GRAB_COST, 'true', at(GRAB_COST), true], [IMBUE_COST, 'true', at(IMBUE_COST), true],
      [SNARE_COST, 'false', at(SNARE_COST), true], [FUSE_COST, 'false', at(FUSE_COST), true], [ROAR_COST, 'false', at(ROAR_COST), true]]);
    act(() => useGameStore.setState({ ember: EMBER_MAX }));
    expect(read().map((m) => m[1]), 'a full bar does not light every mark').toEqual(['true', 'true', 'true', 'true', 'true']);
    act(() => useGameStore.setState({ ember: SNARE_COST - 1 }));
    expect(read().map((m) => m[1]), 'a bar one short of the snare lights it').toEqual(['true', 'true', 'false', 'false', 'false']);
  });

  // REVIEW:w3a-pr-b:ember-marks-name-no-verb. The marks give each price a place, not a verb: each unlocked verb has a chip
  // with its key (the letter the touch Aspect ring shows), lit once the bar pays for that verb. Its size on screen is
  // hud-at-rest.spec.js's.
  it('names each unlocked verb by its key in a chip under the track, lit once the bar pays for it; none with nothing unlocked', () => {
    useGameStore.setState({ ember: 30, unlockedTalents: {} });
    render(<EmberBar />);
    expect(screen.queryByTestId('ember-verbs'), 'chips with no Aspect unlocked').toBeNull();
    act(() => useGameStore.setState({ unlockedTalents: { voidhand_grasp: 1, elemancer_imbue: 1, soulbind_snare: 1, wildheart_roar: 1 } }));
    const read = () => [...screen.getByTestId('ember-verbs').querySelectorAll('[data-testid="ember-verb"]')]
      .map((el) => [el.getAttribute('data-verb'), el.textContent, Number(el.getAttribute('data-cost')), el.getAttribute('data-lit')]);
    expect(read(), 'the chips: one per verb, its key, its price, lit when paid for').toEqual([
      ['grab', 'V', GRAB_COST, 'true'], ['imbue', 'Z', IMBUE_COST, 'true'], ['snare', 'X', SNARE_COST, 'false'], ['roar', 'R', ROAR_COST, 'false']]);
    act(() => useGameStore.setState({ ember: EMBER_MAX }));
    expect(read().map((c) => c[3]), 'a full bar does not light every chip').toEqual(['true', 'true', 'true', 'true']);
    act(() => useGameStore.setState({ unlockedTalents: { soulbind_snare: 1 } }));
    expect(read().map((c) => c[1]), 'only the unlocked verb has a chip').toEqual(['X']);
  });
});

// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore';
import { mergeStrings } from '../night/nightStrings.js';
import { RARITY_ORDER } from '../theme/tokens.js';
import { FISH, FLOTSAM } from './fish.js';
import { FISHING_STRINGS } from './strings.js';
import { CatchCard, FishingPrompt } from './hud.jsx';

mergeStrings(FISHING_STRINGS);
afterEach(cleanup);

describe('what fishing says', () => {
  it('names every catch, in both languages', () => {
    for (const table of Object.values(FISHING_STRINGS)) for (const c of [...FISH, ...FLOTSAM]) expect(table[`fish.${c.id}`], c.id).toBeTruthy();
  });
  it('draws a card for a catch of any rarity, with its cubes', () => {
    for (const rarity of RARITY_ORDER) {
      useGameStore.setState({ fishCard: { id: 'rosefin', rarity, cm: 41, coins: 9, first: true, record: false } });
      render(<CatchCard />);
      expect(screen.getByTestId('catch-card').textContent).toContain('Rosefin');
      expect(screen.getByTestId('catch-card').textContent).toContain('41 cm');
      cleanup();
    }
    useGameStore.setState({ fishCard: null });
  });
  it('the offer to cast is a button', () => {
    render(<FishingPrompt />);
    expect(screen.getByTestId('fishing-prompt').tagName).toBe('BUTTON');
  });
});

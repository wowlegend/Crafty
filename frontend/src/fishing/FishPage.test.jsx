// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useGameStore } from '../store/useGameStore.jsx';
import { installCreatures } from '../creatures/creatureChunk.ts';
import { FieldGuidePanel } from '../ui/FieldGuidePanel.jsx';

beforeAll(() => { installCreatures(useGameStore); });
afterEach(cleanup);

describe('the Journal shows what the player has caught', () => {
  it('a caught fish by name with its longest, the rest as shadows that say where to look', () => {
    useGameStore.setState({ fishBook: { rosefin: { n: 3, best: 44 } } });
    render(<FieldGuidePanel onClose={() => {}} />);
    fireEvent.click(screen.getByTestId('field-guide-fish'));
    expect(screen.getByTestId('fish-detail').textContent).toMatch(/Rosefin.*44 cm.*3/);
    expect(screen.getByTestId('fish-card-lanternperch').textContent).toBe('?');
    fireEvent.click(screen.getByTestId('fish-card-lanternperch'));
    expect(screen.getByTestId('fish-detail').textContent).toMatch(/night.*Not caught yet/);
    expect(screen.getByTestId('fish-count').textContent).toBe('1 of 13 caught');
    fireEvent.click(screen.getByTestId('field-guide-element-ice'));
    expect(screen.queryByTestId('fish-detail')).toBeNull();
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HeartPage, RuneChoice } from './HeartPage.tsx';
import { newBook } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { PowersPanel } from './PowersPanel.tsx';
import { ELEMENTS, PLACES, type PowersView } from './roster.ts';
import { POWER_STRINGS } from '../../i18n/powerStrings.ts';

afterEach(cleanup);

const view: PowersView = {
  elements: { fire: { open: true, level: 1 }, frost: { open: true, level: 2 }, storm: { open: false, level: 3 }, void: { open: false, level: 5 } },
  places: Object.fromEntries(PLACES.map((p) => [p, { open: p === 'spell' || p === 'heavy', level: 4, rune: p === 'spell' ? 'weave-spell' : null }])) as PowersView['places'],
  owned: { 'weave-spell': 1, 'steel-spell': 1, 'pull-heavy': 2 }, heart: 'beast', hearts: ['beast'],
};

describe('the powers page', () => {
  it('opens on the place that has a rune waiting and none in it, and one press puts it in', () => {
    const wear = vi.fn();
    render(<HeartPage view={view} acts={{ wear, wake: vi.fn() }} onClose={() => {}} />);
    fireEvent.click(screen.getByTestId('rune-pull-heavy'));
    expect(wear).toHaveBeenCalledWith('heavy', 'pull-heavy');
  });

  it('a press on the rune already in takes it out, and only the runes a player has can be pressed', () => {
    const wear = vi.fn();
    render(<HeartPage view={view} acts={{ wear, wake: vi.fn() }} onClose={() => {}} />);
    fireEvent.click(screen.getByTestId('powers-place-spell'));
    fireEvent.click(screen.getByTestId('rune-weave-spell'));
    expect(wear).toHaveBeenCalledWith('spell', null);
    expect(screen.queryByTestId('rune-wild-spell')).toBeNull();
  });

  it('says of every Heart how it is come by, the dragon\'s and the giant\'s too', () => {
    render(<HeartPage view={{ ...view, places: { ...view.places, heavy: { ...view.places.heavy, open: false } } }} acts={{ wear: vi.fn(), wake: vi.fn() }} onClose={() => {}} />);
    expect(screen.getByTestId('heart-beast')).toBeTruthy();
    for (const who of ['Shadow Dragon', 'giant']) expect(screen.getByText(`Won from the ${who}`)).toBeTruthy();
  });

  it('one of three is taken by the press on its card', () => {
    const take = vi.fn();
    render(<RuneChoice offer={['pull-heavy', 'steel-kill', 'many-blow']} view={view} onTake={take} onLater={() => {}} />);
    fireEvent.click(screen.getByTestId('choice-steel-kill'));
    expect(take).toHaveBeenCalledWith('steel-kill');
  });

  it('a choice can wait while the player looks at what they wear, and the same three are a press away', () => {
    const was = useGameStore.getState(), close = vi.fn();
    useGameStore.setState({ level: 20, runeBook: { ...newBook(), owed: ['spell', 'any'], offer: ['weave-spell', 'pull-spell', 'wild-spell'] } });
    render(<PowersPanel onClose={close} />);
    fireEvent.click(screen.getByTestId('choice-later'));
    expect([screen.queryByTestId('rune-choice'), close.mock.calls.length]).toEqual([null, 0]);
    fireEvent.click(screen.getByTestId('powers-heart'));
    fireEvent.click(screen.getByTestId('choice-back'));
    expect(screen.getByTestId('choice-weave-spell')).toBeTruthy();
    expect(useGameStore.getState().runeBook).toMatchObject({ owed: ['spell', 'any'], offer: ['weave-spell', 'pull-spell', 'wild-spell'] });
    useGameStore.setState({ level: was.level, runeBook: was.runeBook });
  });

  it('every element\'s name is in the page\'s own lines, not only in the creatures\', which come later', () => {
    for (const table of Object.values(POWER_STRINGS) as Record<string, string>[]) expect(ELEMENTS.filter((e) => !table[`element.${e}`])).toEqual([]);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HeartPage, RuneChoice } from './HeartPage.tsx';
import { newBook } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { PowersPanel } from './PowersPanel.tsx';
import { ELEMENTS, FAMILIES, HEARTS, PLACES, runeId, type PowersView } from './roster.ts';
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

  it('promises no Heart that nothing in the game gives', () => {
    render(<HeartPage view={{ ...view, places: { ...view.places, heavy: { ...view.places.heavy, open: false } } }} acts={{ wear: vi.fn(), wake: vi.fn() }} onClose={() => {}} />);
    expect(screen.getByTestId('heart-beast')).toBeTruthy();
    expect(screen.queryByText(POWER_STRINGS.en['heart.dragon.what'])).toBeNull();
    expect(screen.queryByText(POWER_STRINGS.en['heart.giant.what'])).toBeNull();
  });

  it('one of three is taken by the press on its card', () => {
    const take = vi.fn();
    render(<RuneChoice offer={['pull-heavy', 'steel-kill', 'many-blow']} owned={view.owned} onTake={take} onLater={() => {}} />);
    fireEvent.click(screen.getByTestId('choice-steel-kill'));
    expect(take).toHaveBeenCalledWith('steel-kill');
  });

  it('a choice can wait: a finger has a way out of it, and the same three are there the next time', () => {
    const was = useGameStore.getState(), close = vi.fn();
    useGameStore.setState({ level: 20, runeBook: { ...newBook(), owed: ['spell', 'any'], offer: ['weave-spell', 'pull-spell', 'wild-spell'] } });
    render(<PowersPanel onClose={close} />);
    fireEvent.click(screen.getByTestId('choice-later'));
    expect(close).toHaveBeenCalledOnce();
    expect(useGameStore.getState().runeBook).toMatchObject({ owed: ['spell', 'any'], offer: ['weave-spell', 'pull-spell', 'wild-spell'] });
    useGameStore.setState({ level: was.level, runeBook: was.runeBook });
  });

  it('every rune, Heart and element has its name and its line in both languages', () => {
    const keys = [...FAMILIES.flatMap((f) => PLACES.map((p) => `rune.${runeId(f, p)}`)), ...HEARTS.map((h) => `heart.${h}`)].flatMap((k) => [k, `${k}.what`])
      .concat(ELEMENTS.flatMap((e) => ['', '.quick', '.great', '.leaves'].map((k) => `element.${e}${k}`)));
    for (const table of Object.values(POWER_STRINGS) as Record<string, string>[]) expect(keys.filter((k) => !table[k])).toEqual([]);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { STARTING_BLADE } from '../game/startingBag.ts';
import type { ItemName } from '../data/items.ts';
import { madeFor, MET, metAs, metBy, mightOf, strangersMight } from './might.ts';
import type { Player } from '../net/players.ts';

const at = (patch: Partial<GameState>) => ({ ...useGameStore.getState(), ...patch }) as GameState;
const alone = [{ self: true }];

describe('how strong whoever is here is', () => {
  it('a first day is one, and a better blade more', () => {
    const { equipment } = useGameStore.getState();
    const first = mightOf(at({ equipment: { ...equipment, weapon: STARTING_BLADE } }), alone);
    expect(first.hit).toBeCloseTo(1, 1);
    expect(mightOf(at({ equipment: { ...equipment, weapon: 'Diamond Sword' } }), alone).hit).toBeGreaterThan(first.hit * 1.5);
  });

  it('a friend on their first day is not struck as their host would be', () => {
    const host = at({ maxHealth: 450 });
    expect(mightOf(host, alone).hold).toBeGreaterThan(2);
    expect(mightOf(host, [{ self: true }, { self: false, level: 1, weapon: null }]).hold).toBe(1);
    expect(mightOf(host, [{ self: true }, { self: false, level: 12, weapon: 'Diamond Sword' }]).hold).toBeGreaterThan(2);
    const hit = (plus?: number) => mightOf(host, [{ self: false, level: 12, weapon: 'Diamond Sword', plus }]).hit;
    expect(hit(10), 'and how much stronger theirs was made').toBeGreaterThan(hit() * 1.2);
  });
});

describe('what is out there stands still', () => {
  const { equipment } = useGameStore.getState(), here = [{ self: true }] as unknown as Player[];
  /** What `read` finds with the store as that hero: their stats are worked out from the store itself. */
  const as = <T,>(level: number, weapon: ItemName, read: (s: GameState) => T): T => {
    useGameStore.setState({ level, maxHealth: 150 + level * 20, equipment: { ...equipment, weapon } });
    return read(useGameStore.getState());
  };
  afterEach(() => useGameStore.setState(useGameStore.getInitialState(), true));
  it('past the first days nothing grows with whoever fights it', () => {
    const met = (s: GameState) => [metAs(s, alone), madeFor(s, here, { blows: 100, share: 0.2 }, 'x'), metBy(s, here)];
    expect(as(24, 'Everfrost', (s) => mightOf(s, alone)).hit).toBeGreaterThan(as(16, 'Diamond Sword', (s) => mightOf(s, alone)).hit * 1.3);
    expect(as(16, 'Diamond Sword', met)[0]).toEqual(MET);
    expect(as(24, 'Everfrost', met)).toEqual(as(16, 'Diamond Sword', met));
  });
  it('and somebody new is still met as they are', () => {
    const tough = (s: GameState) => metBy(s, here).tough;
    expect(as(1, STARTING_BLADE, tough)).toBeLessThan(as(8, 'Diamond Sword', tough));
  });
  it('the wild takes a step of the dark only where one says so', () => {
    const step = (n: number) => as(12, 'Diamond Sword', (s) => metBy({ ...s, dark: { step: n, open: 20, held: [] } }, here));
    expect(step(13)).toEqual(step(0));
    expect(step(14).tough).toBeGreaterThan(step(0).tough);
    expect(step(14).fierce).toBeGreaterThan(step(0).fierce);
  });
});

describe('how strong strangers are', () => {
  const at0 = { x: 0, z: 0 }, one = (level: number, x = 0, weapon: string | null = STARTING_BLADE) => ({ level, weapon, x, z: 0 });
  it('is what the middle one of them at the Hearth is, whatever one page says of itself', () => {
    const honest = strangersMight([one(2), one(2), one(3), one(2), one(1)], at0), withLiar = strangersMight([one(2), one(2), one(3), one(2), one(1), one(999, 0, 'Everfrost')], at0);
    expect(withLiar.hit / honest.hit).toBeLessThan(1.15);
    expect(strangersMight([one(1), one(20, 500)], at0)).toEqual(strangersMight([one(1)], at0));
    expect(strangersMight([one(999)], at0)).toEqual(strangersMight([one(30)], at0));
  });
});

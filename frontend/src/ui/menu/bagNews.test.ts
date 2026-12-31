import { beforeEach, expect, it } from 'vitest';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { BagKey } from '../../data/items.ts';
import { bagShut, inOrder, newInBag } from './bagNews.ts';

const s = () => useGameStore.getState();
beforeEach(() => { useGameStore.setState(useGameStore.getInitialState(), true); useGameStore.setState((o) => ({ worldLoadedAt: Math.random(), inventory: { ...o.inventory, blocks: { 'Iron Sword': 1 } } })); });

it('marks what came in since the bag was last shut, and not what was only taken off', () => {
  expect([...newInBag()], 'the first look').toEqual([]);
  s().equipItem('weapon', 'Iron Sword');
  bagShut();
  s().addToInventory('Weapon Crate', 2); s().unequipItem('weapon');
  expect([...newInBag()]).toEqual(['Weapon Crate']);
  bagShut();
  expect([...newInBag()]).toEqual([]);
  s().addToInventory('Bone', 1); bagShut(); s().addToInventory('Bone', 1); s().addToInventory('Weapon Crate', 1);
  expect([...newInBag()], 'one more of them').toEqual(['Weapon Crate']);
  useGameStore.setState({ worldLoadedAt: -1 });
  expect([...newInBag()], 'another world').toEqual([]);
});

it('keeps each thing where it lay, whatever was put on and taken off', () => {
  const order = (names: BagKey[]) => names.map((n) => [n, 1] as const).toSorted(inOrder).map(([n]) => n);
  expect(order(['Iron Helmet', 'Iron Chestplate', 'Everfrost'])).toEqual(order(['Everfrost', 'Iron Chestplate', 'Iron Helmet']));
});

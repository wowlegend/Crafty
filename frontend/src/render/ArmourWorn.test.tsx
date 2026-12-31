// @vitest-environment jsdom
// What a suit covers is left out of the hero only once its plates are in the picture: a first suit's program takes a card seconds to make.
import { act, renderHook } from '@testing-library/react';
import { BufferGeometry } from 'three';
import { expect, it, vi } from 'vitest';
import { BARE } from '../game/armour.ts';
import type { Dressed, Wearer } from './armour.ts';
import { useArmour } from './ArmourWorn.tsx';

const suit = (look: string) => ({ look, geometry: new BufferGeometry(), plates: [], shield: null, dispose: vi.fn() }) as unknown as Dressed;
const made = vi.hoisted(() => ({ next: null as unknown }));
vi.mock('./armour.ts', () => ({ dress: () => Promise.resolve(made.next) }));

it('the hero is whole until the plates are drawn, for a first suit and for the next', async () => {
  const hero = { id: 'warden', geometry: new BufferGeometry(), worn: null } as unknown as Wearer, first = suit('iiii'), second = suit('cccc');
  const { result, rerender } = renderHook(({ look }) => useArmour(hero, look), { initialProps: { look: BARE } });
  expect(result.current).toEqual({ worn: null, geometry: hero.geometry });
  for (const on of [first, second]) {
    made.next = on;
    rerender({ look: on.look });
    await act(async () => {});
    expect(result.current.worn).toBe(on);
    expect(result.current.geometry).toBe(hero.geometry);
    act(() => on.covers!());
    expect(result.current.geometry).toBe(on.geometry);
  }
  expect(first.dispose).toHaveBeenCalled();
  rerender({ look: BARE });
  expect(result.current).toEqual({ worn: null, geometry: hero.geometry });
});

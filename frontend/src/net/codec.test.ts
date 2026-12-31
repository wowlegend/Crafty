import { expect, it } from 'vitest';
import { decodeState, encodeState } from './codec.ts';

it.each([[15, 0, 2], [0, 2, 0], [9, 1, 1]])('a friend\'s blow %s, guard %s and rod %s share a byte and none reads as another', (step, guard, rod) => {
  const me = { id: 3, x: 1, y: 30, z: -4, yaw: 1, pitch: 0, flags: 1, health: 1, swings: 7, step, guard, rod, casts: 0, spell: 0, hurts: 0 };
  const heard = decodeState(encodeState({ seq: 1, time: 5, origin: me, players: [me], mobs: [] }))!.players[0]!;
  expect(heard).toMatchObject({ step, guard, rod, swings: 7 });
});

it('a place on the ship, the giant or the Isleback comes over as a place on that one', () => {
  for (const on of [undefined, 'giant', 'isle'] as const) {
    const me = { id: 3, x: 1, y: 170, z: -4, yaw: 1, pitch: 0, flags: 1, health: 1, swings: 0, step: 0, guard: 0, rod: 0, casts: 0, spell: 0, hurts: 0, deck: { x: -4, y: 11.5, z: 13, yaw: 0, on } };
    expect(decodeState(encodeState({ seq: 1, time: 5, origin: me, players: [me], mobs: [] }))!.players[0]!.deck).toEqual({ x: -4, y: 11.5, z: 13, yaw: 0, on });
  }
});

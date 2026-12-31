import { it, expect } from 'vitest';
import { SOULBIND_JADE, clearSnareState, consumeBindCeremony, fireBindCeremony, readSnareState, writeSnareState } from './snareChannel.js';

it('the light round a creature that joins is lit once, where it stood', () => {
  const at = { x: 1, y: 2, z: 3 };
  fireBindCeremony(at);
  at.x = 9;
  expect([consumeBindCeremony(), consumeBindCeremony()]).toEqual([{ x: 1, y: 2, z: 3, colour: SOULBIND_JADE }, null]);
  fireBindCeremony(at, '#ff0000');
  expect(consumeBindCeremony()?.colour, 'one that grows is lit in its own colour').toBe('#ff0000');
});

it('a binding let go leaves no thread and no progress for the next', () => {
  writeSnareState({ channeling: true, targetId: 4, progress: 0.9, from: { x: 0, y: 0, z: 0 }, to: { x: 1, y: 0, z: 0 } });
  clearSnareState();
  expect(readSnareState()).toMatchObject({ channeling: false, targetId: null, progress: 0 });
});

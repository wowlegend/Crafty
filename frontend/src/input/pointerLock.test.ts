import { expect, it, vi } from 'vitest';
import { notePress, requestGameLock } from './pointerLock.ts';

const asks = (press: object | null, state = {}) => {
  if (press) notePress(press as Event);
  const requestPointerLock = vi.fn();
  requestGameLock({ requestPointerLock, ...state });
  return requestPointerLock.mock.calls.length;
};

it('the mouse is asked for on the word of a mouse, a pen or a key, and never of a finger, nor while anything covers the game', () => {
  expect(asks(null), 'before any press').toBe(1);
  expect(asks({ pointerType: 'touch' })).toBe(0);
  expect(asks({ key: 'Enter' })).toBe(1);
  expect(asks({ pointerType: 'touch' })).toBe(0);
  expect(asks({ pointerType: 'pen' })).toBe(1);
  for (const up of [{ showForge: true }, { endingPending: true }, { graphicsLost: true }, { slotConflict: { id: 'w' } }, { isAlive: false }]) expect(asks(null, up), JSON.stringify(up)).toBe(0);
});

import { describe, it, expect, vi } from 'vitest';
import { requestGameLock, notePress } from './pointerLock.ts';

// A FINGER NEVER ASKS FOR THE LOCK (REVIEW:start-stall:touch-start-auto-lock). The latest press decides: after a touch
// press no path asks (the Start tap, App's world-ready auto-lock, a re-lock); after a mouse, a pen or a key every path
// asks as before. tests/e2e/touch-controls.spec.js counts the requests a real tap on Start makes.
//
// Mutation-Proof: K1 the touch refusal removed -> "after a touch press"; K2 a key keeps the last pointer's kind ->
// "a key after a touch press"; K3 every press refused -> "after a mouse"
const ask = () => {
  const requestPointerLock = vi.fn();
  requestGameLock({ requestPointerLock });
  return requestPointerLock.mock.calls.length;
};

describe('whether a press lets the game ask for the pointer lock', () => {
  it('after a touch press nothing asks', () => {
    notePress({ type: 'pointerdown', pointerType: 'touch' });
    expect(ask()).toBe(0);
  });
  it('after a mouse or a pen press it asks', () => {
    for (const pointerType of ['mouse', 'pen']) {
      notePress({ type: 'pointerdown', pointerType });
      expect(ask(), pointerType).toBe(1);
    }
  });
  it('a key after a touch press asks: a keyboard is at hand', () => {
    notePress({ type: 'pointerdown', pointerType: 'touch' });
    notePress({ type: 'keydown', key: 'Enter' });
    expect(ask()).toBe(1);
  });
  it('with no press yet it asks, as before', async () => {
    vi.resetModules();
    const fresh = await import('./pointerLock.ts');
    const requestPointerLock = vi.fn();
    fresh.requestGameLock({ requestPointerLock });
    expect(requestPointerLock).toHaveBeenCalledTimes(1);
  });
});

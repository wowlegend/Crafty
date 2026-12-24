// pointerLock.ts: the one way the game asks the browser for the mouse and gives it back. No iPhone or iPad has a Pointer Lock API: a bare
// document.exitPointerLock() throws there, and the lint bans it everywhere else.
import type { GameState } from '../store/gameState.ts';
import { blockingSurfaceUp } from './inputLive.ts';
import { setActive } from './inputState.ts';
import { padHeld } from './pad.ts';

/** Give the mouse back. It does not ask whether it is held: while a request is still pending the browser says no. */
export const releasePointerLock = () => (document as Partial<Document>).exitPointerLock?.();

// A finger never asks for the lock: it has no pointer to lock, and where the browser grants one all the same (Chrome on Android) every tap then lands at
// 0,0. So the latest press decides. An iPad's trackpad is a mouse.
let lastPressKind: string | null = null;

/** Whether the latest press was a finger's. */
export const byFinger = () => lastPressKind === 'touch';

/** Record the latest press: its pointerType, or null for a key. */
export function notePress(e?: Event & { pointerType?: unknown }) {
  lastPressKind = typeof e?.pointerType === 'string' && e.pointerType ? e.pointerType : null;
}
// Listening from the moment this file is here, so that a quick finger on Start is known before the lock is asked for.
if (typeof window !== 'undefined') for (const press of ['pointerdown', 'keydown']) window.addEventListener(press, notePress, { capture: true, passive: true });

/**
 * Ask for the mouse, through what the canvas has put in the store (GameScene.tsx). Never while a surface is up: under a lock every click goes to
 * the canvas, so the surface's own button could not be pressed. So `state` is the store's as it is after the caller's own writes.
 */
export function requestGameLock(state: Partial<GameState>) {
  if (blockingSurfaceUp(state)) return;
  if (padHeld()) { setActive(true); return; } // a controller has no pointer to lock, and no press of its own that the browser would grant one for
  if (lastPressKind === 'touch') return;
  state.requestPointerLock?.();
}

// pointerLock.ts — the one way the game asks the browser for the pointer and gives it back.
//
// iOS and iPadOS WebKit define no Pointer Lock API: document.exitPointerLock, document.pointerLockElement and
// Element.requestPointerLock are undefined in every iOS browser (MDN browser-compat-data: safari_ios version_added false;
// Chrome for Android has them from 144). A bare document.exitPointerLock() there throws a TypeError, and thrown from a
// React effect it takes the whole app to the root error boundary. The lint bans the bare calls everywhere else in src/.
import type { GameState } from '../store/gameState.ts';
import { blockingSurfaceUp } from './inputLive.ts';
import { setActive } from './inputState.ts';
import { padHeld } from './pad.ts';

/**
 * Give the pointer back, where the browser has a Pointer Lock API at all. It does not first ask whether the pointer is
 * locked: pointerLockElement is null while a lock request is still pending (MDN), so that check would skip the release
 * in exactly the window where a request is in flight.
 */
export function releasePointerLock(doc: Partial<Pick<Document, 'exitPointerLock'>> = document) {
  if (typeof doc.exitPointerLock === 'function') doc.exitPointerLock();
}

// A FINGER NEVER ASKS FOR THE LOCK (REVIEW:start-stall:touch-start-auto-lock; DECISIONS 2026-10-31 item 381). A touch
// player has no pointer to lock, and on a touch Chromium with the API (Chrome Android 144+) a lock asked while a Start
// tap's activation is still live is granted, after which a tap's pointerdown carries 0,0. So the latest press decides:
// a touch press asks for nothing; a mouse, a pen (an iPad's trackpad is a mouse) or a key asks as before.
let lastPressKind: string | null = null;

/** Whether the latest press was a finger's. */
export const byFinger = () => lastPressKind === 'touch';

/** Record the latest press: its pointerType, or null for a key. */
export function notePress(e?: Event & { pointerType?: unknown }) {
  lastPressKind = typeof e?.pointerType === 'string' && e.pointerType ? e.pointerType : null;
}
// Listening from the moment the code is here, in the capture phase, ahead of any handler that asks for the lock. From an
// effect in App it began after the title was on screen, so a quick finger on Start was never recorded and got the lock.
if (typeof window !== 'undefined') {
  const opts = { capture: true, passive: true };
  window.addEventListener('pointerdown', notePress, opts);
  window.addEventListener('keydown', notePress, opts);
}

/**
 * Ask for the pointer on the game canvas, through the requester GameScene installs in the store (it targets the canvas
 * and handles a refusal). With no requester GameScene is not mounted, there is no game canvas, and nothing else is
 * locked: a lock goes on the canvas (input-and-pointer-lock.md).
 *
 * Never while a surface is up (input/inputLive.js): under a lock every click goes to the canvas, so a lock taken with a
 * panel, the ending or the death screen still drawn leaves its control unclickable and the clicks editing the world behind
 * it. So `state` must be the store's state read after the caller's own writes (useGameStore.getState() at the call), not
 * a snapshot from before them.
 */
export function requestGameLock(state: Partial<GameState> | null | undefined) {
  if (blockingSurfaceUp(state)) return;
  if (padHeld()) { setActive(true); return; } // a controller has no pointer to lock, and no press of its own that the browser would grant one for
  if (lastPressKind === 'touch') return;
  if (typeof state?.requestPointerLock === 'function') state.requestPointerLock();
}

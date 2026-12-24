// denyToast.ts: tells the player why something was refused, once a second at most: a key held asks every frame.
import { deniedReason, type DenyKind } from '../game/deniedReason.ts';
import { useGameStore } from './useGameStore.jsx';

let lastAt = 0;

/** `ctx`: the block or the Aspect the line names. */
export function notifyDenied(kind: DenyKind, ctx?: string) {
  const now = performance.now();
  if (now - lastAt < 1000) return;
  lastAt = now;
  useGameStore.getState().addNotification?.(deniedReason(kind, ctx), 'warn');
}

// denyToast.ts — the throttled denial notifier (UX-legibility interleave, 2026-06-13).
// Wraps deniedReason's lines + the store's addNotification toast pipe. A single ~1s throttle
// prevents per-frame spam from the F-held cast path (player/keys.ts casts every frame F is held).
import { deniedReason, type DenyKind } from '../game/deniedReason.ts';
import { toFree } from '../world/common.ts';
import { useGameStore } from './useGameStore.jsx';

let _lastDeniedAt = -Infinity;

/** `ctx`: what the line names (game/deniedReason.ts). */
export function notifyDenied(kind: DenyKind, ctx?: string | number) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - _lastDeniedAt < 1000) return;
  _lastDeniedAt = now;
  const add = useGameStore.getState().addNotification;
  if (add) add(deniedReason(kind, ctx), 'warn');
}

/** The ground at (x, z) is everybody's: how far it is to some that is not. `digs`: for a pick. */
export function notifyCommon(x: number, z: number, digs: boolean) {
  const { go, m } = toFree(x, z, digs);
  notifyDenied(({ out: 'village', aside: 'village-way', both: 'village-both' } as const)[go], m);
}

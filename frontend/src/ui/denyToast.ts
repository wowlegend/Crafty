// denyToast.ts — the throttled, capture-safe denial notifier (UX-legibility interleave, 2026-06-13).
// Wraps deniedReason's lines + the store's addNotification toast pipe. A single ~1s throttle
// prevents per-frame spam from the F-held cast path (player/keys.ts casts every frame F is held). Capture
// guard: denial toasts NEVER fire in capture, so the visual baselines stay byte-identical (the toasts
// are the only net-new feedback on a path that does run during capture).
import { deniedReason, type DenyKind } from '../game/deniedReason.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { useGameStore } from '../store/useGameStore.jsx';

let _lastDeniedAt = 0;

/** `ctx`: the block or the Aspect the line names. */
export function notifyDenied(kind: DenyKind, ctx?: string) {
  if (isCaptureMode()) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - _lastDeniedAt < 1000) return;
  _lastDeniedAt = now;
  const add = useGameStore.getState().addNotification;
  if (add) add(deniedReason(kind, ctx), 'warn');
}

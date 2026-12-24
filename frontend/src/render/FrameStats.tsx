// FrameStats.tsx: the Settings "Show Stats" readout: frames drawn a second and the time between them, and under that the tier, the
// pixel ratio in force, the cap, the card's name and the graphics lost this session (render/glDiagnostics.ts writes the lines).
// It counts useFrame calls, one for each frame drawn: R3F's own before and after effects run on the empty turns of its loop too,
// and read double under the cap. The rate is also the element's `data-fps`, for a test to read without the words.
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { isTouchUIMode } from '../input/touchDevice.ts';
import { useGameStore } from '../store/useGameStore';
import { t } from '../i18n/i18n.ts';
import { trackedRenderer, contextLossCount, diagnosticsLines } from './glDiagnostics.js';

/** PURE: the readout for frames drawn at `times` (ms, ascending) inside a window ending at `now`. */
export function frameReadout(times: readonly number[], now: number, windowMs = 1000): { fps: number; ms: number | null } {
  const recent = times.filter((t) => now - t < windowMs); // strict: an inclusive edge counts a frame twice
  const fps = Math.round((recent.length * 1000) / windowMs);
  if (recent.length < 2) return { fps, ms: null };
  const ms = (recent[recent.length - 1] - recent[0]) / (recent.length - 1);
  return { fps, ms: Math.round(ms * 10) / 10 };
}

/** `capActive`: whether the frame cap is in force (GameScene's own `capActive`). */
export function FrameStats({ capActive }: { capActive: boolean }) {
  const gl = useThree((s) => s.gl);
  const state = useMemo<{ times: number[]; el: HTMLElement | null; shown: number }>(() => ({ times: [], el: null, shown: 0 }), []);
  useEffect(() => {
    const el = document.createElement('div');
    el.dataset.testid = 'frame-stats';
    // The top left is the health's wherever thumbs play (theme/hud.css), so there it stands half way down that side, clear of a notch.
    const thumbs = isTouchUIMode();
    Object.assign(el.style, {
      position: 'fixed', ...(thumbs ? { top: '50%', transform: 'translateY(-50%)', left: 'env(safe-area-inset-left, 0px)' } : { top: '0', left: '0' }), zIndex: '10000', pointerEvents: 'none',
      font: '11px/1.3 ui-monospace, monospace', color: '#ECECEF', background: 'rgba(8, 10, 14, 0.78)', padding: '4px 7px',
      // Four lines; the renderer string is long (ANGLE names the driver), so it wraps rather than leaves the screen.
      whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: thumbs ? '38vw' : 'calc(100vw - 16px)',
    });
    document.body.appendChild(el);
    state.el = el;
    return () => { el.remove(); state.el = null; };
  }, [state]);
  useFrame(() => {
    const now = performance.now();
    state.times.push(now);
    while (state.times.length && now - state.times[0] > 1000) state.times.shift();
    if (state.el && now - state.shown >= 250) {
      state.shown = now;
      const r = frameReadout(state.times, now);
      const s = useGameStore.getState();
      state.el.dataset.fps = String(r.fps);
      state.el.textContent = diagnosticsLines({
        fps: r.fps, ms: r.ms, tier: s.qualityTier, dpr: gl.getPixelRatio(), renderer: trackedRenderer(),
        losses: contextLossCount(), capActive: !!capActive, capFps: s.frameCap,
      }, t as Parameters<typeof diagnosticsLines>[1]).join('\n');
    }
  });
  return null;
}

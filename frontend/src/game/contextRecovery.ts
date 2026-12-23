// contextRecovery — the way back from a lost WebGL context (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md,
// item e; masterpiece 0f).
//
// iOS Safari drops a WebGL context under memory pressure, and browsers drop one after a GPU reset. GameScene marked the
// store's isWebGLContextLost and nothing read it: the player was left with a black canvas under a live HUD, mobs still
// swinging, and no way back but a reload they had to think of themselves — losing whatever the debounced autosave had
// not written yet. A restored context is not reliable either (every GPU resource is gone, and three re-creates them
// lazily, if the context comes back at all), so the recovery is a reload: save first, then reload INTO THE SAME WORLD,
// which is a world switch to the world the tab holds (game/worldBoot.js).
import type { GameState } from '../store/gameState.ts';
import { markShadowWorldChanged } from '../render/shadowSchedule.js';
import { comingBack } from '../render/letGo.ts';
import { noteGraphicsLost } from '../render/quality.js';
import { switchWorld, tabNote } from './worldBoot.js';

/** What the recovery reads of three's renderer. */
interface Renderer { info: { render: { frame?: number; calls: number } }; isWebGPURenderer?: boolean }
type NextFrame = (fn: () => void) => void;

/**
 * GameScene's `webglcontextlost` handler, after preventDefault: mark the loss, and release a locked pointer. The panel is
 * the only way back, and a desktop player whose pointer is locked cannot click it (review 2026-10-27, steady-cool LOW 5).
 * Touch has no lock. The unlock opens the pause panel underneath (App); the context-loss panel sits above it (z-modal).
 */
export function onContextLost({ setLost, doc = document }: { setLost(lost: boolean): void; doc?: Pick<Document, 'pointerLockElement' | 'exitPointerLock'> }) {
  setLost(true);
  if (doc.pointerLockElement && typeof doc.exitPointerLock === 'function') doc.exitPointerLock();
}

/**
 * GameScene's `webglcontextrestored` handler. three re-creates its GPU state on the same event, and the sun's shadow map
 * comes back EMPTY: it renders on demand (render/shadowSchedule.js), so with a still camera and nothing moving nothing
 * asked for one and the world stood unshadowed (review 2026-10-27, steady-cool LOW 6). Ask for one, then clear the loss
 * once three has drawn (whenDrawnAgain). A WebGPURenderer never draws after a loss, so for one the loss stays. Returns what
 * cancels the wait for a frame.
 */
export function onContextRestored(gl: Renderer, { setLost, raf }: { setLost(lost: boolean): void; raf?: NextFrame }): () => void {
  // three r187's WebGPURenderer marks its device lost on the first loss (Renderer._onDeviceLost) and skips every render
  // after it, restore or not: nothing will draw again, so the loss stays up and the panel's reload is the way back.
  if (gl?.isWebGPURenderer) return () => {};
  markShadowWorldChanged();
  return whenDrawnAgain(gl, () => setLost(false), raf);
}

/** Losses this close together are a device that can't hold the game: it goes the long way, and comes back lighter. */
const AGAIN_MS = 60_000;
let backAt = -Infinity;
/** Counts the losses, so that one which comes while the last is being put right takes over from it. */
let losses = 0, opening = false;
/** Frames drawn before the world shows again, or the time after the first on a slow machine: the clouds take twelve. */
const SETTLE_FRAMES = 14, SETTLE_MS = 2500;

/**
 * GameScene's answer to a lost WebGPU device. The world stops where it is, `reopen` gives the renderer a new device, and it
 * goes on from there a tier lighter; nobody has to press anything. When no device is to be had, or it goes again at once,
 * the panel offers the way back that a lost WebGL context has.
 */
export async function onDeviceLost({ gl, reopen, getState, doc = document, now = () => performance.now(), raf }: {
  gl: Renderer; reopen: () => Promise<boolean>; getState: () => Pick<GameState, 'setGraphicsReturning' | 'setIsWebGLContextLost' | 'setQualityTier' | 'qualityTier'>;
  doc?: Pick<Document, 'pointerLockElement' | 'exitPointerLock'>; now?: () => number; raf?: NextFrame;
}): Promise<boolean> {
  const { setGraphicsReturning, setIsWebGLContextLost: setLost, setQualityTier, qualityTier } = getState();
  setLost(true);
  const mine = ++losses;
  const again = opening || now() - backAt < AGAIN_MS;
  if (!again) {
    setGraphicsReturning(true);
    noteGraphicsLost(qualityTier);
    opening = true;
    const opened = await reopen().catch(() => false);
    opening = false;
    if (mine !== losses) return false;
    if (opened) {
      backAt = now();
      if (qualityTier !== 'low') setQualityTier(qualityTier === 'high' ? 'med' : 'low');
      markShadowWorldChanged();
      await new Promise<void>((done) => {
        let left = SETTLE_FRAMES, from = Infinity;
        const next = () => {
          left -= 1;
          from = Math.min(from, now());
          if ((left > 0 || comingBack()) && now() - from < SETTLE_MS) whenDrawnAgain(gl, next, raf); else done();
        };
        whenDrawnAgain(gl, next, raf);
      });
      if (mine !== losses) return false;
      setGraphicsReturning(false);
      setLost(false);
      return true;
    }
  }
  setGraphicsReturning(false);
  onContextLost({ setLost, doc });
  return false;
}

/**
 * Save the world in play, leave the note naming the world this tab holds, then reload (game/worldBoot.js switchWorld). The
 * world in play is saved first, so the reload resumes it where it stood. Before Start nothing is saved (a save there
 * minted a slot from the title's untouched state, review 2026-10-27, steady-cool LOW 5), and the note still brings the
 * tab back to what its title showed: its loaded world, or a fresh one. A refused note still reloads, since the lost
 * context leaves nothing to stay in, as a plain visit: that continues the newest world earned in or named, which is the
 * world just saved unless it is an empty placeholder, and then an older world that holds something (worldBoot.js
 * latestOwnedWorld). The graphics come back a step lighter than what was lost. Returns the world id the note names.
 */
export function recoverFromContextLoss({ getState, storage, reload }: { getState: () => GameState; storage: Storage | null; reload: () => void }): string | null {
  noteGraphicsLost(getState().qualityTier);
  return switchWorld(tabNote, { getState, storage, reload, orPlainVisit: true })?.world || null;
}

/**
 * After a context RESTORE: call `onDrawn` once three has rendered since (review 2026-10-27, steady-cool MED 3). Until then
 * the restore is the browser's word, not a frame on screen, and the panel should stay up as the way back. three's own
 * restore handler re-creates `gl.info` (a fresh frame counter at 0), so the test holds whichever listener ran first: a new
 * info object counts from 0, the same one from the frame it was at. Returns what cancels it; `raf` is a seam for the gate.
 */
export function whenDrawnAgain(gl: Renderer, onDrawn: () => void, raf: NextFrame = (fn) => requestAnimationFrame(fn)): () => void {
  const info0 = gl.info;
  // WebGPURenderer counts its renders, and no frames.
  const drawn = ({ render }: Renderer['info']) => render.frame ?? render.calls;
  const f0 = drawn(info0);
  let live = true;
  const check = () => {
    if (!live) return;
    if (drawn(gl.info) > (gl.info === info0 ? f0 : 0)) {
      live = false;
      onDrawn();
    } else {
      raf(check);
    }
  };
  raf(check);
  return () => { live = false; };
}

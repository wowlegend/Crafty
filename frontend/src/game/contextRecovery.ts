// contextRecovery.ts: the way back when the browser takes the graphics away, as iOS Safari does under memory pressure and any browser may after
// its graphics driver restarts. The world stops where it is and goes on by itself on a new device (onDeviceLost). Where none is to be
// had, the player would be left with a black canvas under a live HUD and monsters still swinging, so the panel offers a tap that saves,
// then opens the page again INTO THE SAME WORLD (game/worldBoot.ts).
import type { GameState } from '../store/gameState.ts';
import { markShadowWorldChanged } from '../render/shadowSchedule.js';
import { comingBack } from '../render/letGo.ts';
import { noteGraphicsLost } from '../render/quality.js';
import { allNew, isAllNew } from '../utils/turns.ts';
import { switchWorld, tabNote } from './worldBoot.js';

/** What the recovery reads of three's renderer. */
interface Renderer { info: { render: { calls: number } } }
type NextFrame = (fn: () => void) => void;

/** The panel is the only way back, and a desktop player whose pointer is locked cannot click it: mark the loss, and let the pointer go.
 *  The unlock opens the pause panel underneath (App); the panel sits above it (z-modal). */
function offerTheWayBack(setLost: (lost: boolean) => void, doc: Pick<Document, 'pointerLockElement' | 'exitPointerLock'>) {
  setLost(true);
  if (doc.pointerLockElement && typeof doc.exitPointerLock === 'function') doc.exitPointerLock();
}

/** Lost again while its picture still comes, or so soon after, it is a device that can't hold the game: it goes the long way, and comes back lighter. */
const AGAIN_MS = 60_000;
let backAt = -Infinity;
/** Counts the losses, so that one which comes while the last is being put right takes over from it. */
let losses = 0, opening: Promise<boolean> | null = null;
/** One went in front of the player, and the game has not come back lighter for it yet. */
let tooHeavy = false;
/** Frames drawn before the world shows again, or the time after the first on a slow machine: the clouds take twelve. */
const SETTLE_FRAMES = 14, SETTLE_MS = 2500;
/** The longest the picture waits for its programs: what has none by then joins it later, as anything new does. */
const PROGRAMS_MS = 20_000;

/**
 * GameScene's answer to lost graphics. The world stops where it is, `reopen` gives the renderer a new device, and it
 * goes on from there a tier lighter; nobody has to press anything. When no device is to be had, or it goes again at once,
 * the panel offers the way back. A phone also takes it from any page that is put `away`, whatever the game asks of it: then nothing gets lighter, however
 * often the player looks at another app.
 */
export async function onDeviceLost({ gl, away = false, reopen, getState, doc = document, now = () => performance.now(), raf }: {
  gl: Renderer; away?: boolean; reopen: () => Promise<boolean>; getState: () => Pick<GameState, 'setGraphicsReturning' | 'setGraphicsLost' | 'setQualityTier' | 'qualityTier'>;
  doc?: Pick<Document, 'pointerLockElement' | 'exitPointerLock'>; now?: () => number; raf?: NextFrame;
}): Promise<boolean> {
  const { setGraphicsReturning, setGraphicsLost: setLost, setQualityTier, qualityTier } = getState();
  setLost(true);
  const mine = ++losses, last = opening;
  const again = !away && (!!last || now() - backAt < AGAIN_MS);
  if (!away) {
    tooHeavy = true;
    noteGraphicsLost(qualityTier);
  }
  if (!again) {
    setGraphicsReturning(true);
    const opens = opening = (last ? last.then(reopen) : reopen()).catch(() => false); // one at a time: both work on the one renderer
    const opened = await opens;
    if (opening === opens) opening = null;
    if (mine !== losses) return false;
    if (opened) {
      const heavy = tooHeavy;
      if (heavy) {
        tooHeavy = false;
        backAt = now();
        if (qualityTier !== 'low') setQualityTier(qualityTier === 'high' ? 'med' : 'low');
      }
      markShadowWorldChanged();
      await new Promise<void>((done) => {
        let left = SETTLE_FRAMES, from = Infinity, first = Infinity;
        const next = () => {
          const at = now();
          first = Math.min(first, at);
          if (isAllNew() && at - first < PROGRAMS_MS) from = at;
          else { allNew(false); left -= 1; from = Math.min(from, at); }
          if ((left > 0 || comingBack()) && at - from < SETTLE_MS) whenDrawnAgain(gl, next, raf); else done();
        };
        whenDrawnAgain(gl, next, raf);
      });
      if (mine !== losses) return false;
      if (heavy) backAt = now();
      setGraphicsReturning(false);
      setLost(false);
      return true;
    }
  }
  tooHeavy = false; // the next page knows of it
  setGraphicsReturning(false);
  offerTheWayBack(setLost, doc);
  return false;
}

/**
 * Save the world in play, leave the note naming the world this tab holds, then reload (game/worldBoot.js switchWorld). The
 * world in play is saved first, so the reload resumes it where it stood. Before Start nothing is saved (a save there
 * minted a slot from the title's untouched state, review 2026-10-27, steady-cool LOW 5), and the note still brings the
 * tab back to what its title showed: its loaded world, or a fresh one. A refused note still reloads, since the lost
 * context leaves nothing to stay in, as a plain visit: that continues the newest world earned in or named, which is the
 * world just saved unless it is an empty placeholder, and then an older world that holds something (worldBoot.js
 * latestOwnedWorld). The graphics come back a step lighter than what was lost in front of the player (onDeviceLost). Returns the world id the note names.
 */
export function recoverFromContextLoss({ getState, storage, reload }: { getState: () => GameState; storage: Storage | null; reload: () => void }): string | null {
  return switchWorld(tabNote, { getState, storage, reload, orPlainVisit: true })?.world || null;
}

/** Calls `onDrawn` once three has drawn since: until then a new device is the browser's word, not a frame on screen. Returns what cancels it;
 *  `raf` is a seam for the gate. */
export function whenDrawnAgain(gl: Renderer, onDrawn: () => void, raf: NextFrame = (fn) => requestAnimationFrame(fn)): () => void {
  const from = gl.info.render.calls;
  let live = true;
  const check = () => {
    if (!live) return;
    if (gl.info.render.calls > from) {
      live = false;
      onDrawn();
    } else {
      raf(check);
    }
  };
  raf(check);
  return () => { live = false; };
}

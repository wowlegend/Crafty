// padSilence.ts: a browser lets sound begin only in a press it counts itself, and not every browser counts a controller's. Whoever plays by
// one alone there would hear nothing the whole evening, so they are told, once, how to wake it.
import { padHeld } from '../input/pad.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** How long the sound may still sleep in play with a controller in hand before it is said, ms: past the first cut to the world. */
const SILENT_MS = 3000;
const LOOK_MS = 1000;

/** Watches the context `getCtx()` returns until it has run once, or the player has been told. Returns what ends it. */
export function tellSilentPad(getCtx: () => AudioContext | null | undefined): () => void {
  let silent = 0;
  const id = setInterval(() => {
    if (getCtx()?.state === 'running') { clearInterval(id); return; }
    const s = useGameStore.getState(), wanted = !s.masterMuted && (s.sfxVolume > 0 || s.musicVolume > 0);
    silent = padHeld() && s.gameStarted && s.addNotification && wanted && getCtx() ? silent + LOOK_MS : 0;
    if (silent < SILENT_MS) return;
    clearInterval(id);
    s.addNotification!('notice.padSilent', 'info');
  }, LOOK_MS);
  return () => clearInterval(id);
}

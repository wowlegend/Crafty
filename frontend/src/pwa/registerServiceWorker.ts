import { shown } from '../utils/turns.ts';

// Registers /sw.js (src/pwa/sw.js), which keeps the game playable offline. Only in the shipped game, and once the world has shown:
// installing copies every file of the build, and until then the line is the world's. A failure costs nothing. Only for who has been
// here before: most who open a game once do not come back, and the copy is two thirds of the files a first visit asks for.
const FIRST_MS = 30_000;
const BEEN = 'crafty_been';

/** Whether this browser opened the game before; from now on it has. One that keeps nothing never has. */
export function beenHere(): boolean {
  try {
    if (localStorage.getItem(BEEN)) return true;
    localStorage.setItem(BEEN, '1');
  } catch { /* nothing is kept here, a copy neither */ }
  return false;
}

export async function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!beenHere()) return;
  await shown();
  await new Promise((go) => { setTimeout(go, FIRST_MS); });
  await navigator.serviceWorker.register('/sw.js').catch(() => {});
}

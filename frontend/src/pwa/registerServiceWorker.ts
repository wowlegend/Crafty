import { shown } from '../utils/turns.ts';

// Registers /sw.js (src/pwa/sw.js), which keeps the game playable offline once it has loaded online. Production only:
// the dev server serves modules from source and has no /sw.js, which only a build emits (vite.config.js). index.jsx calls it
// once the world has shown and its first half minute is over: installing copies every file of the build, and till then the line and the disk are the
// world's, whose people and houses are still on their way. A failed registration is not reported: the game runs the same without it, online.
const FIRST_MS = 30_000;
export async function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  await shown();
  await new Promise((go) => { setTimeout(go, FIRST_MS); });
  await navigator.serviceWorker.register('/sw.js').catch(() => {});
}

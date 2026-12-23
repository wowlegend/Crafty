// Registers /sw.js (src/pwa/sw.js), which keeps the game playable offline once it has loaded online. Production only:
// the dev server serves modules from source and has no /sw.js, which only a build emits (vite.config.js). index.jsx calls it
// once the world is built: installing copies every file of the build, and before that the line and the disk are the
// world's. A failed registration is not reported: the game runs the same without it, online.
export async function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js').catch(() => {});
}

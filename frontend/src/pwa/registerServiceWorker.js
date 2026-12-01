// Registers /sw.js (src/pwa/sw.js), which keeps the game playable offline once it has loaded online. Production only:
// the dev server serves modules from source and has no /sw.js, which only a build emits (vite.config.js). It registers
// after the page's load event so its downloads never compete with the boot's. A failed registration is not reported:
// the game runs the same without it, online.
export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

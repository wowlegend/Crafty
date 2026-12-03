// WHICH RENDERER THE SUITE'S PAGES ARE OPENED UNDER. Unset, the game's own WebGLRenderer, as a player gets it.
// E2E_RENDERER=webgpu opens every game page with `?renderer=webgpu` (src/render/rendererBackend.js), so the whole suite
// runs under three's WebGPURenderer: step 4 of docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md, run by
// .github/workflows/webgpu-e2e.yml. CI's Chromium has no GPU, so there the renderer draws on its own WebGL 2 backend,
// the path a browser without WebGPU takes.

const BASE = 'http://e2e.invalid';
const GAME_PATHS = new Set(['/', '/index.html']);

/** The renderer the environment asks for: 'webgpu' for exactly E2E_RENDERER=webgpu, else null. */
export function rendererFromEnv(env = process.env) {
  return env.E2E_RENDERER === 'webgpu' ? 'webgpu' : null;
}

/** PURE. `url` with `renderer=<renderer>` in its query when it opens the game page and a renderer is asked for; any
 *  other address, a probe page under tests/ say, is returned as it was. A relative address stays relative. */
export function withRenderer(url, renderer) {
  if (!renderer || typeof url !== 'string') return url;
  let u;
  try {
    u = new URL(url, BASE);
  } catch {
    return url;
  }
  if (!/^https?:$/.test(u.protocol) || !GAME_PATHS.has(u.pathname)) return url;
  u.searchParams.set('renderer', renderer); // a set, so an address that has the flag is not given it twice
  const out = u.toString();
  return url.startsWith('/') ? out.slice(BASE.length) : out;
}

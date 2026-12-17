// WHICH RENDERER THE SUITE'S PAGES ARE OPENED UNDER. A player's page picks for itself (src/render/rendererBackend.js:
// WebGPU where the browser gives a hardware adapter, WebGL elsewhere), so the suite names its renderer rather than
// leaving it to whatever the runner's browser offers. Unset, every game page opens with `?renderer=webgl`: the game's
// WebGLRenderer, the path every browser without a WebGPU adapter takes, and `ci ok`'s. E2E_RENDERER=webgpu opens them
// with `?renderer=webgpu`, three's WebGPURenderer (.github/workflows/webgpu-e2e.yml); CI's Chromium has no GPU, so there
// it draws on its own WebGL 2 backend. E2E_RENDERER=default adds nothing, so the page picks as a player's does.

const BASE = 'http://e2e.invalid';
const GAME_PATHS = new Set(['/', '/index.html']);

/** The renderer the environment asks for: 'webgpu' for exactly E2E_RENDERER=webgpu, null (the page's own pick) for
 *  exactly E2E_RENDERER=default, else 'webgl'. */
export function rendererFromEnv(env = process.env) {
  if (env.E2E_RENDERER === 'webgpu') return 'webgpu';
  if (env.E2E_RENDERER === 'default') return null;
  return 'webgl';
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

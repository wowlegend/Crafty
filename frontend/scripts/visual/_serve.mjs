// _serve.mjs — shared vite + browser lifecycle for the visual probe scripts (the hygiene rule in .claude/rules/gates-and-probes.md).
//
// A tool that spawns `npx vite` and calls `server.kill()` reaps the npx WRAPPER and orphans the forked vite child, which
// keeps the port; one that closes its browser only on the happy path leaks headless Chromium on a throw. So:
//   - spawn vite DETACHED (its own process group) so shutdown() can SIGKILL the WHOLE group.
//   - shutdown() closes the browser under an 8s timeout (cleared on settle) + force-kills its process — a
//     GPU-context-lost / crashed headless Chrome leaves close() hanging on an unanswered CDP command forever.
//
// Usage:
//   import { serveVite } from './_serve.mjs';
//   const { url, waitReady, shutdown } = serveVite(PORT);
//   let browser = null, code = 0;
//   try { await waitReady(); browser = await chromium.launch(...); /* probe */ }
//   catch (e) { console.error(e); code = 1; }
//   finally { await shutdown(browser); }
//   process.exit(code);
import { spawn } from 'node:child_process';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * PURE. The argv for one managed vite process.
 *
 * `--no-open` on BOTH branches: vite.config.js has `server: { open: true }` for the human dev server and `vite preview`
 * inherits it, so without the flag a tool opened the developer's own browser on a tab that outlived the server.
 *
 * `--bypass-lock`: Vite 8.4 refuses a second server for the same project and tells a live one by its PID. A server killed
 * here in a container stays a zombie, so its PID still answers and every second run died at start; and two tools may run
 * side by side, each on its own port (--strictPort is what keeps them apart).
 */
export function viteArgv(port, preview = false, outDir = null) {
  const base = preview ? ['vite', 'preview'] : ['vite'];
  // `outDir` (preview only): serve a build kept elsewhere than build/ (lookbook.mjs --build-dir, play-perf's base).
  const out = preview && outDir ? ['--outDir', String(outDir)] : [];
  return [...base, '--port', String(port), '--strictPort', '--no-open', '--bypass-lock', ...out];
}

/**
 * Spawn `vite` on `port` in its OWN process group.
 * @param {number} port
 * @param {{cwd?: string, preview?: boolean, outDir?: string|null}} [opts]
 * @returns {{ server: import('node:child_process').ChildProcess, url: string,
 *            waitReady: (tries?: number) => Promise<void>, shutdown: (browser?: any) => Promise<void> }}
 */
export function serveVite(port, { cwd, preview = false, outDir = null } = {}) {
  const url = `http://localhost:${port}`;
  // `preview: true` serves the BUILT bundle from build/ instead of the dev server. Same lifecycle, same
  // process-group kill — the whole point of this helper is that there is one correct way to do that, and
  // a fourth hand-rolled spawn would be a fourth chance to orphan vite on the port.
  const server = spawn('npx', viteArgv(port, preview, outDir), { cwd: cwd || process.cwd(), stdio: 'ignore', detached: true });

  const waitReady = async (tries = 60) => {
    for (let i = 0; i < tries; i++) {
      try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
      await delay(250);
    }
    throw new Error(`vite did not start on ${port}`);
  };

  // kill the whole vite process GROUP (npx wrapper + forked child); fall back to a plain kill. Synchronous, so it can
  // run inside a process 'exit' listener.
  const killGroup = () => {
    try { process.kill(-server.pid, 'SIGKILL'); } catch { try { server.kill('SIGKILL'); } catch { /* already gone */ } }
  };
  // THE EXIT BACKSTOP. shutdown() runs only if the caller gets to it, and a process can end without that: Playwright's own
  // SIGINT handler calls process.exit(130) while a browser is open. node runs 'exit' listeners on every process.exit and
  // on an uncaught throw, so the group dies with its owner on all of those. It cannot cover a signal no listener handles:
  // a tool that wants Ctrl-C to clean up still installs one.
  process.on('exit', killGroup);

  const shutdown = async (browser) => {
    if (browser) {
      // race close() against a timeout (cleared on settle so no timer lingers), then force-kill the browser.
      await new Promise((res) => {
        const t = setTimeout(res, 8000);
        browser.close().then(() => { clearTimeout(t); res(); }).catch(() => { clearTimeout(t); res(); });
      });
      try { const p = browser.process && browser.process(); if (p && !p.killed) p.kill('SIGKILL'); } catch { /* already gone */ }
    }
    killGroup();
    process.off('exit', killGroup);
  };

  return { server, url, waitReady, shutdown };
}

/**
 * ONE PORT PER TOOL, given out here: each binds with `--strictPort`, so two that share a number do not queue, the second
 * dies on bind and looks broken. A tool that forgets to register throws with its own name. The block holds every server a
 * script under scripts/visual or scripts/perf starts; the e2e (4179) and prod-smoke (4180) servers are outside it.
 */
export const PROBE_PORTS = Object.freeze({
  'travel-eyes.mjs': 4227,
  'look-e2e.mjs': 4212,
  'lookbook.mjs': 4213,
  'media.mjs': 4218,
  'media-art.mjs': 4219,
  'local-eyes.mjs': 4220,
  'play-perf.mjs': 4221,
  'ui-eyes.mjs': 4222,
  'safari.mjs': 4223,
  'home-screen.mjs': 4224,
});

/** Resolve THIS probe's port from its own `import.meta.url`. Throws if the file is unregistered. */
export function probePort(metaUrl) {
  const base = String(metaUrl).split('/').pop();
  const port = PROBE_PORTS[base];
  if (!port) {
    throw new Error(
      `probePort: "${base}" is not in PROBE_PORTS (scripts/visual/_serve.mjs). Add it with an unused ` +
      `port rather than copying another probe's constant — every probe binds --strictPort, so a shared ` +
      `port makes the second one die on bind and look broken.`
    );
  }
  return port + (Number(process.env.PROBE_PORT_SHIFT) || 0); // a second run of one probe beside the first
}

// _webdriver.mjs: the few words of W3C WebDriver safari.mjs needs. A press sent this way is a press to the browser, with
// everything a real one brings (a click that may ask for the pointer, sound, the browser's own scrolling); one made by a
// script in the page is not.
import { spawn } from 'node:child_process';

const delay = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * Starts `command` (safaridriver, WebKitWebDriver) and opens a session. Throws with the driver's own reason. A call that
 * outlasts its time marks the driver dead: Safari on iOS may answer nothing more after its first press
 * (bugs.webkit.org 322937), and whoever holds this goes on without it.
 */
export async function openSession({ command, args, port, capabilities, env, openMs = 60000 }) {
  const child = spawn(command, args, { stdio: 'ignore', env: env ?? process.env, detached: true });
  let gone = null;
  child.on('error', (e) => { gone = e.message; });
  child.on('exit', (code) => { gone ??= `${command} ended (${code})`; });
  const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', kill);
  const call = async (method, path, body, ms) => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, {
      method, signal: AbortSignal.timeout(ms), headers: { 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }),
    });
    const { value } = await r.json();
    if (value?.error || !r.ok) throw new Error(`${value?.error ?? r.status}: ${String(value?.message ?? '').replace(/\s+/g, ' ').slice(0, 400)}`);
    return value;
  };
  let session;
  try {
    for (let i = 0; ; i++) {
      if (gone) throw new Error(gone);
      try { await call('GET', '/status', null, 2000); break; } catch (e) { if (i > 160) throw new Error(`${command} never answered: ${e.message}`, { cause: e }); await delay(250); }
    }
    session = `/session/${(await call('POST', '/session', { capabilities: { alwaysMatch: capabilities } }, openMs)).sessionId}`;
  } catch (e) { kill(); process.off('exit', kill); throw e; }

  const it = {
    alive: true,
    async ask(method, path, body, ms = 15000) {
      if (!it.alive) throw new Error('the driver stopped answering earlier');
      try { return await call(method, session + path, body, ms); } catch (e) {
        if (e.name === 'TimeoutError' || e.cause || gone) it.alive = false;
        throw e;
      }
    },
    /** The same steps as _safariPage.mjs press. */
    press: ({ kind, x, y, steps = [] }) => it.ask('POST', '/actions', { actions: [{
      type: 'pointer', id: 'hand', parameters: { pointerType: kind },
      actions: [
        { type: 'pointerMove', duration: 0, x: Math.round(x), y: Math.round(y) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 60 },
        ...steps.map((s) => (s.x === undefined ? { type: 'pause', duration: s.ms } : { type: 'pointerMove', duration: s.ms, x: Math.round(s.x), y: Math.round(s.y) })),
        { type: 'pointerUp', button: 0 },
      ],
    }] }, 40000 + steps.reduce((a, s) => a + s.ms, 0)),
    key: ({ key, ms }) => it.ask('POST', '/actions', { actions: [{ type: 'key', id: 'keys', actions: [{ type: 'keyDown', value: key }, { type: 'pause', duration: ms }, { type: 'keyUp', value: key }] }] }, 40000 + ms),
    async close() {
      if (it.alive) await call('DELETE', session, null, 8000).catch(() => {});
      it.alive = false;
      kill();
      process.off('exit', kill);
    },
  };
  return it;
}

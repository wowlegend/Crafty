// _safariPage.mjs: what safari.mjs runs inside the page. Every function here is sent to the browser as text, so none may
// use anything outside itself but `window.__safari`, which `agent` makes.

/** Goes into the served page ahead of the game's scripts. It keeps what goes wrong, then asks the server for things to do,
 *  one at a time: a page in a simulator has no other door that works in every Safari. POST, which the game's service
 *  worker leaves alone. */
export function agent() {
  const send = window.fetch.bind(window);
  const errors = new Map();
  const words = (v) => {
    if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? ` @ ${v.stack.split('\n').find((l) => /:\d+/.test(l))?.trim() ?? ''}` : ''}`;
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
  };
  const note = (kind, ...what) => {
    const key = `${kind}: ${what.map(words).join(' ').slice(0, 400)}`;
    if (errors.has(key) || errors.size < 40) errors.set(key, (errors.get(key) ?? 0) + 1);
  };
  const S = window.__safari = { errors, asks: [], devices: 0, hold: false };
  // While `hold` is on no frame is drawn: a simulator's screen is taken in a second then, and in forty while it is.
  const frame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (fn) => frame(S.hold ? function wait() { if (S.hold) frame(wait); else fn(performance.now()); } : fn);

  window.addEventListener('error', (e) => {
    if (e.target && e.target !== window) note('did not load', e.target.currentSrc || e.target.src || e.target.href || e.target.tagName);
    else note('error', e.error ?? `${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`);
  }, true);
  window.addEventListener('unhandledrejection', (e) => note('unhandled rejection', e.reason));
  const said = console.error;
  console.error = function error(...a) { note('console.error', ...a); said.apply(this, a); };
  window.fetch = async (...a) => {
    const url = a[0]?.url ?? String(a[0]);
    try {
      const r = await send(...a);
      if (r.status >= 400) note('request failed', r.status, url);
      return r;
    } catch (e) { if (e?.name !== 'AbortError') note('request failed', url, e); throw e; }
  };
  // The game's own questions to WebGPU, and what the card then complains of.
  if (window.GPU && window.GPUAdapter) {
    const adapter = GPU.prototype.requestAdapter, device = GPUAdapter.prototype.requestDevice;
    GPU.prototype.requestAdapter = async function requestAdapter(...a) {
      const t0 = performance.now(), ask = { got: 'no answer' };
      S.asks.push(ask);
      try {
        const it = await adapter.apply(this, a);
        ask.got = it ? [it.info?.vendor, it.info?.architecture, it.info?.description].filter(Boolean).join(' ') || 'an adapter' : 'none';
        return it;
      } catch (e) { ask.got = words(e); throw e; } finally { ask.ms = Math.round(performance.now() - t0); }
    };
    GPUAdapter.prototype.requestDevice = async function requestDevice(...a) {
      try {
        const it = await device.apply(this, a);
        S.devices += 1;
        it.addEventListener('uncapturederror', (e) => note('WebGPU', e.error?.constructor?.name ?? '', e.error?.message ?? ''));
        it.lost.then((i) => { if (i.reason !== 'destroyed') note('WebGPU device lost', i.reason ?? '', i.message ?? ''); });
        return it;
      } catch (e) { note('WebGPU gave no device', e); throw e; }
    };
  }

  const page = Math.random().toString(36).slice(2);
  const tell = (path, body) => send(`/__safari/${path}`, { method: 'POST', cache: 'no-store', body: JSON.stringify({ page, ...body }) });
  (async () => {
    for (;;) {
      try {
        const r = await tell('next');
        if (r.status !== 200) continue;
        const { id, code } = await r.json();
        let out;
        try { out = { value: await (0, eval)(code) }; } catch (e) { out = { error: words(e) }; }
        await tell('answer', { id, ...out });
      } catch { await new Promise((ok) => { setTimeout(ok, 500); }); }
    }
  })();
}

/** What this browser is and what it offers. */
export function facts() {
  return {
    agent: navigator.userAgent, page: [innerWidth, innerHeight], dpr: devicePixelRatio, fingers: navigator.maxTouchPoints,
    secure: isSecureContext, asks: window.__safari.asks, devices: window.__safari.devices,
    pointerLock: typeof Element.prototype.requestPointerLock === 'function',
  };
}

export const errorsSoFar = () => [...window.__safari.errors].map(([text, n]) => (n > 1 ? `${text} (${n} times)` : text));

/** Where a control is, and whether a press on its middle would reach it. */
export function where(testid) {
  const el = document.querySelector(`[data-testid="${testid}"]`);
  if (!el) return { there: false, clear: false };
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const top = document.elementFromPoint(x, y);
  let seen = 1;
  for (let e = el.parentElement; e; e = e.parentElement) seen *= Number(getComputedStyle(e).opacity);
  const clear = !!top && el.contains(top) && seen > 0.9;
  return { there: true, clear, x, y, over: clear ? null : top && el.contains(top) ? `nothing, and is seen by ${Math.round(seen * 100)} in a hundred` : top ? top.closest('[data-testid]')?.dataset.testid ?? top.tagName : 'off the screen' };
}

/** The touch controls on the screen, and those a thumb could not press, with what is in the way. */
export function controls() {
  const all = [...document.querySelectorAll('[data-touch-btn][data-testid]')];
  const blocked = [];
  for (const el of all) {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !el.contains(top)) blocked.push(`${el.dataset.testid} under ${top ? top.closest('[data-testid]')?.dataset.testid ?? top.tagName : 'the edge of the screen'}`);
  }
  return { page: [innerWidth, innerHeight], shown: all.map((e) => e.dataset.testid.replace('touch-', '')), blocked };
}

/** Scenery under a thumb, on the half of the screen that walks ('left') or looks ('right'), with room to slide: a touch
 *  that begins on a button or the belt belongs to it (src/input/touchOwnership.js). */
export function scenery(side) {
  const free = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('button, [role="button"], [aria-modal="true"], [data-hud-interactive]'); };
  for (const fy of [0.7, 0.62, 0.55, 0.48, 0.4, 0.33]) for (const fx of side === 'left' ? [0.2, 0.3, 0.14, 0.38] : [0.6, 0.56, 0.68, 0.76]) {
    const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy);
    if (free(x, y)) return { x, y };
  }
  return null;
}

export function state() {
  const s = window.useGameStore?.getState?.();
  if (!s) return { game: false, text: document.body?.innerText.slice(0, 300) };
  const at = s.playerRigidBodyRef?.current?.translation?.(), look = s.gameCamera?.rotation;
  const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const there = (id) => !!document.querySelector(`[data-testid="${id}"]`);
  return {
    game: true, started: !!s.gameStarted, land: !!s.isSpawnChunkLoaded, alive: s.isAlive, tier: s.qualityTier,
    body: at ? { x: at.x, y: at.y, z: at.z } : null, look: look ? { yaw: look.y, pitch: look.x } : null,
    canvas: canvas ? [canvas.width, canvas.height] : null, locked: !!document.pointerLockElement,
    title: there('title-screen'), paused: there('resume-overlay'), lostCard: !!s.graphicsLost,
    crashed: document.querySelector('[data-testid="error-boundary"]')?.innerText.slice(0, 600) ?? null,
  };
}

/** The readout Settings calls "Performance numbers" (src/render/FrameStats.jsx): the game's own word on what draws it. */
export function readout() {
  const el = document.querySelector('[data-testid="frame-stats"]');
  if (!el?.textContent) return null;
  const line = el.textContent.split('\n').find((l) => /Web(GPU|GL)/.test(l)) ?? '';
  return { draws: Number(el.dataset.fps) > 0, renderer: line.slice(line.search(/WebGPU/)) };
}

export function pressKey({ code, key, ms = 40 }) {
  const say = (type) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
  say('keydown');
  return new Promise((ok) => { setTimeout(() => { say('keyup'); ok(true); }, ms); });
}

/** A mouse under a held lock: the page hears only how far it went. */
export function slideMouse({ dx, dy = 0 }) {
  for (let i = 0; i < 10; i++) document.dispatchEvent(new MouseEvent('mousemove', { movementX: dx / 10, movementY: dy / 10, bubbles: true }));
}

/** A finger or a mouse as events made by a script, for a browser nobody can press from outside. `steps` is the same list
 *  the driver gets: to {x, y} over `ms`, or stay for `ms`. */
export async function press({ kind, x, y, steps = [] }) {
  const target = document.elementFromPoint(x, y) ?? document.body;
  const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
  const at = (more) => ({ clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true, view: window, ...more });
  const pointer = (type) => target.dispatchEvent(new PointerEvent(type, at({ pointerId: 71, pointerType: kind, isPrimary: true, button: 0 })));
  const second = (type) => {
    if (kind === 'mouse') return target.dispatchEvent(new MouseEvent({ start: 'mousedown', move: 'mousemove', end: 'mouseup' }[type], at({ button: 0 })));
    const about = { identifier: 71, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY };
    let finger = about;
    try { finger = new Touch(about); } catch { /* a Safari whose Touch cannot be made by hand: the game reads only these fields */ }
    const lists = { changedTouches: [finger], touches: type === 'end' ? [] : [finger], targetTouches: type === 'end' ? [] : [finger] };
    let e;
    try { e = new TouchEvent(`touch${type}`, at({ ...lists })); } catch {
      e = new Event(`touch${type}`, { bubbles: true, cancelable: true, composed: true });
      for (const [k, v] of Object.entries(lists)) Object.defineProperty(e, k, { value: v });
    }
    return target.dispatchEvent(e);
  };
  pointer('pointerdown'); second('start');
  let slid = false;
  await wait(60);
  for (const s of steps) {
    if (s.x === undefined) { await wait(s.ms); continue; }
    slid = true;
    const from = [x, y], n = 8;
    for (let i = 1; i <= n; i++) {
      x = from[0] + ((s.x - from[0]) * i) / n; y = from[1] + ((s.y - from[1]) * i) / n;
      pointer('pointermove'); second('move');
      await wait(s.ms / n);
    }
  }
  pointer('pointerup');
  // A lift nobody claimed sends the click, to what is under the finger by then.
  if (second('end') && !slid) (document.elementFromPoint(x, y) ?? target).dispatchEvent(new MouseEvent('click', at({ button: 0 })));
}

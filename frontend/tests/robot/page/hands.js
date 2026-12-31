// hands.js: how the robot presses. Every verb goes in as the events a keyboard, a mouse or a finger sends, at the element
// under the point, so a control that is covered, missing or dead stops the robot as it would stop a player.
import { S, eyes } from './see.js';

const PX = 0.002; // radians a pixel of look, both ways in (src/input/touchMath.js LOOK_BASE_SENSITIVITY)
const canvas = () => [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] ?? document.body;
export const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

/** `el` scrolled into view as a finger could: a box that only hides what runs over is no list, though a script may scroll it. */
function bring(el) {
  const still = [];
  for (let up = el.parentElement; up; up = up.parentElement) if (getComputedStyle(up).overflow === 'hidden') still.push([up, up.scrollLeft, up.scrollTop]);
  el.scrollIntoView?.({ block: 'nearest' });
  for (const [up, x, y] of still) if (up.scrollLeft !== x || up.scrollTop !== y) up.scrollTo(x, y);
}
/** The middle of what the screen shows of `el`, once a press there would reach it; throws with what covers it. */
function reach(el, what) {
  if (!el) throw new Error(`no ${what} on the screen`);
  bring(el);
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) throw new Error(`${what} is there but has no size`);
  if (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) throw new Error(`${what} is off the screen, at ${Math.round(r.left)},${Math.round(r.top)}`);
  const x = (Math.max(0, r.left) + Math.min(innerWidth - 1, r.right)) / 2, y = (Math.max(0, r.top) + Math.min(innerHeight - 1, r.bottom)) / 2;
  const top = document.elementFromPoint(x, y);
  if (!top || !(el.contains(top) || top.contains(el))) {
    const by = top ? `${top.tagName.toLowerCase()}${top.dataset?.testid ? `[${top.dataset.testid}]` : ''}.${String(top.className?.baseVal ?? top.className ?? '').slice(0, 60)}` : 'nothing';
    throw new Error(`${what} at ${Math.round(x)},${Math.round(y)} is covered by ${by}`);
  }
  if (el.disabled) throw new Error(`${what} is disabled`);
  return { x, y, top };
}

/** Whether a press on `el` would reach it. */
const free = (el) => { try { reach(el, ''); return true; } catch { return false; } };

let gesture = -Infinity;
const pressed = () => { gesture = performance.now(); };

/** A pointer lock as a browser gives it: only just after a press, and told a moment later. Headless Chromium's own never
 *  settles, so this stands in for it; the game sees the same calls and events. */
export function lendPointerLock() {
  let holder = null;
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => holder });
  const tell = (name) => setTimeout(() => document.dispatchEvent(new Event(name)), 10);
  Element.prototype.requestPointerLock = function requestPointerLock() {
    if (performance.now() - gesture > 1000) { tell('pointerlockerror'); return Promise.reject(new DOMException('no gesture', 'NotAllowedError')); }
    holder = this; tell('pointerlockchange');
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = function exitPointerLock() { if (holder) { holder = null; tell('pointerlockchange'); } };
}

const KEY_NAME = { Space: ' ', ShiftLeft: 'Shift', Escape: 'Escape', Tab: 'Tab', Enter: 'Enter' };
const keyEvent = (type, code) => {
  if (type === 'keydown') pressed();
  (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body)
    .dispatchEvent(new KeyboardEvent(type, { code, key: KEY_NAME[code] ?? code.replace(/^(Key|Digit)/, '').toLowerCase(), bubbles: true, cancelable: true, composed: true }));
};
const at = (x, y, more) => ({ clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true, view: window, ...more });

function mouse() {
  // Every key is asked for by what it does from the first, and pressed where that lies now: whoever presses anything lays keys elsewhere too
  // (src/input/bindings.ts). It is let go where it went down.
  const lies = (deed) => eyes()?.keys?.()[deed] ?? deed, held = new Map();
  const hold = (deed, on) => { if (on === held.has(deed)) return; if (on) held.set(deed, lies(deed)); keyEvent(on ? 'keydown' : 'keyup', held.get(deed)); if (!on) held.delete(deed); };
  const key = (deed) => { const code = lies(deed); keyEvent('keydown', code); keyEvent('keyup', code); };
  const button = (b, on) => {
    const c = document.pointerLockElement ?? canvas();
    if (on) pressed();
    c.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', at(innerWidth / 2, innerHeight / 2, { button: b, pointerType: 'mouse', pointerId: 1 })));
    c.dispatchEvent(new MouseEvent(on ? 'mousedown' : 'mouseup', at(innerWidth / 2, innerHeight / 2, { button: b })));
  };
  return {
    kind: 'keys',
    turn(yaw, pitch) {
      const k = PX * (S().lookSensitivity ?? 1);
      const mx = Math.round(-yaw / k), my = Math.round(-pitch / k);
      if (mx || my) document.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: my, bubbles: true }));
    },
    hold,
    /** The mouse at a point of the page, down or up (tests/robot/page/byHand.js). Under a lock every press is the game's. */
    at(x, y, on) {
      if (document.pointerLockElement) { button(0, on); return; }
      const top = document.elementFromPoint(x, y) ?? document.body;
      if (on) pressed();
      top.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', at(x, y, { button: 0, pointerType: 'mouse', pointerId: 1 })));
      top.dispatchEvent(new MouseEvent(on ? 'mousedown' : 'mouseup', at(x, y, { button: 0 })));
      if (on) top.closest('button,input,select,textarea,a,[tabindex]')?.focus?.({ preventScroll: true });
      else top.dispatchEvent(new MouseEvent('click', at(x, y, { button: 0 })));
    },
    move({ f = 0, s = 0 } = {}) { hold('KeyW', f > 0); hold('KeyS', f < 0); hold('KeyA', s < 0); hold('KeyD', s > 0); },
    jump: (on) => hold('Space', on),
    dodge: (on) => hold('ShiftLeft', on),
    primary: (on) => button(0, on),
    use: () => { button(2, true); button(2, false); },
    /** The other button, held: a guard near a foe, a spell or a block elsewhere. */
    second: (on) => button(2, on),
    cast: () => key('KeyF'),
    /** The key of element `n`, 0 to 3 (fire, frost, storm, void): down, and up again. */
    spell: async (n, on) => hold(`Digit${n + 1}`, on),
    guard: (on) => hold('KeyE', on),
    bind: (on) => hold('KeyX', on),
    view: () => key('KeyV'),
    roar: (on) => hold('KeyR', on),
    hook: (on) => hold('KeyQ', on),
    drink: () => key('KeyZ'),
    talk: async () => key('KeyG'),
    key,
    /** Esc: the browser takes it to end a lock, and the page hears no key. */
    escape: () => { if (document.pointerLockElement) document.exitPointerLock(); else { keyEvent('keydown', 'Escape'); keyEvent('keyup', 'Escape'); } },
    tap(el, what) {
      const { x, y, top } = reach(el, what);
      pressed();
      for (const [C, t] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown']]) top.dispatchEvent(new C(t, at(x, y, { button: 0, pointerType: 'mouse', pointerId: 1 })));
      (top.closest('button,input,select,textarea,a,[tabindex]') ?? el).focus?.({ preventScroll: true });
      for (const [C, t] of [[PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) top.dispatchEvent(new C(t, at(x, y, { button: 0, pointerType: 'mouse', pointerId: 1 })));
    },
    rest() { for (const c of [...held.keys()]) hold(c, false); },
  };
}

function touch() {
  const down = new Map(); // finger -> { target, x, y }
  let gone = 0; // a finger set down after the browser lost one is a new one to it
  const send = (type, id) => {
    const f = down.get(id);
    const t = new Touch({ identifier: id + gone, target: f.target, clientX: f.x, clientY: f.y, pageX: f.x, pageY: f.y });
    const touches = [...down].filter(([k]) => !(type === 'touchend' && k === id)).map(([k, v]) => new Touch({ identifier: k + gone, target: v.target, clientX: v.x, clientY: v.y }));
    return f.target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, changedTouches: [t], touches, targetTouches: touches.filter((q) => q.target === f.target) }));
  };
  const pointer = (type, id) => { const f = down.get(id); f.target.dispatchEvent(new PointerEvent(type, at(f.x, f.y, { pointerId: id + 10 + gone, pointerType: 'touch', isPrimary: false, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }))); };
  const press = (id, target, x, y) => { pressed(); down.set(id, { target, x, y }); pointer('pointerdown', id); send('touchstart', id); };
  const slide = (id, x, y) => { const f = down.get(id); f.x = x; f.y = y; pointer('pointermove', id); send('touchmove', id); };
  const lift = (id) => { if (!down.has(id)) return true; pointer('pointerup', id); const free = send('touchend', id); down.delete(id); return free; };
  const MOVE = 1, LOOK = 2, ACT = 3, JUMP = 4, HOLD = 5, TAP = 6, POWER = 7, GUARD = 8;
  const button = (id, name, on) => {
    if (on === down.has(id)) return;
    if (!on) { lift(id); return; }
    const { x, y, top } = reach(byId(name), name);
    press(id, top, x, y);
  };
  const tap = (el, what) => {
    const { x, y, top } = reach(el, what);
    press(TAP, top, x, y);
    // A lift nobody claimed sends the click, hit-tested where the finger was, after the lift is handled.
    if (lift(TAP)) { const now = document.elementFromPoint(x, y) ?? top; now.closest?.('button,input,a')?.focus?.({ preventScroll: true }); now.dispatchEvent(new MouseEvent('click', at(x, y, { button: 0 }))); }
  };
  const look = { x: 0, y: 0 }, ways = new Set();
  return {
    kind: 'touch',
    turn(yaw, pitch) {
      const k = PX * (S().lookSensitivity ?? 1);
      const dx = -yaw / k, dy = -pitch / k;
      if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) return;
      const edge = (v, max) => v < 4 || v > max - 4;
      if (down.has(LOOK) && (edge(look.x + dx, innerWidth) || look.x + dx < innerWidth * 0.52 || edge(look.y + dy, innerHeight))) lift(LOOK);
      if (!down.has(LOOK)) {
        // Where no button is, as a thumb finds it: on a low screen they stand over most of this half.
        const open = (x) => !document.elementFromPoint(x, innerHeight * 0.4)?.closest('[data-touch-btn], button');
        look.x = innerWidth * ((dx > 0 ? [0.56, 0.6] : [0.8, 0.76, 0.72, 0.68, 0.64]).find((x) => open(innerWidth * x)) ?? 0.6); look.y = innerHeight * 0.4;
        press(LOOK, document.elementFromPoint(look.x, look.y) ?? canvas(), look.x, look.y);
      }
      look.x += dx; look.y += dy;
      slide(LOOK, look.x, look.y);
    },
    move({ f = 0, s = 0 } = {}) {
      if (!f && !s) { lift(MOVE); return; }
      const ox = innerWidth * 0.16, oy = innerHeight * 0.7;
      if (!down.has(MOVE)) press(MOVE, document.elementFromPoint(ox, oy) ?? canvas(), ox, oy);
      slide(MOVE, ox + s * 34, oy - f * 34);
    },
    jump: (on) => button(JUMP, 'touch-jump', on),
    dodge: (on) => { if (on) tap(byId('touch-dodge'), 'touch-dodge'); },
    primary: (on) => button(ACT, 'touch-action', on),
    use: () => tap(byId('touch-use'), 'touch-use'),
    cast: () => tap(byId('touch-power'), 'touch-power'),
    second: () => { throw new Error('a thumb has no second button: the hand is `use`, the shield is `guard`'); },
    /** Element `n` by the power button: the thumb comes down on it, and slides onto another element where that is not the one in hand. */
    async spell(n, on, step) {
      if (!on) { lift(POWER); return; }
      const { x, y, top } = reach(byId('touch-power'), 'touch-power'), el = ['fire', 'frost', 'storm', 'void'][n], had = byId('pad-power')?.dataset.element;
      press(POWER, top, x, y);
      if (el === had) return;
      await step(1);
      const petal = byId(`pad-petal-${el}`)?.getBoundingClientRect();
      if (!petal?.width) { lift(POWER); throw new Error(`no ${el} round the power button`); }
      for (const k of [0.5, 1]) { slide(POWER, x + (petal.left + petal.width / 2 - x) * k, y + (petal.top + petal.height / 2 - y) * k); await step(1); }
      await step(5); // a thumb that rests there takes it
    },
    guard: (on) => button(GUARD, 'touch-guard', on),
    bind: (on) => { if (on) tap(byId('touch-bind'), 'touch-bind'); },
    view: () => tap(byId('touch-view'), 'touch-view'),
    /** The full fire is a button of its own. */
    roar: (on) => { if (on && byId('touch-awaken')) tap(byId('touch-awaken'), 'touch-awaken'); },
    hook: (on) => button(HOLD, 'touch-hook', on),
    drink: () => { if (byId('touch-drink')) tap(byId('touch-drink'), 'touch-drink'); },
    /** The prompt on the screen, which comes when there is something to press (ui/hud/ActPrompt.jsx looks five times a second). */
    async talk(step) { for (let i = 0; i < 20 && !byId('act-prompt'); i++) await step(1); tap(byId('act-prompt'), 'act-prompt'); },
    key: () => { throw new Error('a tablet has no keys'); },
    /** The walk's keys by the stick, for whoever plays by hand (byHand.js). */
    hold(code, on) {
      if (code === 'Space') { this.jump(on); return; }
      if (code === 'ShiftLeft') { this.dodge(on); return; }
      if (!['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) throw new Error('a phone has no keys but the stick: W A S D, space and shift are its thumbs');
      if (on) ways.add(code); else ways.delete(code);
      this.move({ f: ways.has('KeyW') - ways.has('KeyS'), s: ways.has('KeyD') - ways.has('KeyA') });
    },
    /** One finger at a point of the page, down or up. */
    at(x, y, on, finger = TAP) {
      if (on) { press(finger, document.elementFromPoint(x, y) ?? document.body, x, y); return; }
      if (lift(finger)) { const now = document.elementFromPoint(x, y) ?? document.body; now.closest?.('button,input,a')?.focus?.({ preventScroll: true }); now.dispatchEvent(new MouseEvent('click', at(x, y, { button: 0 }))); }
    },
    slide: (x, y, finger = TAP) => slide(finger, x, y),
    escape: () => tap(byId('touch-pause'), 'touch-pause'),
    tap,
    /** The browser takes every finger away and tells nobody, as a phone turned in the hand can. */
    forget() { down.clear(); gone += 20; },
    rest() { for (const id of [...down.keys()]) lift(id); },
  };
}

/** The buttons as the game counts them (src/input/gamepad.ts). */
const PAD = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
const FACE = [PAD.south, PAD.west, PAD.north, PAD.east]; // with the left trigger: fire, frost, storm, void
/** What a key does, by the button that does it. */
const PAD_KEY = { Space: ['south'], ShiftLeft: ['east'], KeyG: ['west'], KeyX: ['west'], KeyQ: ['north'], KeyT: ['r2'], KeyE: ['l1'], KeyF: ['l2'], KeyR: ['l3', 'r3'], Tab: ['select'], Escape: ['start'], KeyV: ['up'], KeyO: ['down'], KeyY: ['left'], KeyN: ['right'], KeyZ: ['r3'], KeyU: ['l2', 'up'] };

/**
 * A controller: the sticks and the buttons, and nothing else. The game asks for it once a frame (src/input/gamepad.ts), so a button is down for a
 * frame at the least, and what is asked for between two frames is one state of it. In a page there is no pointer: `tap` walks the ring from control to
 * control with the D-pad, as a thumb does, and presses the one it wants; one it cannot get to is pressed all the same, and goes into `missed`.
 */
function pad() {
  const it = { id: 'Robot pad (STANDARD GAMEPAD Vendor: 045e Product: 028e)', index: 0, connected: true, mapping: 'standard', timestamp: 0, vibrationActuator: null, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
  const held = new Set(), fresh = new Set(), queue = [], ways = new Set(), missed = [];
  let look = [0, 0], walk = [0, 0], way = null;
  /** `list` down for `n` frames, and up for one. */
  const pulse = (list, n = 2) => { queue.push({ list, n }, { list: [], n: 1 }); };
  const hold = (i, on) => { if (on) { held.add(i); fresh.add(i); } else if (held.delete(i) && fresh.delete(i)) pulse([i], 1); };
  navigator.getGamepads = () => {
    it.timestamp = performance.now();
    if (way?.next().done) way = null;
    const now = queue[0], on = new Set([...held, ...(now?.list ?? [])]);
    if (now && (now.n -= 1) <= 0) queue.shift();
    fresh.clear();
    it.buttons.forEach((b, i) => { b.pressed = b.touched = on.has(i); b.value = b.pressed ? 1 : 0; });
    it.axes = [...walk, ...look];
    look = [0, 0];
    return [it, null, null, null];
  };
  const middle = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  /** From control to control until `el` has the ring, then its press. A control left by one side is left by another the next time. */
  function* to(el, what) {
    const tried = new Map(), WAYS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    for (let i = 0; i < 90 && el.isConnected; i++) {
      const at = document.activeElement;
      if (at === el || el.contains(at)) { while (queue.length) yield; pulse([PAD.south]); while (queue.length) yield; return; }
      const been = tried.get(at) ?? tried.set(at, []).get(at), here = at && at !== document.body ? middle(at) : [innerWidth / 2, 0], [x, y] = middle(el);
      const next = Object.keys(WAYS).map((k) => [k, WAYS[k][0] * (x - here[0]) + WAYS[k][1] * (y - here[1]) - been.filter((b) => b === k).length * 2000]).sort((a, b) => b[1] - a[1])[0][0];
      been.push(next);
      pulse([PAD[next]], 1);
      while (queue.length) yield;
    }
    if (!el.isConnected) return;
    missed.push(what ?? el.textContent?.trim().slice(0, 40));
    el.click();
  }
  const key = (code) => { const b = PAD_KEY[code]; if (!b) throw new Error(`a controller has no button for ${code}`); pulse(b.map((n) => PAD[n])); };
  window.dispatchEvent(new Event('gamepadconnected'));
  return {
    kind: 'pad', missed,
    /** Whether it is still at what it was asked to do. */
    busy: () => !!way || queue.length > 0,
    /** The right stick, as far over as turns the view this much in the next frame, and no further than it goes. */
    turn(yaw, pitch) {
      const k = PX * (S().lookSensitivity ?? 1), a = -yaw / k / (1700 / 30.3), b = -pitch / k / (1050 / 30.3), far = Math.hypot(a, b);
      if (far < 0.004) { look = [0, 0]; return; }
      const lean = Math.pow(Math.min(0.92, far), 1 / 1.8) * 0.84 + 0.12;
      look = [(a / far) * lean, (b / far) * lean];
    },
    hold(code, on) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) { if (on) ways.add(code); else ways.delete(code); this.move({ f: ways.has('KeyW') - ways.has('KeyS'), s: ways.has('KeyD') - ways.has('KeyA') }); return; }
      if (/^Digit[1-4]$/.test(code)) { void this.spell(Number(code[5]) - 1, on, async () => {}); return; }
      const b = PAD_KEY[code];
      if (!b) throw new Error(`a controller has no button for ${code}`);
      for (const n of b) hold(PAD[n], on);
    },
    move({ f = 0, s = 0 } = {}) { const far = Math.hypot(f, s) || 1; walk = [s / far, -f / far]; },
    jump: (on) => hold(PAD.south, on),
    dodge: (on) => hold(PAD.east, on),
    primary: (on) => hold(PAD.r1, on),
    great: (on) => hold(PAD.r2, on),
    use: () => pulse([PAD.l1]),
    drink: () => pulse([PAD.r3], 3),
    second: (on) => hold(PAD.l1, on),
    cast: () => pulse([PAD.l2]),
    async spell(n, on, step) { if (on) { hold(PAD.l2, true); await step(1); hold(FACE[n], true); } else { hold(FACE[n], false); await step(2); hold(PAD.l2, false); } },
    guard: (on) => hold(PAD.l1, on),
    bind: (on) => hold(PAD.west, on),
    view: () => pulse([PAD.up]),
    roar: (on) => { hold(PAD.l3, on); hold(PAD.r3, on); },
    hook: (on) => hold(PAD.north, on),
    talk: async () => pulse([PAD.west]),
    key,
    press: (...names) => pulse(names.map((n) => PAD[n])),
    escape: () => key('Escape'),
    at() { throw new Error('a controller has no pointer'); },
    tap(el, what) { reach(el, what); if (way?.el === el) return; const steps = to(el, what); way = Object.assign(steps, { el }); },
    rest() { held.clear(); fresh.clear(); queue.length = 0; walk = [0, 0]; look = [0, 0]; ways.clear(); way = null; },
  };
}

export const makeHands = (kind) => ({ free, ...{ touch, pad, keys: mouse }[kind]() });

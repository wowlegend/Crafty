// hands.js: how the robot presses. Every verb goes in as the events a keyboard, a mouse or a finger sends, at the element
// under the point, so a control that is covered, missing or dead stops the robot as it would stop a player.
import { S } from './see.js';

const PX = 0.002; // radians a pixel of look, both ways in (src/input/touchMath.js LOOK_BASE_SENSITIVITY)
const canvas = () => [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] ?? document.body;
export const byId = (id) => document.querySelector(`[data-testid="${id}"]`);

/** The middle of `el`, once a press there would reach it; throws with what covers it. */
function reach(el, what) {
  if (!el) throw new Error(`no ${what} on the screen`);
  el.scrollIntoView?.({ block: 'nearest' });
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) throw new Error(`${what} is there but has no size`);
  const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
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
  const held = new Set();
  const hold = (code, on) => { if (on === held.has(code)) return; if (on) held.add(code); else held.delete(code); keyEvent(on ? 'keydown' : 'keyup', code); };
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
    cast: () => { keyEvent('keydown', 'KeyF'); keyEvent('keyup', 'KeyF'); },
    roar: (on) => hold('KeyR', on),
    hook: (on) => hold('KeyQ', on),
    drink: () => { keyEvent('keydown', 'KeyZ'); keyEvent('keyup', 'KeyZ'); },
    talk: async () => { keyEvent('keydown', 'KeyG'); keyEvent('keyup', 'KeyG'); },
    key: (code) => { keyEvent('keydown', code); keyEvent('keyup', code); },
    /** Esc: the browser takes it to end a lock, and the page hears no key. */
    escape: () => { if (document.pointerLockElement) document.exitPointerLock(); else { keyEvent('keydown', 'Escape'); keyEvent('keyup', 'Escape'); } },
    tap(el, what) {
      const { x, y, top } = reach(el, what);
      pressed();
      for (const [C, t] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown']]) top.dispatchEvent(new C(t, at(x, y, { button: 0, pointerType: 'mouse', pointerId: 1 })));
      (top.closest('button,input,select,textarea,a,[tabindex]') ?? el).focus?.({ preventScroll: true });
      for (const [C, t] of [[PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) top.dispatchEvent(new C(t, at(x, y, { button: 0, pointerType: 'mouse', pointerId: 1 })));
    },
    rest() { for (const c of [...held]) hold(c, false); },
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
  const pointer = (type, id) => { const f = down.get(id); f.target.dispatchEvent(new PointerEvent(type, at(f.x, f.y, { pointerId: id + 10 + gone, pointerType: 'touch', isPrimary: false, button: 0 }))); };
  const press = (id, target, x, y) => { pressed(); down.set(id, { target, x, y }); pointer('pointerdown', id); send('touchstart', id); };
  const slide = (id, x, y) => { const f = down.get(id); f.x = x; f.y = y; send('touchmove', id); };
  const lift = (id) => { if (!down.has(id)) return true; pointer('pointerup', id); const free = send('touchend', id); down.delete(id); return free; };
  const MOVE = 1, LOOK = 2, ACT = 3, JUMP = 4, HOLD = 5, TAP = 6;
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

export const makeHands = (kind) => ({ free, ...(kind === 'touch' ? touch() : mouse()) });

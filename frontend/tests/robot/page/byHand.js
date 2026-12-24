// byHand.js: the page's half of scripts/play/by-hand.mjs. It does what one line says, with a person's keys, mouse or fingers,
// a step of game time at a time, and nothing it says back is more than what is on the screen.
//   hold W A 1.5        hold keys down for that many seconds        press G      one short press (Escape and Tab too)
//   look right 40       turn that many degrees: left, right, up, down
//   strike  strike 1.2  the left button, short or held              use          the right button
//   click 640 400       the mouse on the page, where it is free     tap 640 400  a finger there; tap 640 400 1.2 holds it
//   drag 200 500 260 440 1      a finger slid, over a second        wait 2       stand still
// Lines joined by "+" happen together: hold W 3 + look left 90
import { STEP_MS } from './player.js';

const DEG = Math.PI / 180;
const CODES = { SPACE: 'Space', SHIFT: 'ShiftLeft', ESC: 'Escape', ESCAPE: 'Escape', TAB: 'Tab', ENTER: 'Enter' };
const code = (k) => CODES[k.toUpperCase()] ?? (/^\d$/.test(k) ? `Digit${k}` : /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : null);

export function makeByHand(player) {
  const { hands, step } = player;
  player.byHand();
  const steps = (s) => Math.max(1, Math.round((s * 1000) / STEP_MS));

  /** One part as { n: how many steps it lasts, at(i): what it does at step i, end() }. */
  function part(text) {
    const [verb, ...w] = text.trim().split(/\s+/);
    const num = w.filter((x) => /^-?[\d.]+$/.test(x)).map(Number);
    const keys = w.filter((x) => !/^-?[\d.]{2,}$/.test(x) && code(x) && !(x === w.at(-1) && num.length && w.length > 1)).map(code);
    switch (verb) {
      case 'wait': return { n: steps(num[0] ?? 1), at() {} };
      case 'hold': return { n: steps(num.at(-1) ?? 0.5), at(i) { if (!i) for (const k of keys) hands.hold(k, true); }, end() { for (const k of keys) hands.hold(k, false); } };
      case 'press': {
        const k = code(w[0]);
        if (!k) throw new Error(`no key "${w[0]}"`);
        return k === 'Escape' ? { n: 2, at(i) { if (!i) hands.escape(); } } : { n: 3, at(i) { if (!i) hands.hold(k, true); }, end() { hands.hold(k, false); } };
      }
      case 'look': {
        const [yaw, pitch] = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }[w[0]] ?? [];
        if (yaw === undefined) throw new Error('look left, right, up or down');
        const deg = num[0] ?? 30, n = Math.max(2, Math.round(deg / 9)); // about 270 degrees a second
        return { n, at() { hands.turn((yaw * deg * DEG) / n, (pitch * deg * DEG) / n); } };
      }
      case 'strike': return { n: steps(num[0] ?? 0.1), at(i) { if (!i) hands.primary(true); }, end() { hands.primary(false); } };
      case 'use': return { n: 2, at(i) { if (!i) hands.use(); } };
      case 'click': case 'tap': return { n: steps(num[2] ?? 0.1), at(i) { if (!i) hands.at(num[0], num[1], true); }, end() { hands.at(num[0], num[1], false); } };
      case 'drag': {
        const [x0, y0, x1, y1, s = 0.6] = num, n = steps(s);
        return { n, at(i) { if (!i) hands.at(x0, y0, true, 7); else hands.slide?.(x0 + ((x1 - x0) * Math.min(1, (i * 4) / n)), y0 + ((y1 - y0) * Math.min(1, (i * 4) / n)), 7); }, end() { hands.at(x1, y1, false, 7); } };
      }
      default: throw new Error(`"${verb}" is nothing a hand can do`);
    }
  }

  return async (line) => {
    const parts = line.split('+').map(part);
    const n = Math.max(...parts.map((p) => p.n));
    for (let i = 0; i <= n; i++) {
      for (const p of parts) { if (i < p.n) p.at(i); else if (i === p.n) p.end?.(); }
      await step();
    }
  };
}

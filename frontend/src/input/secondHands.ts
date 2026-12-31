// secondHands.ts: somebody sits beside the player and plays one of their creatures: on the arrow keys, or on a second controller. What they press is
// read here and never reaches the hero; what comes of it is pets/playedCreature.ts.
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { bindsNow, keyCap } from './bindings.ts';
import { isInputLive } from './inputLive.ts';
import { getInput } from './inputState.ts';
import { onAway } from './letGo.ts';
import { makerOf, type PadMaker } from './pad.ts';
import { isTextEntry } from './textEntry.ts';

/** One press each, kept until it is done. */
export type Deed = 'leap' | 'strike' | 'power' | 'call' | 'next';
/** The right Shift is no key to tell them of: five leaps on it, and Windows asks about its sticky keys over the game. */
const KEYS: Readonly<Record<string, Deed>> = { Slash: 'leap', ShiftRight: 'leap', Enter: 'strike', NumpadEnter: 'strike', Period: 'power', Comma: 'next', Semicolon: 'call' };
/** The controller's: A, X or the right bumper, B, Y, the left bumper. */
const BUTTONS: readonly (readonly [number, Deed])[] = [[0, 'leap'], [2, 'strike'], [5, 'strike'], [1, 'power'], [3, 'call'], [4, 'next']];
const DEAD = 0.2;
/** Hands that lie still so long are gone, and the creature is its own again: a key may have been touched by the way, and a controller is somebody's. */
const GONE_MS = { keys: 15_000, pad: 60_000 } as const;
/** Whoever has a key or the mouse in hand did not pick a controller up in the same moment: that is somebody else. */
const BESIDE_MS = 900;
/** So lately somebody pressed or steered the first controller, for a second one to be another's and not the one they change to. */
const WITH_MS = 10_000;
/** And where nobody has touched a key, the mouse or another controller for so long, there was no second one: whoever holds this one plays alone. */
const ALONE_MS = 20_000;
/** The same, sooner, where that controller was the player's own a while ago and nobody has touched anything else since it was taken up. */
const OWN_MS = 3000;

interface Second { on: 'keys' | 'pad' | null; maker: PadMaker | null; index: number; x: number; y: number; last: number; deeds: Set<Deed> }
const second: Second = { on: null, maker: null, index: -1, x: 0, y: 0, last: 0, deeds: new Set() };
const held = new Set<string>();
/** The controller that was last the player's own: a key pressed between two of its buttons makes it nobody else's. And when the second one's was taken up. */
let own = -1, takenAt = -Infinity;
/** Twice in a few seconds a key or the mouse and that controller were pressed together: two people are at it, whoever's it was. */
const BOTH_MS = [1500, WITH_MS] as const;
let bothAt = -Infinity;
let down: readonly boolean[] = [], busyAt = -Infinity, buzz: Gamepad | null = null;

/** What they do now, x to the right and y ahead, a metre long at the most; null while nobody plays beside the player. */
export function secondHands(): Readonly<Second> | null {
  if (second.on && performance.now() - second.last > (held.size ? GONE_MS.pad : GONE_MS[second.on])) letGoSecond(); // a system may keep it to itself that a key was let go
  return second.on ? second : null;
}
export function letGoSecond() { Object.assign(second, { on: null, maker: null, index: -1, x: 0, y: 0 }); second.deeds.clear(); held.clear(); down = []; buzz = null; }
/** The controller in their hands shakes. */
export function rumbleSecond(strong: number, weak: number, ms: number) {
  if (second.on === 'pad') void buzz?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
}

const ready = () => { const s = useGameStore.getState(); return isInputLive(s, getInput().active) && !!GameMethods.playable?.(); };
const takes = (on: 'keys' | 'pad', maker: PadMaker | null = null, index = -1) => { if (second.on !== on) { letGoSecond(); Object.assign(second, { on, maker, index }); } second.last = performance.now(); };
const steer = () => {
  const x = +held.has('ArrowRight') - +held.has('ArrowLeft'), y = +held.has('ArrowUp') - +held.has('ArrowDown'), far = Math.hypot(x, y) || 1;
  second.x = x / far; second.y = y / far;
};
/** Their keys as they are printed on this keyboard, for the lines that tell of them. */
export const secondKeys = () => ({ leap: keyCap('Slash'), power: keyCap('Period'), next: keyCap('Comma') });
/** The player has laid something of their own there. */
const laidOn = (code: string) => Object.values(bindsNow()).includes(code === 'ShiftRight' ? 'ShiftLeft' : code);

/** A key of theirs, taken: true where it was one. An arrow begins it; the other keys are theirs only while they play. */
export function secondKey(e: KeyboardEvent): boolean {
  if (e.type === 'keyup') { if (!held.delete(e.code)) return false; steer(); second.last = performance.now(); return true; } // whatever else is held, and wherever they type now
  const { code } = e, arrow = /^Arrow(Up|Down|Left|Right)$/.test(code);
  if (!arrow && !(second.on === 'keys' && KEYS[code]) || e.metaKey || e.ctrlKey || e.altKey || laidOn(code) || isTextEntry(e.target)) return false;
  if (!ready()) { held.clear(); steer(); return false; }
  takes('keys');
  if (arrow) { held.add(code); steer(); } else if (!e.repeat) { held.add(code); second.deeds.add(KEYS[code]!); }
  return true;
}

/** Of the controllers that are plugged in, the ones that are the player's: all but the second one's. `first` is the one in the player's hands. */
export function notSecond(pads: readonly Gamepad[], first: Gamepad | null, firstUsed: number, now: number): readonly Gamepad[] {
  if (second.on === 'pad' && !pads.some((p) => p.index === second.index)) letGoSecond();
  if (first) own = first.index;
  if (second.on === 'pad' && second.index === own) {
    if (busyAt > takenAt + 200) own = -1; // both of them are at it
    else if (now - takenAt > OWN_MS) { letGoSecond(); return pads; }
  }
  if (second.on === 'pad' && now - busyAt > ALONE_MS && now - firstUsed > ALONE_MS && pads.some((p) => p.index === second.index && p.buttons.some((b) => b.pressed))) { letGoSecond(); return pads; }
  const one = pads.find((p) => p.index === own);
  if (one && now - busyAt < BESIDE_MS && one.buttons.some((b) => b.pressed)) {
    if (now - bothAt > BOTH_MS[1]) bothAt = now; else if (now - bothAt > BOTH_MS[0]) { own = -1; bothAt = -Infinity; }
  }
  for (const p of pads) {
    if (p.index === second.index || !p.buttons.some((b) => b.pressed) || !ready()) continue;
    if (first ? p.index !== first.index && now - firstUsed < WITH_MS : now - busyAt < BESIDE_MS && !(p.index === own && now - firstUsed < WITH_MS)) { takes('pad', makerOf(p.id), p.index); takenAt = now; down = p.buttons.map((b) => b.pressed); break; }
  }
  return second.on === 'pad' ? pads.filter((p) => p.index !== second.index) : pads;
}
/** The second one's controller, once a frame. */
export function readSecond(pads: readonly Gamepad[]) {
  const p = second.on === 'pad' ? pads.find((q) => q.index === second.index) : undefined;
  if (!p) return;
  buzz = p;
  const far = Math.hypot(p.axes[0] ?? 0, p.axes[1] ?? 0), k = far > DEAD ? Math.min(1, (far - DEAD) / (0.95 - DEAD)) / far : 0, now = p.buttons.map((b) => b.pressed);
  second.x = (p.axes[0] ?? 0) * k; second.y = -(p.axes[1] ?? 0) * k;
  for (const [i, deed] of BUTTONS) if (now[i] && !down[i] && ready()) second.deeds.add(deed);
  if (k || now.some(Boolean)) second.last = performance.now();
  down = now;
}

/** Their keys are heard before anybody else's, for as long as the page lives; returns what ends it. */
export function startSecondHands(): () => void {
  const key = (e: KeyboardEvent) => { if (secondKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); } else if (e.isTrusted) busyAt = performance.now(); };
  const busy = (e: Event) => { if (e.isTrusted) busyAt = performance.now(); };
  const away = () => { held.clear(); steer(); };
  window.addEventListener('keydown', key, true);
  window.addEventListener('keyup', key, true);
  window.addEventListener('mousemove', busy, { capture: true, passive: true });
  window.addEventListener('mousedown', busy, { capture: true, passive: true });
  const stay = onAway(away);
  return () => {
    letGoSecond();
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('keyup', key, true);
    window.removeEventListener('mousemove', busy, { capture: true });
    window.removeEventListener('mousedown', busy, { capture: true });
    stay();
  };
}

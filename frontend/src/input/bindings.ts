// bindings.ts: which key of the keyboard does what. The game knows a deed by the code of the key it is on from the first ('KeyE' is the guard), and
// keeps that name wherever the player lays it: whoever listens for keys asks `keyOf(event)`, never `event.code`, and whoever names one says
// `capOf('E')`. Two keys change places, so that a deed is never left without one, and none does two. Kept in this browser, for every world.
import { useSyncExternalStore } from 'react';
import { KEY_MAP, laysOn } from '../game/keyMap.ts';

/** The deeds that lie elsewhere now: the deed's own code, and the code of the key it is on. */
export type Binds = Readonly<Record<string, string>>;

const DEEDS: readonly string[] = KEY_MAP.flatMap((r) => laysOn(r).map(([code]) => code));
/** A key that reaches the game alone and tells when it is let go. Esc, the F keys and what is held with another are the browser's or the system's;
 *  Caps Lock says one press in two. */
const FREE = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow(Up|Down|Left|Right)|Bracket(Left|Right)|Intl\w+|Page(Up|Down)|Space|ShiftLeft|Tab|Enter|Backspace|Backquote|Minus|Equal|Backslash|Semicolon|Quote|Comma|Period|Slash|Insert|Delete|Home|End)$/;
/** The keys an open page is worked with: there they press, scroll and step, whatever the player has laid on them for play. */
export const PAGES = /^(Tab|Enter|NumpadEnter|Space|Arrow\w+|Page\w+|Home|End)$/;
/** Either Shift is Shift. */
const one = (code: string) => (code === 'ShiftRight' ? 'ShiftLeft' : code);

/** PURE. `deed` on `key`; what was there goes to the key that `deed` leaves. */
export function laid(binds: Binds, deed: string, key: string): Binds {
  const at = (d: string) => binds[d] ?? d, was = at(deed), other = DEEDS.find((d) => at(d) === key);
  const next = { ...binds, ...(other && { [other]: was }), [deed]: key };
  return Object.fromEntries(Object.entries(next).filter(([d, k]) => d !== k));
}
/** PURE. What storage held, one deed at a time: whatever it says, no two deeds end on one key. */
export const sound = (raw: unknown): Binds => Object.entries(raw && typeof raw === 'object' ? raw : {})
  .reduce<Binds>((b, [deed, key]) => (DEEDS.includes(deed) && typeof key === 'string' && FREE.test(key) ? laid(b, deed, key) : b), {});

const KEPT = 'crafty-keys';
let binds: Binds | null = null;
/** What each key that is not as it was does: a deed, or nothing. */
let does = new Map<string, string>();
const heard = new Set<() => void>();
/** Hear that a key has moved, or that what is printed on one is known. */
export const onKeys = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; };
const say = () => { for (const tell of heard) tell(); };

function set(next: Binds) {
  binds = next;
  does = new Map([...Object.keys(next).map((deed) => [deed, ''] as const), ...Object.entries(next).map(([deed, key]) => [key, deed] as const)]);
}
/** Read when first asked: a link that carries worlds (game/worldArrival.ts) may bring it after this file was read. */
export function bindsNow(): Binds {
  if (!binds) { try { set(sound(JSON.parse(localStorage.getItem(KEPT) ?? '{}'))); } catch { set({}); } }
  return binds!;
}
function keep(next: Binds) {
  set(next);
  try { localStorage.setItem(KEPT, JSON.stringify(next)); } catch { /* a private window keeps it for the visit */ }
  say();
}
/** Lay `deed` on the key pressed, and say what came of it: that key cannot be had, it is there already, or another deed was on it and has the old one. */
export function lay(deed: string, key: string): 'shut' | 'same' | 'swapped' | 'moved' {
  const was = bindsNow(), to = one(key), at = (d: string) => was[d] ?? d;
  if (!FREE.test(to)) return 'shut';
  if (at(deed) === to) return 'same';
  keep(laid(was, deed, to));
  return DEEDS.some((d) => at(d) === to) ? 'swapped' : 'moved';
}
/** Every deed where it was from the first. */
export const layAllBack = () => keep({});
export const useBinds = () => useSyncExternalStore(onKeys, bindsNow);

/** The controller's own presses, and the speed test's: they name the deed, wherever its key lies. */
const meant = new WeakSet<object>();
export function deedEvent(type: 'keydown' | 'keyup', code: string, key: string): KeyboardEvent {
  const e = new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true });
  meant.add(e);
  return e;
}

/** A row of choices numbered 1 to 9 is up (net/ui/CoopLayer.tsx): a digit chooses there, whatever else lies on it. */
let digits = false;
export const takeDigits = (taken: boolean) => { digits = taken; };
export const digitsUp = () => digits;

/** What a key does, by the code of the key that does it from the first; '' is a key whose deed has gone elsewhere. */
export function keyOf(e: Pick<KeyboardEvent, 'code'>): string {
  const code = one(e.code);
  if (meant.has(e) || digits && /^Digit[1-9]$/.test(code)) return code;
  bindsNow();
  return does.get(code) ?? code;
}

// What is printed on the keys. A French keyboard has A where the code says Q. Chrome and Edge can be asked; elsewhere each key says it as it is
// first pressed. A letter of another alphabet stands beside a Latin one, which is the one the game's words use.
const printed = new Map<string, string>();
const CAPS: Readonly<Record<string, string>> = {
  ShiftLeft: 'Shift', ArrowUp: '\u2191', ArrowDown: '\u2193', ArrowLeft: '\u2190', ArrowRight: '\u2192', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins', Delete: 'Del',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};
const plainCap = (code: string) => CAPS[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
export const keyCap = (code: string) => printed.get(code) ?? plainCap(code);
/** @internal Exported for its test. */
export function learn(code: string, char: string) {
  if (!FREE.test(code) || /^(Digit|Numpad|Space)/.test(code) || !/^[!-~\u00a1-\u024f]$/.test(char)) return;
  const cap = char.toUpperCase().length === 1 ? char.toUpperCase() : char;
  if (keyCap(code) === cap) return;
  printed.set(code, cap);
  say();
}

/** The key that does what `name` does from the first, as it is printed: 'E', 'Shift', or several, 'WASD'. What is no key of the player's to move,
 *  the mouse or Esc, is as it is. */
export function capOf(name: string): string {
  const at = (deed: string) => keyCap(bindsNow()[deed] ?? deed);
  if (name === 'WASD' || name === '1\u20134') {
    const caps = (name === 'WASD' ? ['KeyW', 'KeyA', 'KeyS', 'KeyD'] : ['Digit1', 'Digit2', 'Digit3', 'Digit4']).map(at);
    return caps.join('') === '1234' ? name : caps.join(caps.every((c) => c.length === 1) ? '' : ' ');
  }
  if (name.includes(', ')) return name.split(', ').map(capOf).join(', ');
  return at(/^[A-Z]$/.test(name) ? `Key${name}` : /^\d$/.test(name) ? `Digit${name}` : name === 'Shift' ? 'ShiftLeft' : name);
}

/** The next key pressed goes to `tell` and nowhere else; with Esc it is null. Returns the way to stop. */
let asked: ((code: string | null) => void) | null = null;
export function askKey(tell: (code: string | null) => void): () => void {
  asked = tell;
  return () => { if (asked === tell) asked = null; };
}
if (typeof window !== 'undefined') {
  let spent = '';
  const stop = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
  // Before every other ear: this file is read before any of them is mounted.
  window.addEventListener('keydown', (e) => {
    if (e.isTrusted && e.key?.length === 1 && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) learn(e.code, e.key);
    if (!asked || meant.has(e)) return;
    // Pressed with one of these it is the browser's, and does there what it always does.
    if (!/^(Control|Alt|Meta)/.test(e.code) && (e.ctrlKey || e.altKey || e.metaKey)) return;
    stop(e);
    if (e.repeat || !e.code) return;
    spent = e.code;
    asked(e.code === 'Escape' ? null : e.code);
  }, true);
  // Let go, Space would press the button that asked, which still has the focus.
  window.addEventListener('keyup', (e) => { if (spent && e.code === spent) { spent = ''; stop(e); } }, true);
  void (navigator as { keyboard?: { getLayoutMap?: () => Promise<Iterable<[string, string]>> } }).keyboard?.getLayoutMap?.().then((map) => { for (const [code, char] of map) learn(code, char); }, () => {});
}

/**
 * What the player is asking for this moment, whatever they ask with: the keys and the mouse (Components.jsx) and the touch pads
 * (ui/TouchControls.jsx) write the same intents, and what acts on them cannot tell which.
 *
 * Read it with getInput() inside the frame loop, never from React state: it is one object for the life of the page and
 * changes many times a second. `active` is whether input is live at all (the pointer is locked, or the touch layer has it);
 * that one changes seldom, so React may subscribe to it (useActiveInput.js).
 */

/**
 * Every intent. What is not plain from its name:
 *  - `roar`, `grab`, `snare`, `imbue`: the four Aspect verbs, read each frame by their own machines in the player's loop.
 *  - `forcePlace`: held while C is down; the click's router reads it (input/verbRouter.js).
 *  - `kite`: the jump key as the finger has it. `jump` is spent by a jump and raised again by the key's repeat; this is down at
 *    a real press alone, and the kite opens and folds on it (travel/).
 *  - `hook`: the grappling hook's key or button, down while it is held.
 */
export const INTENT_KEYS = Object.freeze(['moveF', 'moveB', 'moveL', 'moveR', 'jump', 'dodge', 'roar', 'grab', 'snare', 'imbue', 'forcePlace', 'kite', 'hook'] as const);
export type Intent = typeof INTENT_KEYS[number];
export type Input = { active: boolean } & Record<Intent, boolean>;

const _state = { active: false, ...Object.fromEntries(INTENT_KEYS.map((k) => [k, false])) } as Input;

/** Who hears that `active` changed. */
const _subs = new Set<() => void>();

/** The live intents: the same object every call. */
export const getInput = (): Readonly<Input> => _state;

/** Intents raised since they were last taken: a tap that began and ended between two frames is in here and nowhere else. */
const _pressed = new Set<Intent>();

/** Raise or drop one intent. A name that is not one throws. */
export function setIntent(key: Intent, val: unknown) {
  if (!INTENT_KEYS.includes(key)) throw new Error('unknown intent: ' + key);
  if (val && !_state[key]) _pressed.add(key);
  _state[key] = !!val;
}

/** Whether `key` was pressed since the last call for it. */
export const takePress = (key: Intent) => _pressed.delete(key);

/** Open or close input. Those who listen hear only a change. */
export function setActive(v: unknown) {
  const next = !!v;
  if (_state.active === next) return;
  _state.active = next;
  for (const cb of _subs) cb();
}

/** Hear every change of `active`; returns the unsubscribe. */
export function subscribeActive(cb: () => void) {
  _subs.add(cb);
  return () => _subs.delete(cb);
}

/** `active`, for useSyncExternalStore. */
export const getActiveSnapshot = () => _state.active;

/** Everything dropped and input closed. */
export function resetInput() {
  clearHeldIntents();
  _pressed.clear();
  setActive(false);
}

/**
 * Drop every held intent and leave `active` alone. For a window that lost focus: the browser gives a held key's release to
 * whoever has focus now, so without this the player walks on after an alt-tab.
 */
export function clearHeldIntents() {
  for (const k of INTENT_KEYS) _state[k] = false;
}

/** Whether a row of choices numbered 1 to 9 is up (net/ui/CoopLayer.jsx), so that a digit chooses there and picks no spell. */
let digits = false;
export const takeDigits = (taken: boolean) => { digits = taken; };
export const digitsTaken = () => digits;

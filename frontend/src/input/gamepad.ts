// gamepad.ts: a controller plays the whole game. In play a button does what its key or its side of the mouse does (input/pad.ts says which),
// by the very events those send, so nothing downstream knows the difference; the sticks walk and look by themselves. In a menu the
// D-pad and the left stick move from control to control, A presses, B goes back, and the right stick reads down a list. It is asked once a frame, and only
// once one is plugged in.
import { GameMethods } from '../GameMethods.ts';
import type { GameState } from '../store/gameState.ts';
import type { playerFight } from '../fight/playerFight.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { deedEvent } from './bindings.ts';
import { isInputLive } from './inputLive.ts';
import { getInput, setActive, setStick } from './inputState.ts';
import { onAway } from './letGo.ts';
import { notSecond, readSecond, secondHands } from './secondHands.ts';
import { pressWentTo } from './ownPress.ts';
import { makerOf, padHeld, padPresses, setPadHeld } from './pad.ts';
import { releasePointerLock, requestGameLock } from './pointerLock.ts';

/** The buttons as the browser numbers them on every controller it knows ("standard" mapping). */
export const B = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;
const COUNT = 16;

/** What the scene lends the controller while it is up. The controller works the title, which comes before any of that code: it only
 *  knows what it is lent. */
export const padPlay: {
  look: ((px: number, py: number) => void) | null;
  heavy: ((at: number) => void) | null;
  fight: Pick<typeof playerFight, 'ready' | 'foes'> | null;
  /** Tiles are up over the play (the friends' greetings), and this puts them away: till then the D-pad goes over them, south takes one and east
   *  is this. The sticks and the rest are still the fight's. */
  tiles: (() => void) | null;
  /** Whether a friend asks something: the D-pad's up then says no, as its down says yes. */
  asked: (() => boolean) | null;
  /** Whether the talk key would do something from here: someone to talk to, a chest, the fire, a line in the water. */
  near: (() => boolean) | null;
} = { look: null, heavy: null, fight: null, tiles: null, asked: null, near: null };

/** Pressed on its own, held as long as the button is. */
const KEY: Readonly<Record<number, string>> = { [B.south]: 'Space', [B.east]: 'ShiftLeft', [B.north]: 'KeyQ', [B.select]: 'Tab', [B.up]: 'KeyV', [B.down]: 'KeyO', [B.left]: 'KeyY', [B.right]: 'KeyN' };
const WAYS: Readonly<Record<number, Way>> = { [B.up]: 'up', [B.down]: 'down', [B.left]: 'left', [B.right]: 'right' };
/** With the left trigger down the four buttons are the four elements, as they lie on the powers' own rose; down is the map. */
const SECOND: Readonly<Record<number, string>> = { [B.south]: 'Digit1', [B.west]: 'Digit2', [B.north]: 'Digit3', [B.east]: 'Digit4', [B.down]: 'KeyM', [B.select]: 'KeyI' };
const TAP_MS = 230;
/** The left trigger, let go this soon with no element chosen, throws the last one again: a trigger pulled calmly takes half a second. Held longer it was for a choice. */
const PULL_MS = 600;
/** How fast a stick held right over turns the view, pixels of a mouse a second; and how much more once it has been held there a while. */
const TURN = 1700, TILT = 1050, SPIN = 0.45, SPIN_S = 0.45;
const REPEAT_FIRST_MS = 380, REPEAT_MS = 120;
/** How fast the right stick reads on in a menu, pixels a second. */
const READ = 1100;

const NAMES: Readonly<Record<string, string>> = { Space: ' ', ShiftLeft: 'Shift', Tab: 'Tab', Escape: 'Escape' };
function key(type: 'keydown' | 'keyup', code: string) {
  (document.activeElement ?? document.body).dispatchEvent(deedEvent(type, code, NAMES[code] ?? code.slice(-1).toLowerCase()));
}
const tap = (code: string) => { key('keydown', code); key('keyup', code); };
const mouse = (type: 'mousedown' | 'mouseup', button: number) => { const e = new MouseEvent(type, { button, bubbles: true, cancelable: true }); padPresses.add(e); window.dispatchEvent(e); };

/** A stick without its middle, where none rests quite still, and slow near it. */
export function eased(x: number, y: number, dead: number, power: number): { x: number; y: number; far: number } {
  const len = Math.hypot(x, y);
  if (len <= dead) return { x: 0, y: 0, far: 0 };
  const far = Math.min(1, (len - dead) / (0.96 - dead)), k = Math.pow(far, power) / len;
  return { x: x * k, y: y * k, far };
}

export class PadReader {
  private down: boolean[] = Array<boolean>(COUNT).fill(false);
  /** What each held button has begun, and what ends it. */
  private readonly ends = new Map<number, () => void>();
  /** Held since before the screen changed, or its press has done its work: it does nothing until it is let go. */
  private readonly stale = new Set<number>();
  private playing = false;
  private since: number[] = Array<number>(COUNT).fill(0);
  private cast = false;
  /** The left bumper that is down raised the guard. */
  private guards = false;
  /** Its own stick walks: only then is the walk this reader's, or one lying on the table would hold a thumb's still. */
  private walks = false;
  private bound = false;
  private full = 0;
  private stepAt = 0;
  private stepWay = '';
  /** The control the ring was on last, the page it is on and where it lay: what is worn, sold or used up takes its button with it. */
  private ring: { el: HTMLElement; page: Element | null; at: DOMRect } | null = null;

  /** One frame. `at` ms, `dt` seconds. */
  read(pad: Pick<Gamepad, 'buttons' | 'axes' | 'id'>, at: number, dt: number, state: Partial<GameState>) {
    const now = Array.from({ length: COUNT }, (_, i) => { const b = pad.buttons[i]; return !!b && (b.pressed || b.value > (this.down[i] ? 0.25 : 0.4)); });
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes, walk = eased(lx, ly, 0.16, 1), look = eased(rx, ry, 0.12, 1.8);
    if (now.some((on, i) => on && !this.down[i]) || walk.far > 0.3 || look.far > 0.3) setPadHeld(makerOf(pad.id));
    const live = isInputLive(state, getInput().active);
    if (live !== this.playing) { this.letGo(); this.playing = live; now.forEach((on, i) => { if (on && this.down[i]) this.stale.add(i); }); if (live && this.guards && now[B.l1]) { this.stale.delete(B.l1); this.hold(B.l1, 'KeyE'); } } // a film is no reason to stand there with the guard down
    const tiles = live && padHeld() && !now[B.l2] ? padPlay.tiles : null;
    const fresh = (i: number) => now[i] && !this.down[i], up = (i: number) => !now[i] && this.down[i];
    for (let i = 0; i < COUNT; i++) {
      if (fresh(i)) { this.since[i] = at; if (live && !(tiles && choose(i, tiles))) this.press(i, at, now); }
      if (up(i)) { if (live && !this.stale.has(i)) this.lift(i, at); this.ends.get(i)?.(); this.ends.delete(i); this.stale.delete(i); if (i === B.l1) this.guards = false; }
    }
    if (live) {
      if (walk.far > 0.05 || this.walks) setStick(walk.x, -walk.y);
      this.walks = walk.far > 0.05;
      this.full = look.far > 0.97 ? this.full + dt : 0;
      const spin = 1 + SPIN * Math.min(1, Math.max(0, this.full - 0.12) / SPIN_S);
      if (look.far) padPlay.look?.(look.x * TURN * spin * dt, look.y * TILT * dt);
      // Held where nothing is at hand, or on a weakened monster, it binds and braids; let go sooner it talks and opens.
      if (now[B.west] && !this.stale.has(B.west) && !this.bound && !this.ends.has(B.west) && at - this.since[B.west] >= TAP_MS) { this.bound = true; this.hold(B.west, 'KeyX'); }
    } else if (state.missionShot) {
      if (fresh(B.south) || fresh(B.east) || fresh(B.start)) tap('Space'); // go on: a film hears keys, a click and a finger (missions/ShotView.tsx)
    } else if (padHeld()) { this.menu(now, fresh, walk, at); if (look.far) readOn(look.x * READ * dt, look.y * READ * dt); }
    this.down = now;
  }

  /** The button in hand went away under the player's thumb: the ring goes to what lies nearest to where it was, on the same page. */
  private keepRing() {
    const here = document.activeElement as HTMLElement | null, { ring } = this;
    if (here && here !== document.body && here.matches(CONTROLS)) this.ring = { el: here, page: here.closest(PAGE), at: here.getBoundingClientRect() };
    else if (ring) {
      this.ring = null;
      const next = (ring.page ? ring.page.isConnected : !document.querySelector(PAGE)) ? closest(ring.at) : undefined;
      if (next) { next.focus(); pressWentTo(next); }
    }
  }

  /** Everything it holds is let go: the screen changed, or it was unplugged. */
  letGo() {
    for (const end of this.ends.values()) end();
    this.ends.clear();
    this.cast = this.bound = false;
    if (this.walks) setStick(0, 0);
    this.walks = false;
  }

  private hold(i: number, code: string) { key('keydown', code); this.ends.set(i, () => key('keyup', code)); }

  private press(i: number, at: number, now: readonly boolean[]) {
    const store = useGameStore.getState(), { fight } = padPlay;
    if (now[B.l2] && SECOND[i]) { this.cast = true; this.hold(i, SECOND[i]); return; }
    // And the bumper beside it builds where a monster or a full chest would take the press.
    if (now[B.l2] && i === B.l1) {
      this.cast = true;
      key('keydown', 'KeyC'); mouse('mousedown', 2);
      this.ends.set(i, () => { mouse('mouseup', 2); key('keyup', 'KeyC'); });
      return;
    }
    if (i === B.r1) { mouse('mousedown', 0); this.ends.set(i, () => mouse('mouseup', 0)); return; }
    if (i === B.r2) {
      // The trigger is the great blow by itself: no light one first, and let go early it still comes round.
      if (!fight?.ready || !padPlay.heavy) { this.hold(i, 'KeyT'); return; }
      padPlay.heavy(at);
      this.ends.set(i, () => useGameStore.getState().releasePrimary?.('key', performance.now()));
      return;
    }
    if (i === B.l1) {
      if (fight?.ready && !store.beastFormActive && fight.foes.threatens()) { this.guards = true; this.hold(i, 'KeyE'); return; }
      mouse('mousedown', 2); this.ends.set(i, () => mouse('mouseup', 2));
      return;
    }
    if (i === B.l2) { this.cast = false; return; }
    if (i === B.west) {
      this.bound = false;
      // A line in the water has the hands: a press strikes, and held it reels. What the screen offers to do here it does at once too, however slowly the button is pressed.
      if (GameMethods.fishing?.out() || (!store.targetEntity?.binds && padPlay.near?.())) this.hold(i, 'KeyG');
      return;
    }
    if ((i === B.l3 || i === B.r3) && now[B.l3] && now[B.r3]) { tap('KeyR'); this.stale.add(B.l3).add(B.r3); return; } // and no more: two thumbs never come up together
    if (i === B.start) { releasePointerLock(); setActive(false); return; }
    // With the trigger down the D-pad turns through what is in hand.
    if (now[B.l2] && (i === B.left || i === B.right)) { this.cast = true; window.dispatchEvent(new WheelEvent('wheel', { deltaY: i === B.right ? 100 : -100 })); return; }
    if (now[B.l2] && i === B.up) { this.cast = true; this.hold(i, 'KeyU'); return; } // what was just won goes on (ui/hud/Prize.tsx)
    if (KEY[i]) this.hold(i, i === B.up && padPlay.asked?.() ? 'KeyP' : KEY[i]);
  }

  private lift(i: number, at: number) {
    const held = at - this.since[i];
    if (i === B.l2 && held < PULL_MS && !this.cast) tap('KeyF'); // the last element again
    if (i === B.west && held < TAP_MS && !this.bound && !this.ends.has(i)) tap('KeyG');
    if (i === B.r3 && held < TAP_MS) tap('KeyZ'); // a drink
    if (i === B.l3 && held < TAP_MS) tap('KeyL'); // eyes on the great one
  }

  private menu(now: readonly boolean[], fresh: (i: number) => boolean, stick: { x: number; y: number }, at: number) {
    this.keepRing();
    if (fresh(B.east) || fresh(B.start)) { tap('Escape'); return; }
    if (fresh(B.l1)) tap('KeyQ');
    if (fresh(B.r1)) tap('KeyE');
    if (fresh(B.select)) tap('Tab');
    const way: Way | '' = now[B.up] || stick.y < -0.55 ? 'up' : now[B.down] || stick.y > 0.55 ? 'down' : now[B.left] || stick.x < -0.55 ? 'left' : now[B.right] || stick.x > 0.55 ? 'right' : '';
    if (way !== this.stepWay) { this.stepWay = way; if (way) { step(way); this.stepAt = at + REPEAT_FIRST_MS; } } else if (way && at >= this.stepAt) { step(way); this.stepAt = at + REPEAT_MS; }
    if (fresh(B.south)) {
      window.dispatchEvent(new PointerEvent('pointerdown')); // a press like any other to whoever waits for the hands to be still
      take();
    }
  }
}

type Way = 'up' | 'down' | 'left' | 'right';
const PAGE = '[role="dialog"], [role="alertdialog"]';
const CONTROLS = 'button, a[href], input, select, textarea, [role="tab"], [role="slider"], [tabindex="0"]';

/** Whether a player could press it now: it is drawn, on, and nothing lies over it. What is scrolled out of its list counts, for a step brings it in. */
function reachable(el: HTMLElement): boolean {
  if ((el as HTMLButtonElement).disabled || el.closest('[aria-hidden="true"], [inert], [data-touch-layer]')) return false;
  let r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  let seen: Element = el;
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (up.scrollHeight <= up.clientHeight + 1 && up.scrollWidth <= up.clientWidth + 1) continue;
    const b = up.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if ((x < b.left || x > b.right || y < b.top || y > b.bottom) && /auto|scroll/.test(getComputedStyle(up).overflow)) { r = b; seen = up; }
  }
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && (seen.contains(top) || top.contains(seen));
}
const controls = () => [...document.querySelectorAll<HTMLElement>(CONTROLS)].filter(reachable);
const first = () => { const all = controls(); return all.find((el) => el.matches('[autofocus], .btn-primary')) ?? all.find((el) => !el.matches('.menu-close, .counter-close')) ?? all[0]; };

/** The next control that way: near along it, and hardly off to the side. Exported for its test. */
export function nearest(from: DOMRect, way: Way, all: readonly { r: DOMRect }[]): number {
  let best = -1, least = Infinity;
  all.forEach(({ r }, i) => {
    const flat = way === 'left' || way === 'right';
    const ahead = way === 'up' ? from.top - r.bottom : way === 'down' ? r.top - from.bottom : way === 'left' ? from.left - r.right : r.left - from.right;
    const mid = way === 'up' ? from.top + from.height / 2 - r.top - r.height / 2 : way === 'down' ? r.top + r.height / 2 - from.top - from.height / 2 : way === 'left' ? from.left + from.width / 2 - r.left - r.width / 2 : r.left + r.width / 2 - from.left - from.width / 2;
    if (mid <= 1 || ahead < -Math.min(flat ? r.width : r.height, flat ? from.width : from.height) / 2) return;
    const aside = flat ? Math.max(0, r.top - from.bottom, from.top - r.bottom) + Math.abs(r.top + r.height / 2 - from.top - from.height / 2) * 0.3 : Math.max(0, r.left - from.right, from.left - r.right) + Math.abs(r.left + r.width / 2 - from.left - from.width / 2) * 0.3;
    const cost = Math.max(0, ahead) + aside * 2;
    if (cost < least) { least = cost; best = i; }
  });
  return best;
}

/** The control whose middle is nearest to that of `at`. */
function closest(at: DOMRect): HTMLElement | undefined {
  const far = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - at.left - at.width / 2, r.top + r.height / 2 - at.top - at.height / 2); };
  return controls().map((el) => ({ el, d: far(el) })).sort((a, b) => a.d - b.d)[0]?.el;
}

function step(way: Way) {
  const here = document.activeElement as HTMLElement | null;
  if (here instanceof HTMLInputElement && here.type === 'range' && (way === 'left' || way === 'right')) {
    const was = here.value;
    if (way === 'right') here.stepUp(); else here.stepDown();
    if (here.value !== was) for (const type of ['input', 'change']) here.dispatchEvent(new Event(type, { bubbles: true }));
    return;
  }
  const all = controls(), at = here && all.includes(here) ? here : null;
  const others = all.filter((el) => el !== at).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const next = at ? others[nearest(at.getBoundingClientRect(), way, others)]?.el : first();
  next?.focus();
  next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** The list that the ring is in goes `by` pixels on, or every one of the page: the Journal and the Feats are all words, and have no control to step to that would bring the rest in. */
function readOn(aside: number, by: number) {
  const page = [...document.querySelectorAll<HTMLElement>(PAGE)].at(-1);
  if (!page) return;
  const board = page.querySelector('[data-pad-board]'); // a map, which it moves over
  if (board) { board.dispatchEvent(new CustomEvent('pad-pan', { detail: { x: aside, y: by } })); return; }
  if (aside) page.querySelector('[data-pad-turn]')?.dispatchEvent(new CustomEvent('pad-turn', { detail: aside })); // the hero in the bag, who turns about
  const lists = [page, ...page.querySelectorAll<HTMLElement>('*')].filter((el) => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY));
  const own = lists.filter((el) => el !== page && el.contains(document.activeElement));
  for (const el of own.length ? own : lists) el.scrollTop += by;
}

/** Press the control in hand, or take one in hand first: a page that has just come up holds the focus itself, and is none. */
function take() {
  const here = document.activeElement as HTMLElement | null;
  if (here && controls().includes(here)) here.click(); else first()?.focus();
}
/** Whether button `i` was for the tiles that `close` puts away. */
function choose(i: number, close: () => void) {
  if (WAYS[i]) step(WAYS[i]); else if (i === B.south) take(); else if (i === B.east) close(); else return false;
  return true;
}

let held: Gamepad | null = null;
/** The hands feel it: `strong` the low motor and `weak` the high one, 0 to 1. Nothing where no controller is held. */
export function rumble(strong: number, weak: number, ms: number) {
  if (!padHeld() || !held?.vibrationActuator) return;
  void held.vibrationActuator.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
}

/** Listens for controllers for as long as the page lives; returns what ends it. */
export function startPads(): () => void {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return () => {};
  const reader = new PadReader();
  let raf = 0, last = 0;
  // A wheel or a flight stick lays its axes out its own way, and one that rests at its end would spin the view.
  const pressed = (p: Gamepad) => p.buttons.some((b) => b.pressed);
  let usedAt = -Infinity;
  const pick = () => { const every = navigator.getGamepads().filter((p): p is Gamepad => !!p?.connected && p.mapping === 'standard'), all = notSecond(every, padHeld() ? held : null, usedAt, performance.now()); readSecond(every); return all.find(pressed) ?? all.find((p) => p.index === held?.index) ?? all[0] ?? null; };
  const frame = (at: number) => {
    const was = held;
    held = pick();
    // The one in the hands is gone: play stops, though another lies on the sofa, till that one is taken up.
    if (!held || was && held.index !== was.index && !pressed(held)) { reader.letGo(); rest(); setPadHeld(null); }
    if (!held && !secondHands()) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    if (!held) return;
    if (pressed(held) || held.axes.some((a) => Math.abs(a) > 0.3)) usedAt = performance.now();
    const dt = Math.min(0.1, (at - last) / 1000);
    last = at;
    reader.read(held, performance.now(), dt, useGameStore.getState());
  };
  // Nobody holds it, or nobody looks: play stops, as it does when the pointer is let go.
  const rest = () => { if (padHeld() && getInput().active && !document.pointerLockElement) setActive(false); };
  const begin = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  // A real key, click or finger takes the game back. Under a mouse the pointer has to be locked for the look to turn.
  let loose = false;
  const other = (e: Event) => {
    if (!e.isTrusted) return;
    if (padHeld()) { setPadHeld(null); loose = true; }
    if (!loose || e instanceof PointerEvent && e.pointerType !== 'mouse') { loose = false; return; }
    if (!getInput().active || document.pointerLockElement) loose = false; else requestGameLock(useGameStore.getState());
  };
  const opts = { capture: true, passive: true };
  window.addEventListener('gamepadconnected', begin);
  const stay = onAway(rest);
  window.addEventListener('keydown', other, opts);
  window.addEventListener('pointerdown', other, opts);
  if (navigator.getGamepads().some(Boolean)) begin();
  return () => {
    cancelAnimationFrame(raf);
    reader.letGo();
    window.removeEventListener('gamepadconnected', begin);
    stay();
    window.removeEventListener('keydown', other, opts);
    window.removeEventListener('pointerdown', other, opts);
  };
}

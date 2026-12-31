// @vitest-environment jsdom
// A controller plays by the same presses the keys and the mouse send, and walks a menu by where things lie.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameMethods } from '../GameMethods.ts';
import { setTouchStrings, t } from '../i18n/i18n.ts';
import { TOUCH_STRINGS } from '../i18n/touchStrings.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { installPrimaryMouse } from './compatMouse.ts';
import { B, eased, nearest, padPlay, PadReader, startPads } from './gamepad.ts';
import { getInput, resetInput, setActive, setStick } from './inputState.ts';
import { DOUBLE_MS, ownPress } from './ownPress.ts';
import { keyName, padForKey, padHeld, setPadHeld } from './pad.ts';

const pad = (buttons: number[] = [], axes = [0, 0, 0, 0], id = 'Xbox Wireless Controller') => ({ id, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), touched: false, value: buttons.includes(i) ? 1 : 0 })) }) as unknown as Gamepad;
let at = 0, said: string[] = [], reader: PadReader;
const hear = (e: Event) => { said.push(e instanceof KeyboardEvent ? `${e.type === 'keydown' ? '+' : '-'}${e.code}` : `${e.type === 'mousedown' ? '+' : '-'}mouse${(e as MouseEvent).button}`); };
const read = (buttons: number[] = [], axes?: number[], ms = 16) => { at += ms; reader.read(pad(buttons, axes), at, ms / 1000, useGameStore.getState()); };
const heard = () => { const s = said.join(' '); said = []; return s; };

beforeEach(() => {
  reader = new PadReader(); said = [];
  for (const t of ['keydown', 'keyup', 'mousedown', 'mouseup']) window.addEventListener(t, hear);
  useGameStore.setState({ isAlive: true, gameStarted: true });
  setActive(true);
  read();
});
afterEach(() => { for (const t of ['keydown', 'keyup', 'mousedown', 'mouseup']) window.removeEventListener(t, hear); reader.letGo(); resetInput(); setPadHeld(null); useGameStore.setState({ missionShot: null, targetEntity: null }); padPlay.look = padPlay.heavy = padPlay.fight = padPlay.near = null; delete GameMethods.fishing; document.body.innerHTML = ''; });

describe('in play', () => {
  it('a button is its key, for as long as it is held', () => {
    read([B.south]); read([B.south]);
    expect(heard()).toBe('+Space');
    read();
    expect(heard()).toBe('-Space');
    read([B.r1]); read();
    expect(heard()).toBe('+mouse0 -mouse0');
  });
  it('its first press after a finger on the glass strikes, and is not taken for that finger\'s echo', () => {
    const pressed: number[] = [], mouse = installPrimaryMouse({ pressPrimary: (b) => { pressed.push(b); return 'attack'; }, releaseHeavySwing() {}, now: () => performance.now() });
    window.dispatchEvent(new Event('touchend')); // Resume
    read([B.r1]); read();
    mouse.remove();
    expect(pressed).toEqual([0]);
  });
  it('the left trigger makes the four buttons the four elements, and by itself throws the last one', () => {
    read([B.l2]); read([B.l2, B.west]); read([B.l2]); read();
    expect(heard()).toBe('+Digit2 -Digit2');
    read([B.l2]); read([B.l2], undefined, 300); read();
    expect(heard()).toBe('+KeyF -KeyF');
    read([B.l2]); read([B.l2], undefined, 900); read(); // looked for one, and thought better of it
    expect(heard()).toBe('');
  });
  it('both sticks wake the Heart, and whichever thumb comes up first neither drinks nor looks for a foe; each by itself does', () => {
    for (const first of [B.r3, B.l3]) for (const last of [B.l3, B.r3]) {
      read([first]); read([B.l3, B.r3]); read([B.l3, B.r3]); read([last]); read();
      expect(heard()).toBe('+KeyR -KeyR');
    }
    read([B.r3]); read();
    expect(heard()).toBe('+KeyZ -KeyZ');
    read([B.l3]); read();
    expect(heard()).toBe('+KeyL -KeyL');
  });
  it('X talks at a tap and binds when held', () => {
    read([B.west]); read();
    expect(heard()).toBe('+KeyG -KeyG');
    read([B.west]); read([B.west], undefined, 300); read();
    expect(heard()).toBe('+KeyX -KeyX');
  });
  it('with a line in the water X is the reel for as long as it is held', () => {
    GameMethods.fishing = { out: () => true } as unknown as typeof GameMethods.fishing;
    read([B.west]); read([B.west], undefined, 900);
    expect(heard()).toBe('+KeyG');
    read();
    expect(heard()).toBe('-KeyG');
  });

  it('X pressed slowly beside someone to talk to talks and braids nobody, but binds a weakened monster that is looked at', () => {
    padPlay.near = () => true;
    read([B.west]);
    expect(heard()).toBe('+KeyG');
    read([B.west], undefined, 300); read();
    expect(heard()).toBe('-KeyG');
    useGameStore.setState({ targetEntity: { id: 1, type: 'zombie', health: 5, maxHealth: 100, isAlly: false, binds: true } });
    read([B.west]); read([B.west], undefined, 300); read();
    expect(heard()).toBe('+KeyX -KeyX');
    read([B.west]); read();
    expect(heard()).toBe('+KeyG -KeyG');
  });
  it('every hint of a key names the buttons that send it', () => {
    padPlay.fight = { ready: true, foes: { threatens: () => true } } as unknown as typeof padPlay.fight; // near a foe the left bumper guards
    const SENDS: Record<string, string> = { Space: 'Space', Shift: 'ShiftLeft', Tab: 'Tab', LMB: 'mouse0', RMB: 'mouse2' };
    for (const key of ['Space', 'Shift', 'G', 'X', 'Q', 'LMB', 'E', 'RMB', 'T', 'F', '1', '2', '3', '4', 'R', 'Tab', 'V', 'O', 'Y', 'N', 'Z', 'M', 'I', 'C']) {
      if (key === 'RMB') padPlay.fight = null;
      const held = padForKey(key)!.filter((b) => b !== '+').map((b) => B[b as keyof typeof B]);
      const press = (ms: number) => { held.forEach((_, i) => read(held.slice(0, i + 1))); read(held, undefined, ms); read(); };
      press(16); press(300);
      expect(heard(), key).toContain(`+${SENDS[key] ?? (/\d/.test(key) ? `Digit${key}` : `Key${key}`)}`);
    }
  });
  it('the sticks walk every way at every pace, and look', () => {
    const look = padPlay.look = vi.fn();
    read([], [0.35, -0.35, 1, 0]);
    const s = getInput().stick!;
    expect(s.x).toBeCloseTo(s.y); expect(Math.hypot(s.x, s.y)).toBeLessThan(0.6);
    expect([getInput().moveF, getInput().moveR]).toEqual([true, true]);
    expect(look.mock.calls[0][0]).toBeGreaterThan(10);
    read([], [0.05, 0.03, 0.04, 0]); // at rest, and not quite in its middle
    expect(getInput().stick).toBeNull();
    expect(look).toHaveBeenCalledTimes(1);
  });
  it('lying idle beside a player on the glass, it leaves the walk to the thumb', () => {
    setStick(0, 1);
    read(); read();
    expect(getInput()).toMatchObject({ moveF: true, stick: { x: 0, y: 1 } });
    read([], [0, -1, 0, 0]); setActive(false); read(); // its own walk does end with a panel
    expect(getInput().stick).toBeNull();
  });
  it('A, B or Start ends a filmed moment, and that press does nothing in the game it comes back to', () => {
    for (const button of [B.south, B.east, B.start]) {
      useGameStore.setState({ missionShot: { at: 0, cuts: [] } });
      read(); read([button]);
      expect(heard(), `button ${button}`).toBe('+Space -Space');
      useGameStore.setState({ missionShot: null }); // what the film does with it (missions/ShotView.tsx)
      read([button]); read([button]); read();
      expect(heard(), `button ${button}, the film over`).toBe('');
    }
  });
  it('a guard held through a film is up again after it', () => {
    padPlay.fight = { ready: true, foes: { threatens: () => true } } as unknown as typeof padPlay.fight;
    read([B.l1]);
    setActive(false); read([B.l1]);
    expect(heard()).toBe('+KeyE -KeyE');
    setActive(true); read([B.l1]); read([B.l1]);
    expect(heard()).toBe('+KeyE');
    read();
    expect(heard()).toBe('-KeyE');
  });
  it('lets everything go when a panel comes up, and what is still held then does nothing there', () => {
    document.body.innerHTML = '<button>x</button>';
    read([B.r1, B.south]); heard();
    setActive(false);
    read([B.r1, B.south]); read([B.r1, B.south]);
    expect(heard().split(' ').sort()).toEqual(['-Space', '-mouse0']);
    read();
    expect(heard()).toBe('');
  });
});

describe('a menu', () => {
  const at_ = (x: number, y: number) => ({ r: { left: x, right: x + 100, top: y, bottom: y + 30, width: 100, height: 30 } as DOMRect });
  it('steps to what lies that way, in rows and in columns', () => {
    const all = [at_(0, 0), at_(120, 0), at_(0, 50), at_(120, 50), at_(260, 400)];
    const from = (i: number, way: 'up' | 'down' | 'left' | 'right') => { const rest = all.filter((_, k) => k !== i), n = nearest(all[i].r, way, rest); return n < 0 ? -1 : all.indexOf(rest[n]); };
    expect([from(0, 'right'), from(0, 'down'), from(3, 'left'), from(3, 'up'), from(3, 'down'), from(0, 'left')]).toEqual([1, 2, 2, 1, 4, -1]);
  });
  it('A takes the page\'s main button in hand when the page itself has the focus, never its X, and presses it next', () => {
    document.body.innerHTML = '<div role="dialog" tabindex="-1"><button class="counter-close">X</button><button id="look">Look</button><button id="buy" class="btn-primary">Buy</button></div>';
    const box = document.querySelector<HTMLElement>('[role="dialog"]')!, buy = document.getElementById('buy') as HTMLButtonElement, clicks = vi.fn();
    // No layout here: each control has a place of its own, and the page is all of it.
    const layout = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { const i = [...box.children].indexOf(this); return (i < 0 ? { left: 0, top: 0, width: 900, height: 900 } : { left: 10, top: 10 + i * 50, width: 90, height: 40 }) as DOMRect; });
    document.elementFromPoint = (_, y) => box.children[Math.floor((y - 10) / 50)] ?? box;
    box.addEventListener('click', (e) => clicks((e.target as Element).id));
    box.focus();
    setActive(false); read(); setPadHeld('xbox');
    read([B.south]); read();
    expect(document.activeElement).toBe(buy);
    expect(clicks).not.toHaveBeenCalled();
    read([B.south]); read();
    expect(clicks.mock.calls).toEqual([['buy']]);
    buy.disabled = true; buy.blur();
    read([B.south]); read();
    expect((document.activeElement as HTMLElement).id).toBe('look');
    layout.mockRestore();
  });
  it('a line that names a key names the button that does its work', () => {
    expect(t('notice.power.hook')).toContain('press Q');
    setPadHeld('xbox');
    expect(t('notice.power.hook')).toContain('press Y');
    expect(t('notice.tip.dodge')).toContain('Dodge (B)');
  });
  it('held in front of a tablet it has its buttons named, and not those of the glass, which are hidden; what is said of the glass itself stays', () => {
    const says = () => [t('flask.low', { how: keyName('Z') }), t('notice.tip.dodge'), t('gear.hint')];
    setTouchStrings(TOUCH_STRINGS);
    setPadHeld('xbox');
    expect(says()).toEqual(['You are hurt: R3 drinks a flask', expect.stringContaining('Dodge (B)'), TOUCH_STRINGS.en['gear.hint']]);
    setPadHeld(null);
    expect(says()).toEqual((['flask.low', 'notice.tip.dodge', 'gear.hint'] as const).map((k) => TOUCH_STRINGS.en[k]));
    setTouchStrings(null);
  });
  it('B goes back', () => { setActive(false); read(); setPadHeld('xbox'); read([B.east]); expect(heard()).toBe('+Escape -Escape'); });
  it('the right stick reads down a page that has nothing to press, and only the list in hand where there is one', () => {
    document.body.innerHTML = '<div role="dialog"><div id="road" style="overflow-y: auto"><p>words</p></div><div id="rows" style="overflow-y: auto"><button>x</button></div><div id="cut" style="overflow-y: hidden"></div></div>';
    const lists = [...document.querySelectorAll<HTMLElement>('[id]')];
    for (const el of lists) Object.defineProperties(el, { scrollHeight: { value: 900 }, clientHeight: { value: 300 } });
    const down = () => { for (const el of lists) el.scrollTop = 0; read([], [0, 0, 0, 1]); read([], [0, 0, 0, 1]); return lists.filter((el) => el.scrollTop > 5).map((el) => el.id); };
    setActive(false); setPadHeld('xbox'); read();
    expect(down()).toEqual(['road', 'rows']);
    document.querySelector('button')!.focus();
    expect(down()).toEqual(['rows']);
  });
  it('stays by the button that went away under it: the last of a pile sold, the next one is in hand', () => {
    document.body.innerHTML = '<div role="dialog"><button id="close"></button><button id="sold"></button><button id="next"></button></div>';
    const buttons = [...document.querySelectorAll('button')];
    buttons.forEach((el, i) => { el.getBoundingClientRect = () => at_(0, i * 100 - (i > 1 ? 60 : 0)).r; });
    document.elementFromPoint = (_, y) => buttons.find((el) => { const r = el.getBoundingClientRect(); return el.isConnected && y >= r.top && y <= r.bottom; }) ?? null;
    setActive(false); setPadHeld('xbox');
    buttons[1].focus(); read();
    buttons[1].remove(); read();
    expect(document.activeElement?.id).toBe('next');
  });
  it('a double press on what goes away with the first is not made on what the ring went to, however far off that lies', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div role="dialog"><button id="equip"></button><button id="buy"></button></div>';
    const [equip, buy] = document.querySelectorAll('button'), bought = vi.fn(), a = () => { read([B.south]); read(); };
    for (const [el, deed, at] of [[equip, 'equip', at_(0, 0)], [buy, 'crate 3', at_(300, 0)]] as const) { for (const [name, says] of Object.entries(ownPress(deed))) el.setAttribute(name, says); el.getBoundingClientRect = () => at.r; }
    document.elementFromPoint = (x) => (x > 300 ? buy : equip);
    equip.onclick = () => equip.remove(); buy.onclick = bought;
    setActive(false); setPadHeld('xbox');
    equip.focus(); read();
    a(); vi.advanceTimersByTime(150); a();
    expect([document.activeElement?.id, bought.mock.calls.length]).toEqual(['buy', 0]);
    vi.advanceTimersByTime(DOUBLE_MS); a();
    expect(bought).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

it('a stick is still in its middle and whole at its end', () => {
  expect(eased(0.1, 0.05, 0.16, 1).far).toBe(0);
  expect(Math.hypot(eased(0.7, 0.7, 0.16, 1).x, eased(0.7, 0.7, 0.16, 1).y)).toBeCloseTo(1);
});

it.each([['alone', false], ['with another on the sofa', true]])('a controller that goes flat in the hands, %s, stops the game', (_, another) => {
  let frame: FrameRequestCallback | null = null, pads: (Gamepad | null)[] = [];
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { frame = f; return 1; });
  const one = (index: number, buttons: number[] = [], axes?: number[]) => ({ ...pad(buttons, axes), index, connected: true, mapping: 'standard' }) as unknown as Gamepad;
  const next = (first: Gamepad | null) => { pads = another ? [first, one(1)] : [first]; const f = frame; frame = null; f?.(performance.now()); };
  Object.assign(navigator, { getGamepads: () => pads });
  try {
    pads = [one(0)];
    const stop = startPads();
    next(one(0, [B.south])); next(one(0, [], [0, -1, 0, 0]));
    expect([padHeld(), getInput().moveF, getInput().active], 'SETUP: it plays').toEqual(['xbox', true, true]);
    next(null);
    expect([getInput().moveF, getInput().active]).toEqual([false, false]);
    stop();
  } finally { raf.mockRestore(); delete (navigator as { getGamepads?: unknown }).getGamepads; }
});

it('a page with no controller asks for no frames', () => {
  const raf = vi.spyOn(window, 'requestAnimationFrame');
  const stop = startPads();
  expect(raf).not.toHaveBeenCalled();
  expect(padHeld()).toBeNull();
  stop(); raf.mockRestore();
});

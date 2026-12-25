// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';

// A player lays a deed on another key, on the real Controls page and through the real ears of the game: what the new key does, what the old one
// does, what every word calls it, and that the next visit has it still.
vi.mock('./touchDevice', () => ({ isTouchUIMode: () => false, isTouchDevice: () => false }));
import { COUNTER_STRINGS } from '../i18n/counterStrings.ts';
import { t } from '../i18n/i18n.ts';
import { mergeStrings, NIGHT_STRINGS } from '../night/nightStrings.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { ControlsPanel } from '../ui/ControlsPanel.tsx';
import { bindsNow, capOf, deedEvent, keyOf, laid, layAllBack, learn, sound, takeDigits } from './bindings.ts';
import { useInputManager } from './InputManager.tsx';
import { setActive } from './inputState.ts';
import { setPadHeld } from './pad.ts';

mergeStrings(COUNTER_STRINGS);
mergeStrings(NIGHT_STRINGS);
const press = (code: string, more: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...more });
  act(() => { (document.activeElement ?? document.body).dispatchEvent(e); });
  act(() => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true })); });
  return e;
};
const does = (code: string) => keyOf({ code });
const page = () => render(<ControlsPanel onClose={() => {}} />);
const change = (deed: string, to: string) => { fireEvent.click(screen.getByTestId(`key-${deed}`)); return press(to); };
const says = () => screen.getByTestId('keys-say').textContent;

beforeEach(() => { document.exitPointerLock = vi.fn(); document.body.requestPointerLock = vi.fn(); });
afterEach(() => { cleanup(); layAllBack(); localStorage.clear(); takeDigits(false); setPadHeld(null); setActive(false); useGameStore.setState({ showControls: false, showQuestLog: false, showInventory: false }); });

it('a deed goes to the key pressed for it, the old key does nothing, and every word calls it by the new one', () => {
  page();
  change('KeyE', 'ArrowUp');
  expect([does('ArrowUp'), does('KeyE'), does('KeyF')]).toEqual(['KeyE', '', 'KeyF']);
  expect(screen.getByTestId('key-KeyE').textContent).toBe('\u2191');
  change('KeyR', 'Slash');
  expect(t('notice.hearthLends')).toContain('Press /!');
  expect(JSON.parse(localStorage.getItem('crafty-keys')!)).toEqual({ KeyE: 'ArrowUp', KeyR: 'Slash' });
});

it('two keys change places, so nothing is left without one', () => {
  page();
  change('KeyE', 'KeyF');
  expect([does('KeyF'), does('KeyE')]).toEqual(['KeyE', 'KeyF']);
  expect(says()).toBe('E and F have changed places.');
  change('KeyE', 'KeyE');
  expect(bindsNow(), 'and back').toEqual({});
});

it('the four ways, the jump and either Shift can go elsewhere', () => {
  page();
  for (const [deed, to] of [['KeyW', 'ArrowUp'], ['KeyA', 'ArrowLeft'], ['KeyS', 'ArrowDown'], ['KeyD', 'ArrowRight']]) change(deed, to);
  expect(capOf('WASD')).toBe('\u2191\u2190\u2193\u2192');
  change('KeyG', 'ShiftRight');
  expect([does('ShiftLeft'), does('ShiftRight'), does('KeyG')]).toEqual(['KeyG', 'KeyG', 'ShiftLeft']);
  change('Space', 'Numpad0');
  expect([capOf('Space, Space'), capOf('Shift')]).toEqual(['Num 0, Num 0', 'G']);
});

it('Space, once chosen, does not press the button that asked for it, and the browser does nothing with it', () => {
  page();
  fireEvent.click(screen.getByTestId('key-KeyE'));
  const up = () => { const e = new KeyboardEvent('keyup', { code: 'Space', bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; };
  const down = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
  act(() => { document.body.dispatchEvent(down); });
  expect([down.defaultPrevented, up(), up()], 'that press alone').toEqual([true, true, false]);
});

it('Esc leaves it as it was, and a key the game cannot have is refused and asked for again', () => {
  page();
  change('KeyE', 'Escape');
  expect([bindsNow(), says()]).toEqual([{}, 'Choose a key to change it.']);
  for (const no of ['F5', 'ControlLeft', 'CapsLock']) { change('KeyE', no); expect(says(), no).toMatch(/cannot have/); press('Escape'); }
  fireEvent.click(screen.getByTestId('key-KeyE'));
  expect(press('KeyR', { metaKey: true }).defaultPrevented, 'the browser\u2019s reload').toBe(false);
  press('Comma');
  expect(bindsNow()).toEqual({ KeyE: 'Comma' });
});

it('the key pressed for it does nothing else, and afterwards the game hears it as the deed', () => {
  setActive(true);
  renderHook(() => useInputManager(true));
  page();
  const S = () => useGameStore.getState();
  change('KeyJ', 'KeyH');
  expect([S().showControls, S().showQuestLog]).toEqual([false, false]);
  press('KeyH');
  expect(S().showQuestLog, 'the Journal by its new key').toBe(true);
  press('KeyJ');
  expect([S().showQuestLog, S().showControls], 'the Controls page by the key that was the Journal\u2019s').toEqual([false, true]);
});

it('Tab and Enter work a page whatever lies on them for play', () => {
  setActive(true);
  renderHook(() => useInputManager(true));
  page();
  change('KeyJ', 'Enter');
  change('KeyH', 'Tab');
  act(() => useGameStore.setState({ showControls: true }));
  for (const code of ['Enter', 'Tab']) expect(press(code).defaultPrevented, code).toBe(false);
  expect(useGameStore.getState().showControls).toBe(true);
});

it('every key goes back at once, by a button that is there only when one has moved', () => {
  page();
  expect(screen.queryByTestId('keys-back')).toBeNull();
  change('KeyE', 'KeyF');
  fireEvent.click(screen.getByTestId('keys-back'));
  expect([bindsNow(), does('KeyE'), localStorage.getItem('crafty-keys')]).toEqual([{}, 'KeyE', '{}']);
});

it('a controller names the deed itself, and a digit on a tile is that digit', () => {
  page();
  change('KeyE', 'Digit1');
  expect(keyOf(deedEvent('keydown', 'KeyE', 'e'))).toBe('KeyE');
  expect([does('Digit1'), does('KeyE')]).toEqual(['KeyE', 'Digit1']);
  takeDigits(true);
  expect(does('Digit1')).toBe('Digit1');
});

it('whatever storage holds, no two deeds are on one key', () => {
  expect(sound({ KeyE: 'KeyF', KeyF: 'KeyE' })).toEqual({ KeyE: 'KeyF', KeyF: 'KeyE' });
  expect(sound({ KeyE: 'KeyF', KeyF: 'KeyQ', KeyQ: 'KeyE' }), 'a round of three').toEqual({ KeyE: 'KeyF', KeyF: 'KeyQ', KeyQ: 'KeyE' });
  for (const bad of [null, 3, 'x', [], { KeyE: 'Escape' }, { KeyE: 5 }, { Escape: 'KeyE' }, { __proto__: 'KeyE' }]) expect(sound(bad)).toEqual({});
  const two = sound({ KeyE: 'KeyT', KeyF: 'KeyT' });
  expect(new Set(['KeyE', 'KeyF', 'KeyT'].map((d) => two[d] ?? d)).size).toBe(3);
  expect(laid({ KeyE: 'ArrowUp' }, 'KeyE', 'KeyE')).toEqual({});
});

it('a key is called by what is printed on it, where the keyboard is not an English one', () => {
  learn('KeyQ', 'a'); learn('KeyA', 'q'); learn('KeyW', 'z'); learn('Digit1', '&'); learn('KeyE', '\u0443');
  expect([capOf('WASD'), capOf('Q'), capOf('1'), capOf('E')]).toEqual(['ZQSD', 'A', '1', 'E']);
  page();
  expect(screen.getByTestId('key-KeyA').textContent).toBe('Q');
  act(() => { learn('KeyQ', 'q'); learn('KeyA', 'a'); learn('KeyW', 'w'); });
  expect(screen.getByTestId('key-KeyA').textContent, 'an open page says it at once').toBe('A');
  expect(capOf('WASD')).toBe('WASD');
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { net, setNetRole } from '../../net/role.ts';
import { setFriends } from '../../net/players.ts';
import { MotionProvider } from '../MotionProvider.jsx';
import { PadReader } from '../../input/gamepad.ts';
import { setActive } from '../../input/inputState.ts';
import { setPadHeld } from '../../input/pad.ts';
import { EndingScreen, STILL_MS, TELLING_MS } from './EndingScreen.tsx';
import { showEnding } from './ending.ts';

const { startWorld, goHome } = vi.hoisted(() => ({ startWorld: vi.fn(() => true), goHome: vi.fn() }));
vi.mock('../../game/newWorld.ts', () => ({ startWorld, givenName: () => 'Skyhold', keptName: () => 'Skyhold' }));
vi.mock('../../world/worldMint.ts', () => ({ mintWorldSeed: () => 778 }));
vi.mock('../../net/session.js', () => ({ goHome }));

const S = () => useGameStore.getState();
const up = () => S().endingPending as boolean;
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const open = () => { act(() => showEnding()); return render(<MotionProvider><EndingScreen /></MotionProvider>); };

beforeEach(() => {
  vi.useFakeTimers();
  useGameStore.setState({ ...useGameStore.getInitialState(), gameStarted: true, worldSeed: 777, requestPointerLock: vi.fn() }, true);
  startWorld.mockClear().mockReturnValue(true);
  goHome.mockClear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); setNetRole('solo'); setFriends([], 0); net.save = null; useGameStore.setState(useGameStore.getInitialState(), true); });

describe('a stray press loses nothing', () => {
  it('nothing is a choice while the story is told, and the telling is not cut short by the last blows of the fight', () => {
    open();
    pass(400);
    for (const key of ['Enter', ' ', 'Escape']) press(key);
    click('ending-stay'); click('ending-again');
    pass(500);
    expect(up()).toBe(true);
    expect(screen.queryByTestId('ending-ask')).toBeNull();
    expect(screen.getByTestId('ending-screen').hasAttribute('data-told')).toBe(false);
  });

  it('hands that go on pressing hold the choices back until they are still', () => {
    open();
    pass(TELLING_MS);
    for (let i = 0; i < 6; i++) { pass(STILL_MS - 100); fireEvent.pointerDown(screen.getByTestId('ending-stay')); click('ending-stay'); }
    expect(up()).toBe(true);
    pass(STILL_MS);
    click('ending-stay');
    expect(up()).toBe(false);
  });

  it('so does a controller\'s A, pressed on and on as one gets past a film', () => {
    const layout = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 100, height: 100 } as DOMRect);
    document.elementFromPoint = () => document.activeElement; // what is in hand can be reached
    const reader = new PadReader(), pad = (on: boolean) => ({ id: 'Xbox', axes: [0, 0, 0, 0], buttons: [{ pressed: on, value: Number(on) }] }) as unknown as Gamepad;
    const A = () => act(() => { for (const on of [true, false]) reader.read(pad(on), performance.now(), 0.016, S()); });
    setActive(false);
    act(() => reader.read(pad(false), 0, 0.016, S()));
    setPadHeld('xbox');
    open();
    for (let t = 0; t < TELLING_MS + 3 * STILL_MS; t += 200) { A(); pass(200); }
    expect(up()).toBe(true);
    pass(STILL_MS);
    A();
    expect(up()).toBe(false);
    setPadHeld(null);
    layout.mockRestore();
  });

  it('Keep exploring has the focus, and Esc is Keep exploring: the pointer is asked for and the world is as it was', () => {
    open();
    pass(TELLING_MS + STILL_MS);
    expect(document.activeElement).toBe(screen.getByTestId('ending-stay'));
    const before = { ...S() };
    press('Escape');
    expect(up()).toBe(false);
    expect(S().requestPointerLock).toHaveBeenCalledTimes(1);
    expect({ won: S().gameWon, level: S().level, blocks: S().worldBlocks }).toEqual({ won: true, level: before.level, blocks: before.worldBlocks });
    expect(startWorld).not.toHaveBeenCalled();
  });

  it('leaving asks again with Not yet under the hand, and Esc takes the question back', () => {
    open();
    pass(TELLING_MS + STILL_MS);
    for (const way of ['again', 'new']) {
      click(`ending-${way}`);
      expect(screen.getByTestId('ending-ask').dataset.asked).toBe(way);
      expect(document.activeElement).toBe(screen.getByTestId('ending-no'));
      press('Escape');
      expect(screen.queryByTestId('ending-ask')).toBeNull();
    }
    expect(up()).toBe(true);
    expect(startWorld).not.toHaveBeenCalled();
  });
});

describe('the ways on', () => {
  const leave = (way: string) => { open(); pass(TELLING_MS + STILL_MS); click(`ending-${way}`); click('ending-yes'); pass(100); };

  it('Play again is the same land, under the world\'s own name', () => {
    leave('again');
    expect(startWorld.mock.calls).toEqual([[{ name: 'Skyhold', seed: 777, landKept: false, keep: 'Skyhold' }]]);
  });
  it('New world is another land', () => {
    leave('new');
    expect(startWorld.mock.calls).toEqual([[{ name: 'A New Frontier', seed: 778, keep: 'Skyhold' }]]);
  });
  it('a browser that will not save says so, and the player is still here', () => {
    startWorld.mockReturnValue(false);
    leave('new');
    expect(screen.getByTestId('ending-ask').textContent).toContain('nothing changed');
    expect(document.activeElement, 'the safe answer lost the focus').toBe(screen.getByTestId('ending-no'));
    click('ending-no');
    click('ending-stay');
    expect(up()).toBe(false);
  });
  it('the arrows walk the choices and come round', () => {
    open();
    pass(TELLING_MS + STILL_MS);
    const at = () => (document.activeElement as HTMLElement).dataset.testid;
    const seen = ['ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].map((k) => { press(k); return at(); });
    expect(seen).toEqual(['ending-again', 'ending-new', 'ending-stay', 'ending-new']);
  });
});

it.each([['en', 'Grimhound'], ['zh-CN', '狰犬']])('in %s the one at the player\'s side is called as its nametag calls it, a fused one too', (locale, name) => {
  useGameStore.setState({ locale, pup: null, squad: [{ type: 'grimhound' }] } as never);
  open();
  expect(screen.getByTestId('ending-screen').textContent).toContain(name);
});

describe('with friends', () => {
  it('a friend wins too, in a world that is not theirs to mark, and may only stay or go home', async () => {
    setNetRole('guest');
    Object.assign(net, { save: () => true });
    open();
    expect(S().gameWon, 'a guest wrote the world\'s own record').toBe(false);
    pass(TELLING_MS + STILL_MS);
    expect(screen.getAllByRole('button').map((b) => b.dataset.testid)).toEqual(['ending-stay', 'ending-home']);
    click('ending-home');
    click('ending-yes');
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(goHome).toHaveBeenCalledTimes(1);
    expect(startWorld).not.toHaveBeenCalled();
  });
  it('a friend whose browser has no room is not sent home without what they earned', async () => {
    setNetRole('guest');
    Object.assign(net, { save: () => false });
    open();
    pass(TELLING_MS + STILL_MS);
    click('ending-home');
    click('ending-yes');
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(goHome).not.toHaveBeenCalled();
    expect(screen.getByTestId('ending-ask').textContent).toContain('would not save what you earned');
  });
  it('a host is told that leaving sends the friends home', () => {
    setNetRole('host');
    setFriends([{ id: 1, self: false, alive: true, x: 0, y: 0, z: 0 }], 0);
    open();
    pass(TELLING_MS + STILL_MS);
    click('ending-again');
    expect(screen.getByTestId('ending-ask').textContent).toContain('Your friends will go home');
  });
  it('nobody is hurt behind it, though a friend\'s world runs on', () => {
    showEnding();
    const health = S().playerHealth;
    S().damagePlayer(50, 'zombie');
    expect(S().playerHealth).toBe(health);
  });
});

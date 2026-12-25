// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, createEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { GameMethods } from '../../src/GameMethods.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setActive, getInput } from '../../src/input/inputState.js';
import { TAP_HOLD_MS } from '../../src/input/touchHold.js';
import { pressHeavy, releaseHeavy, cancelHeavy, isHeavyHeld, HEAVY_HOLD_MS, HEAVY_CHARGE_MS } from '../../src/game/heavyAttack.js';
import { playerFight } from '../../src/fight/playerFight.ts';
import TouchControls from '../../src/ui/TouchControls.jsx';
import TouchControlsSurface from '../../src/ui/TouchControlsSurface.jsx';

// The held buttons of the touch overlay, rendered for real and driven with pointer events under a fake clock: what they
// ask of the game, and that a hold ends however its finger goes away. jsdom has no layout and no real pointer capture:
// whether a thumb reaches them is tests/e2e/touch-controls.spec.js.

vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));

const advance = (ms) => act(() => { vi.advanceTimersByTime(ms); });
let captured;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
  captured = [];
  Element.prototype.setPointerCapture = function setPointerCapture(id) { captured.push({ el: this, id }); };
  useGameStore.setState({ binds: 0, ember: 0 });
  setActive(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete Element.prototype.setPointerCapture;
  delete GameMethods.powers;
  useGameStore.setState({ showChestInterface: false, ember: 0 });
  setActive(false);
});

describe('the power button', () => {
  let asked;
  beforeEach(() => {
    asked = [];
    GameMethods.powers = { press: (n) => asked.push(['press', n]), release: (n) => asked.push(['release', n]), releaseAll: () => asked.push(['all']), awaken: () => asked.push(['awaken']) };
  });
  const power = () => screen.getByTestId('touch-power');
  const down = (x = 100, y = 100, id = 5) => fireEvent.pointerDown(power(), { pointerId: id, clientX: x, clientY: y });
  const move = (x, y, id = 5) => fireEvent.pointerMove(power(), { pointerId: id, clientX: x, clientY: y });
  const up = (id = 5) => fireEvent.pointerUp(power(), { pointerId: id });

  it('a tap throws the last element, and a hold is let go when the thumb lifts', () => {
    render(<TouchControls />);
    down();
    up();
    expect(asked).toEqual([['press', 0], ['release', 0]]);
    asked.length = 0;
    down();
    advance(400);
    expect(asked, 'the hold did not begin while the thumb was down').toEqual([['press', 0]]);
    up();
    expect(asked).toEqual([['press', 0], ['release', 0]]);
  });

  it('is one finger\'s: a second neither throws nor ends it', () => {
    render(<TouchControls />);
    down();
    advance(200);
    down(100, 100, 6);
    up(6);
    expect(asked).toEqual([['press', 0]]);
    up();
    expect(asked).toEqual([['press', 0], ['release', 0]]);
  });

  it('a panel, input going dead or the page going away ends a hold without a throw, and the next press works', () => {
    for (const [name, leave, back] of [
      ['a chest', () => useGameStore.setState({ showChestInterface: true }), () => useGameStore.setState({ showChestInterface: false })],
      ['dead input', () => setActive(false), () => setActive(true)],
      ['window blur', () => window.dispatchEvent(new Event('blur')), () => {}],
    ]) {
      render(<TouchControls />);
      down();
      advance(200);
      asked.length = 0;
      act(leave);
      expect(asked, name).toEqual([['all']]);
      act(back);
      asked.length = 0;
      down();
      up();
      expect(asked, `after ${name}`).toEqual([['press', 0], ['release', 0]]);
      cleanup();
      setActive(true);
    }
  });

  it('the full fire is its own button, and only while it is full', () => {
    render(<TouchControls />);
    expect(screen.queryByTestId('touch-awaken')).toBeNull();
    act(() => useGameStore.setState({ ember: 100 }));
    fireEvent.pointerDown(screen.getByTestId('touch-awaken'), { pointerId: 2 });
    expect(asked).toEqual([['awaken']]);
  });
});

describe('the binding', () => {
  it('has its button once it is had, and a tap holds the intent long enough for a frame to see', () => {
    const { rerender } = render(<TouchControls />);
    expect(screen.queryByTestId('touch-bind')).toBeNull();
    act(() => useGameStore.setState({ binds: 2, questSpine: { index: 3 } }));
    rerender(<TouchControls />);
    expect(screen.getByTestId('touch-bind-glyph')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId('touch-bind'), { pointerId: 4 });
    advance(TAP_HOLD_MS - 1);
    expect(getInput().snare).toBe(true);
    advance(1);
    expect(getInput().snare).toBe(false);
  });
});

// The action button talks to the game only through the store seams the player publishes beside performVerb
// (pressPrimary / releasePrimary). They are stand-ins here that RECORD each call, because the real ones live inside the
// R3F Player and cannot run in jsdom: this proves the overlay's half of the seam. The game's half — the press swinging
// the light attack and charging, the release throwing the heavy — is primary-input-gates and, by the mouse on
// the same function in the running game, tests/e2e/melee-string.spec.js.
describe('the action button is press-and-hold: the light swing at the press, the heavy on the release', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    useGameStore.setState({
      pressPrimary: (button, source) => { calls.push(['press', button, source]); return 'attack'; },
      releasePrimary: (source) => { calls.push(['release', source]); },
      performVerb: (button) => { calls.push(['performVerb', button]); return 'attack'; },
    });
  });
  afterEach(() => {
    useGameStore.setState({ pressPrimary: null, releasePrimary: null, performVerb: null });
    cancelHeavy();
  });
  const action = () => screen.getByTestId('touch-action');

  it('a thumb that is down on it aims by sliding, and one that only trembles does not', () => {
    const rotation = { x: 0, y: 0 };
    useGameStore.setState({ gameCamera: { rotation }, lookSensitivity: 1 });
    render(<TouchControls />);
    const at = (x, y, id = 7) => ({ pointerId: id, clientX: x, clientY: y, buttons: 1 });
    fireEvent.pointerDown(action(), at(600, 300));
    fireEvent.pointerMove(action(), at(607, 303));
    expect(rotation).toEqual({ x: 0, y: 0 });
    fireEvent.pointerMove(action(), at(620, 300));
    fireEvent.pointerMove(action(), at(720, 300));
    expect([rotation.x, rotation.y]).toEqual([0, expect.closeTo(-0.2)]);
    expect(calls, 'and the hold went on').toEqual([['press', 0, 'touch']]);
    fireEvent.pointerMove(action(), at(720, 290));
    expect(rotation.x, 'up looks up').toBeGreaterThan(0);
    useGameStore.setState({ invertTouch: true });
    fireEvent.pointerMove(action(), at(720, 270));
    expect(rotation.x, 'and down once the player has turned it round').toBeLessThan(0);
    useGameStore.setState({ gameCamera: null, invertTouch: false });
  });

  it('the press calls pressPrimary(0, "touch") AT ONCE — the light swing is never delayed to the release', () => {
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 3 });
    expect(calls, 'the press reached nothing, or reached it late').toEqual([['press', 0, 'touch']]);
    fireEvent.pointerUp(action(), { pointerId: 3 });
    expect(calls[1]).toEqual(['release', 'touch']);
    expect(calls.some(([k]) => k === 'performVerb'), 'the lift dispatched a verb — the old pointerup wiring').toBe(false);
  });

  it('a TAP is still exactly one press — one light swing — whatever lift events follow it', () => {
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 3 });
    fireEvent.pointerUp(action(), { pointerId: 3 });
    fireEvent.lostPointerCapture(action(), { pointerId: 3 });
    fireEvent.pointerLeave(action(), { pointerId: 3 });
    expect(calls.filter(([k]) => k === 'press')).toHaveLength(1);
    expect(calls.filter(([k]) => k === 'release').every(([, s]) => s === 'touch')).toBe(true);
  });

  it('every way a touch can end releases the charge as "touch" — up, cancel, lost capture, leave (4 of 4)', () => {
    const endings = ['pointerUp', 'pointerCancel', 'lostPointerCapture', 'pointerLeave'];
    let released = 0;
    for (const end of endings) {
      setActive(true); // the previous iteration's unmount relinquished the gate
      render(<TouchControls />);
      calls.length = 0;
      fireEvent.pointerDown(action(), { pointerId: 3 });
      fireEvent[end](action(), { pointerId: 3 });
      expect(calls, `${end} did not release the touch charge — a stuck heavy that slows the walk`).toEqual([['press', 0, 'touch'], ['release', 'touch']]);
      released += 1;
      cleanup();
    }
    expect(released).toBe(endings.length);
  });

  // A lift that came 40 ms after its press but was HANDLED seconds later read as a charged hold and threw a heavy.
  // The overlay hands the game each event's own time (`timeStamp`) beside
  // the source, and heavyAttack reads the hold on it (tests/gates/heavy-melee-gates.test.js).
  it('the press and every way a touch can end hand the game the event\'s OWN time, not the handler\'s (4 of 4)', () => {
    const stamped = (kind, ts, init) => {
      // React builds onPointerLeave from the native pointerout (fireEvent.pointerLeave aliases to it); a raw
      // pointerleave event never reaches the handler, so the stamped leave is dispatched as the event React reads.
      const ev = createEvent[kind === 'pointerLeave' ? 'pointerOut' : kind](action(), init);
      Object.defineProperty(ev, 'timeStamp', { value: ts }); // a real event's time, as the browser stamps it
      fireEvent(action(), ev);
    };
    const endings = ['pointerUp', 'pointerCancel', 'lostPointerCapture', 'pointerLeave'];
    let stampedEnds = 0;
    for (const end of endings) {
      setActive(true);
      calls.length = 0;
      useGameStore.setState({
        pressPrimary: (button, source, at) => { calls.push(['press', button, source, at]); return 'attack'; },
        releasePrimary: (source, at) => { calls.push(['release', source, at]); },
      });
      render(<TouchControls />);
      stamped('pointerDown', 1234.5, { pointerId: 3, pointerType: 'touch' });
      stamped(end, 1274.5, { pointerId: 3, pointerType: 'touch' });
      expect(calls, `${end}: the press or the lift reached the game without its own time`)
        .toEqual([['press', 0, 'touch', 1234.5], ['release', 'touch', 1274.5]]);
      stampedEnds += 1;
      cleanup();
    }
    expect(stampedEnds).toBe(endings.length);
  });

  it('the press captures its pointer, so a drifting thumb still releases on the button', () => {
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 9 });
    expect(captured.map((c) => c.id)).toEqual([9]);
    expect(captured[0].el).toBe(action());
  });

  it('a second finger on the action button neither swings again nor ends the first finger\'s charge', () => {
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 3, pointerType: 'touch' });
    fireEvent.pointerDown(action(), { pointerId: 4, pointerType: 'touch' });
    fireEvent.pointerUp(action(), { pointerId: 4, pointerType: 'touch' });
    fireEvent.pointerLeave(action(), { pointerId: 4, pointerType: 'touch' });
    expect(calls, 'the second finger pressed or released the first finger\'s primary').toEqual([['press', 0, 'touch']]);
    fireEvent.pointerUp(action(), { pointerId: 3, pointerType: 'touch' });
    expect(calls, 'PRESENCE: the owning finger\'s lift must release it').toEqual([['press', 0, 'touch'], ['release', 'touch']]);
  });

  // Each opener reaches `panelOpen` by a different path, and dropping any one leaves a heavy charging behind its panel.
  it('any panel opening mid-charge CANCELS the heavy (never throws it), and the button refuses a press while it is open (3 of 3)', () => {
    const openers = [
      ['the chest (a store flag)', () => act(() => useGameStore.setState({ showChestInterface: true })),
        () => act(() => useGameStore.setState({ showChestInterface: false }))],
      ['Powers (App-local)', (rerender) => rerender(<TouchControls isWorldBuilt powersOpen />),
        (rerender) => rerender(<TouchControls />)],
      ['Achievements (App-local)', (rerender) => rerender(<TouchControls isWorldBuilt otherPanelOpen />),
        (rerender) => rerender(<TouchControls />)],
    ];
    let cancelled = 0;
    for (const [name, open, close] of openers) {
      setActive(true);
      calls.length = 0;
      // The press stand-in charges the real heavyAttack module, as the player's pressPrimary does for 'touch'.
      useGameStore.setState({ pressPrimary: (button, source) => { calls.push(['press', button, source]); pressHeavy(performance.now(), source); return 'attack'; } });
      const { rerender } = render(<TouchControls />);
      fireEvent.pointerDown(action(), { pointerId: 3, pointerType: 'touch' });
      advance(HEAVY_HOLD_MS + 100);
      expect(isHeavyHeld(), `SETUP (${name}): the press did not charge`).toBe(true);
      open(rerender);
      expect(getInput().active, `SETUP (${name}): input went dead — this case is the panel that keeps it live`).toBe(true);
      expect(isHeavyHeld(), `${name} opened under a held heavy and the charge survived`).toBe(false);
      fireEvent.pointerUp(action(), { pointerId: 3, pointerType: 'touch' });
      expect(calls.filter(([k]) => k === 'release'), `the lift after ${name} cancelled the heavy released (threw) it`).toEqual([]);
      fireEvent.pointerDown(action(), { pointerId: 5, pointerType: 'touch' });
      expect(calls.filter(([k]) => k === 'press'), `a press went through with ${name} open`).toHaveLength(1);
      close(rerender);
      fireEvent.pointerDown(action(), { pointerId: 6, pointerType: 'touch' });
      expect(calls.filter(([k]) => k === 'press'), `PRESENCE: with ${name} closed the button presses again`).toHaveLength(2);
      cancelled += 1;
      cleanup();
      cancelHeavy();
      useGameStore.setState({ showChestInterface: false });
    }
    expect(cancelled).toBe(openers.length);
  });

  // input going dead (pause, death) UNMOUNTS the action button under the finger, so its lift can never
  // arrive. The charge must be cancelled and the claim forgotten, or after resume every press is refused.
  it('input going dead mid-charge cancels the heavy and frees the claim: after resume a new finger presses again', () => {
    useGameStore.setState({ pressPrimary: (button, source) => { calls.push(['press', button, source]); pressHeavy(performance.now(), source); return 'attack'; } });
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 3, pointerType: 'touch' });
    advance(HEAVY_HOLD_MS + 100);
    expect(isHeavyHeld(), 'SETUP: the press did not charge').toBe(true);
    act(() => setActive(false));
    expect(screen.queryByTestId('touch-action'), 'SETUP: input went dead and the button stayed mounted').toBeNull();
    expect(isHeavyHeld(), 'input went dead under a held heavy and the charge survived').toBe(false);
    expect(calls.filter(([k]) => k === 'release'), 'the dead input released (threw) the heavy').toEqual([]);
    act(() => setActive(true));
    fireEvent.pointerDown(action(), { pointerId: 4, pointerType: 'touch' });
    expect(calls.filter(([k]) => k === 'press'), 'after resume the button refused a new finger — the dead claim is still held').toHaveLength(2);
  });

  // the page losing focus or going away takes the finger with no lift. Each of the three must cancel the
  // heavy and free the claim. A visibilitychange to VISIBLE is the control: it drops nothing.
  const pageEvents = [
    ['window blur', () => window.dispatchEvent(new Event('blur'))],
    ['pagehide', () => window.dispatchEvent(new Event('pagehide'))],
    ['visibilitychange (hidden)', () => { setVisibility('hidden'); document.dispatchEvent(new Event('visibilitychange')); }],
  ];
  const setVisibility = (v) => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  afterEach(() => { delete document.visibilityState; });

  it('the page losing focus or going away mid-charge cancels the heavy and frees the claim (3 of 3)', () => {
    let checked = 0;
    for (const [name, leave] of pageEvents) {
      setActive(true);
      calls.length = 0;
      useGameStore.setState({ pressPrimary: (button, source) => { calls.push(['press', button, source]); pressHeavy(performance.now(), source); return 'attack'; } });
      render(<TouchControls />);
      fireEvent.pointerDown(action(), { pointerId: 3, pointerType: 'touch' });
      advance(HEAVY_HOLD_MS + 100);
      expect(isHeavyHeld(), `SETUP (${name}): the press did not charge`).toBe(true);
      act(leave);
      expect(isHeavyHeld(), `${name} left the heavy charging with no finger down`).toBe(false);
      expect(calls.filter(([k]) => k === 'release'), `${name} released (threw) the heavy`).toEqual([]);
      fireEvent.pointerDown(action(), { pointerId: 4, pointerType: 'touch' });
      expect(calls.filter(([k]) => k === 'press'), `after ${name} the button refused a new finger — the claim is still held`).toHaveLength(2);
      checked += 1;
      cleanup();
      cancelHeavy();
      delete document.visibilityState;
    }
    expect(checked).toBe(pageEvents.length);
  });

  it('a visibilitychange to VISIBLE drops nothing (the control for the hidden case)', () => {
    useGameStore.setState({ pressPrimary: (button, source) => { calls.push(['press', button, source]); pressHeavy(performance.now(), source); return 'attack'; } });
    render(<TouchControls />);
    fireEvent.pointerDown(action(), { pointerId: 3, pointerType: 'touch' });
    advance(HEAVY_HOLD_MS + 100);
    act(() => { setVisibility('visible'); document.dispatchEvent(new Event('visibilitychange')); });
    expect(isHeavyHeld(), 'the page coming BACK cancelled a live charge').toBe(true);
    fireEvent.pointerUp(action(), { pointerId: 3, pointerType: 'touch' });
    expect(calls.filter(([k]) => k === 'release'), 'PRESENCE: the owning finger still releases it').toHaveLength(1);
  });

  it('a "touch" charge is ended only by the "touch" release — a compat mouseup from another finger cannot take it', () => {
    const t0 = 1000;
    const ready = t0 + HEAVY_HOLD_MS + HEAVY_CHARGE_MS;
    pressHeavy(t0, 'touch');
    expect(releaseHeavy(ready + 5, 'mouse'), 'a mouse release ended the touch charge').toBe(false);
    expect(isHeavyHeld()).toBe(true);
    expect(releaseHeavy(ready + 10, 'touch'), 'the touch release lost its heavy').toBe(true);
  });
});

describe('the ring round the action button', () => {
  // The sweep angle from the conic-gradient the tick wrote: the number after the colour's closing paren.
  const sweepDeg = (el) => Number(/\)\s(\d+)deg/.exec(el.style.background || '')?.[1] ?? NaN);
  afterEach(cancelHeavy);

  it('the heavy ring follows heavyAttack\'s charge: nothing through a tap, half-way, full when ready, gone on cancel', () => {
    render(<TouchControlsSurface />);
    const ring = screen.getByTestId('touch-charge-heavy');
    pressHeavy(performance.now(), 'touch');
    advance(HEAVY_HOLD_MS - 40);
    expect(ring.style.opacity, 'a tap flashed the heavy ring').toBe('0');
    advance(40 + HEAVY_CHARGE_MS / 2);
    expect(ring.style.opacity).toBe('1');
    const mid = sweepDeg(ring);
    expect(mid, `half-way through the heavy's charge the ring swept ${mid} deg`).toBeGreaterThan(150);
    expect(mid).toBeLessThan(215);
    advance(HEAVY_CHARGE_MS);
    expect(sweepDeg(ring)).toBe(360);
    cancelHeavy();
    advance(16);
    expect(ring.style.opacity, 'a cancelled heavy left the ring up').toBe('0');
  });

  it('on the hero\'s own feet it fills once: empty while the blow before is still coming round, however long it is held by then', () => {
    let filled = 0;
    const own = [vi.spyOn(playerFight, 'ready', 'get').mockReturnValue(true), vi.spyOn(playerFight, 'filled', 'get').mockImplementation(() => filled)];
    render(<TouchControlsSurface />);
    const ring = screen.getByTestId('touch-charge-heavy');
    pressHeavy(performance.now(), 'touch');
    advance(HEAVY_HOLD_MS + HEAVY_CHARGE_MS);
    expect(ring.style.opacity, 'the hammer is not drawn back yet').toBe('0');
    filled = 0.25;
    advance(17);
    expect([ring.style.opacity, sweepDeg(ring)]).toEqual(['1', 90]);
    for (const spy of own) spy.mockRestore();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import '../../src/ui/panels/panelBundle.js'; // the panels' chunk, here already
import { getInput, setActive } from '../../src/input/inputState.js';

// ON TOUCH, A TAP ON A CONTROL REACHES THE CONTROL, WHILE THE WORLD STILL TAKES A TAP ON THE WORLD.
//
// TouchControls listens for every touch on the window while play is live, and cancels the touchstart and touchend of any
// touch that does not land on a surface that owns its own touches (input/touchOwnership.js). In Chromium a cancelled touch
// fires no click (CI's touch e2e on the gear; touch-probe's hotbar record); WebKit is untested. So every plain button over
// the live game was dead to a finger: the HUD's Settings gear (touch's only way to Settings and Manage Worlds),
// Respawn on the death screen, Keep exploring on the
// victory screen, and the context-loss panel, which is the way back when iOS drops the WebGL context.
//
// The real App on a touch device, with only the two 3D scenes stubbed. Each control gets a one-finger touchstart and
// touchend dispatched on it, as p15d of the 2026-10-30 audit did; the reading is whether the game cancelled them. jsdom
// synthesizes no click, so this does not show a click arriving: the e2e taps (tests/e2e/panel-fit.spec.js, the gear;
// tests/e2e/gameplay-flow.spec.js, Respawn) do that in Chromium. The control case is a touch on the world, which the
// router must still own and cancel.

vi.mock('../../src/GameScene', () => ({ GameScene: () => null }));
const reload = vi.hoisted(() => vi.fn());
vi.mock('../../src/game/pageReload.js', () => ({ reloadPage: reload }));
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));

/** A one-finger tap's touchstart and touchend, dispatched ON `el` (they bubble to the window listeners). */
function tap(el, x = 400, y = 300) {
  const touch = { identifier: 7, target: el, clientX: x, clientY: y, pageX: x, pageY: y };
  const mk = (type) => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'changedTouches', { value: [touch] });
    Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [touch] });
    return ev;
  };
  const start = mk('touchstart');
  el.dispatchEvent(start);
  const end = mk('touchend');
  el.dispatchEvent(end);
  return start.defaultPrevented || end.defaultPrevented;
}

// The App's intervals (the chest proximity poll, among others) keep firing after a test unless it is unmounted, and the
// one that fires after the file's jsdom is torn down throws "window is not defined". Testing Library unmounts on its own
// only where vitest's globals are on, which this config leaves off. Unmounting clears intervals, not the one-shot
// timers the App sets, so the first-session tips (two toasts, 1.6 s and 8.6 s after spawn) are marked as already shown.
afterEach(() => { cleanup(); });

describe('touch on the controls over the live game, through the real App', () => {
  it('the bag, Respawn, Keep exploring and the context-loss panel keep their touches; the world does not', async () => {
    Element.prototype.setPointerCapture = function () {};
    window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
    window.HTMLMediaElement.prototype.pause = function () {};
    const App = (await import('../../src/App.jsx')).default;
    // The two chunks App asks for later, here first: a busy machine takes longer over them than a query waits.
    await Promise.all([import('../../src/ui/HUD.jsx'), import('../../src/ui/panels/lazyPanels.js').then((m) => m.loadPanels())]);
    localStorage.setItem('crafty_onboarded', '1');
    render(<App />);
    act(() => { useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true }); });
    fireEvent.click(await screen.findByTestId('title-start'));
    const world = document.createElement('canvas');
    document.body.appendChild(world);

    const cancelled = {};
    const live = () => getInput().active;
    expect(live(), 'SETUP: the touch entry did not open the input gate').toBe(true);
    // PRESENCE: the router is live and owns a touch on the world.
    expect(tap(world), 'a touch on the world was not taken by the move/look router: the instrument cannot see a cancel').toBe(true);

    const bag = await screen.findByTestId('touch-bag');
    // The bag acts on the lift and calls its click off itself (input/touchTap.ts), as Respawn and the lost-context panel do, so
    // what is read of each is what it did. jsdom lays nothing out: every box is the point 0,0.
    act(() => {
      tap(bag, 0, 0);
      cancelled.bag = !useGameStore.getState().showInventory;
      useGameStore.setState({ showInventory: false }); // before it draws: the panel's chunk is not this gate's subject
      setActive(true);
    });

    await act(async () => { useGameStore.setState({ endingPending: true }); });
    await act(async () => { await vi.dynamicImportSettled(); });
    const keep = await screen.findByRole('button', { name: /keep exploring/i });
    cancelled.keepExploring = tap(keep);
    await act(async () => { useGameStore.setState({ endingPending: false }); });

    // The lost-context panel is a covering surface (ui/panelState.js coveringSurfaceUp), so the router stands down for it
    // before it asks touchOwnership's selector, and the selector's `[aria-modal]` is its second guard.
    await act(async () => { useGameStore.setState({ isWebGLContextLost: true }); });
    const lostPanel = await screen.findByTestId('context-loss-panel');
    act(() => { tap(lostPanel.querySelector('p'), 0, 0); });
    cancelled.contextLossPanel = !reload.mock.calls.length;
    await act(async () => { useGameStore.setState({ isWebGLContextLost: false }); });

    await act(async () => { useGameStore.setState({ _spawnTime: 0 }); useGameStore.getState().damagePlayer(100000, 'gate-mob'); });
    expect(useGameStore.getState().isAlive, 'SETUP: the lethal hit did not kill').toBe(false);
    // The Player, which drops input at a death, is in the stubbed scene; with it live the router is at its greediest.
    expect(live(), 'SETUP: play went dead at the death, so the router would not route the Respawn touch at all').toBe(true);
    const respawn = await screen.findByTestId('death-respawn');
    act(() => { tap(respawn, 0, 0); });
    cancelled.respawn = !useGameStore.getState().isAlive;

    expect(Object.keys(cancelled).length, 'controls checked').toBe(4);
    expect(cancelled, 'controls whose touch the game cancelled, so a finger cannot press them').toEqual({
      bag: false, keepExploring: false, contextLossPanel: false, respawn: false,
    });
    expect(tap(world), 'after the controls, a touch on the world is still the router\'s').toBe(true);
    world.remove();
  }, 60000);
});

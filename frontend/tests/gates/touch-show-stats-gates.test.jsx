// @vitest-environment jsdom
// three first, whole: the scene and the panels ask for it in parallel, one by import and one by require, and Node refuses a
// require of a module that is still loading.
import 'three';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import '../../src/ui/panels/panelBundle.js'; // the panels' chunk, here already
import { getInput } from '../../src/input/inputState.js';
import { ASPECT_VERBS } from '../../src/input/aspectWheel.js';

// SHOW STATS ON TOUCH LEAVES THE ACTION BUTTON AND THE ROAR WORKING.
//
// Show Stats (F3) draws a frame-time readout inside the canvas; it is not a panel (ui/panelState.js says why). App passed
// it to TouchControls as an open panel anyway, and TouchControls refuses every action and roar press while a panel is
// open: on an iPad or iPhone, Settings > Show Stats > Close left a readout up and every attack, mine and heavy doing
// nothing, with no message, until the toggle was found again or the page reloaded.
//
// The real App on a touch device, with only the two 3D scenes stubbed (the game scene records the showStats prop it is
// handed, which is what mounts the readout). Everything else is real: the touch entry, the lazy Settings panel,
// its Show Stats toggle and Close, App's wiring into TouchControls, and TouchControls' action button and roar sector.
// Not covered: a real finger.

const seen = { showStats: undefined };
// The WebGL post chain's chunk, which the scene waits for (ui/lazyScene.js): nothing is drawn here.
vi.mock('../../src/render/postChain.jsx', () => ({}));
vi.mock('../../src/GameScene', () => ({ GameScene: (p) => { seen.showStats = p.showStats; return null; } }));
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => true, isTouchUIMode: () => true }));

const ROAR = ASPECT_VERBS.find((a) => a.verb === 'roar');
const presses = [];

async function setShowStats(on) {
  act(() => { useGameStore.getState().setShowSettings(true); });
  const toggle = await screen.findByTestId('stats-toggle');
  if ((seen.showStats === true) !== on) fireEvent.click(toggle);
  const closes = screen.getAllByRole('button', { name: 'Close' });
  fireEvent.click(closes[closes.length - 1]);
  await waitFor(() => expect(useGameStore.getState().showSettings).toBe(false));
  await waitFor(() => expect(seen.showStats, `SETUP: the readout did not turn ${on ? 'on' : 'off'}`).toBe(on));
}

/** One finger press and lift on the action button: how many presses reached the game. */
function pressAction(id) {
  const n = presses.length;
  const btn = screen.getByTestId('touch-action');
  fireEvent.pointerDown(btn, { pointerId: id, pointerType: 'touch' });
  fireEvent.pointerUp(btn, { pointerId: id, pointerType: 'touch' });
  return presses.length - n;
}

/** Open the Aspect ring, press the roar sector: whether the roar intent rose. */
function pressRoar(id) {
  fireEvent.pointerUp(screen.getByTestId('touch-aspects'));
  const sector = screen.getByTestId('touch-aspect-roar');
  fireEvent.pointerDown(sector, { pointerId: id, pointerType: 'touch' });
  const raised = getInput().roar;
  fireEvent.pointerUp(sector, { pointerId: id, pointerType: 'touch' });
  if (screen.queryByTestId('touch-aspect-roar')) fireEvent.pointerUp(screen.getByTestId('touch-aspects'));
  return raised;
}

// The App's intervals (the chest proximity poll, among others) keep firing after a test unless it is unmounted, and the
// one that fires after the file's jsdom is torn down throws "window is not defined". Testing Library unmounts on its own
// only where vitest's globals are on, which this config leaves off. Unmounting clears intervals, not the one-shot
// timers the App sets, so the first-session tips (two toasts, 1.6 s and 8.6 s after spawn) are marked as already shown.
afterEach(() => { cleanup(); });

describe('Show Stats on touch, through the real App', () => {
  it('with the readout on, every action press reaches the game and the roar rises', async () => {
    Element.prototype.setPointerCapture = function () {};
    window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
    window.HTMLMediaElement.prototype.pause = function () {};
    const App = (await import('../../src/App.jsx')).default;
    // The two chunks App asks for later, here first: a busy machine takes longer over them than a query waits.
    await Promise.all([import('../../src/HUD.jsx'), import('../../src/ui/panels/lazyPanels.js').then((m) => m.loadPanels())]);
    useGameStore.setState({ unlockedTalents: { [ROAR.talent]: 1 } });
    localStorage.setItem('crafty_onboarded', '1');
    render(<App />);
    act(() => { useGameStore.setState({ isSpawnChunkLoaded: true }); });
    fireEvent.click(await screen.findByTestId('title-start'));
    await screen.findByTestId('touch-action');
    useGameStore.setState({
      pressPrimary: (b, src) => { presses.push([b, src]); return 'attack'; },
      releasePrimary: () => {},
    });

    // PRESENCE: with the readout off, the instrument sees a press and a roar.
    expect(seen.showStats, 'SETUP: the readout started on').toBe(false);
    expect(pressAction(3), 'SETUP: the action button pressed nothing with the readout off').toBe(1);
    expect(pressRoar(4), 'SETUP: the roar did not rise with the readout off').toBe(true);

    await setShowStats(true);
    const withStats = [pressAction(5), pressAction(6), pressAction(7)];
    expect(withStats, 'Show Stats disabled the action button: presses reaching the game').toEqual([1, 1, 1]);
    expect(pressRoar(8), 'Show Stats disabled the roar').toBe(true);

    await setShowStats(false);
    expect(pressAction(9)).toBe(1);
    expect(presses.length, 'presses reaching the game, all told').toBe(5);
  }, 60000);
});

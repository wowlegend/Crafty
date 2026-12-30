// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, fireEvent, screen } from '@testing-library/react';

// FROM THE TITLE TO THE FIRST MINUTE OF PLAY, through the real App on a desktop, with the two 3D scenes, the HUD and the
// sound stubbed. The title is left by its own buttons and nothing else, and what a new player is told waits until there
// is a HUD to read it on. The store's requester stands in for the scene's; the browser's grant is the `active` gate, as
// player/Player.tsx sets it.
const said = vi.hoisted(() => ({ now: [] }));
const scene = vi.hoisted(() => ({ drawn: 0 }));
vi.mock('../../src/input/touchDevice', async (orig) => ({ ...(await orig()), isTouchDevice: () => false, isTouchUIMode: () => false }));
vi.mock('../../src/render/rendererBackend.ts', () => ({ cardFound: Promise.resolve(true) }));
vi.mock('../../src/GameScene', () => ({ GameScene: () => { scene.drawn += 1; return null; } })); // with no memo, as often as App
vi.mock('../../src/ui/HUD', async () => {
  const { useShownNotices } = await import('../../src/ui/useNotices.js');
  return { HUD: ({ isPointerLocked }) => {
    const { notices } = useShownNotices();
    said.now = isPointerLocked ? notices.map((n) => n.key || n.text) : [];
    return null;
  } };
});
vi.mock('../../src/ui/DebugOverlay', () => ({ DebugOverlay: () => null }));
vi.mock('../../src/devtest/PerfProbeRunner', () => ({ PerfProbeRunner: () => null }));
vi.mock('../../src/devtest/devBridge.js', () => ({ installDevBridge: () => {} }));
vi.mock('../../src/audio/SoundManager', () => ({
  registerVoices: () => {},
  SoundProvider: ({ children }) => children,
  useSounds: () => ({ musicEnabled: false, playBackgroundMusic: () => {}, resumeAudio: () => {} }),
  useGameSounds: () => ({ playAttack: () => {}, playSwing: () => {}, playHit: () => {}, playDefeat: () => {} }),
}));

let App, useGameStore, setActive, asks, installNight, tickWorldClock, hearNews;
beforeAll(async () => {
  localStorage.clear();
  localStorage.setItem('crafty_prologue_v1', '1'); // a lit Hearth: the plain first lines, not the night chunk's
  ({ useGameStore } = await import('../../src/store/useGameStore'));
  ({ setActive } = await import('../../src/input/inputState'));
  App = (await import('../../src/App.jsx')).default;
  await import('../../src/ui/HUD');
  ({ installNight } = await import('../../src/night/night.ts'));
  ({ tickWorldClock } = await import('../../src/game/worldClock.ts'));
  ({ hearNews } = await import('../../src/render/stillPicture.ts'));
  await (await import('../../src/ui/panels/lazyPanels.js')).loadPanels();
}, 60000);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  localStorage.removeItem('crafty_onboarded');
  document.exitPointerLock = vi.fn();
  asks = vi.fn();
  said.now = [];
  setActive(false);
  useGameStore.setState({ ...useGameStore.getInitialState(), requestPointerLock: asks }, true);
});
afterEach(() => { cleanup(); act(() => setActive(false)); vi.useRealTimers(); });

const mount = async () => { await act(async () => { render(<App />); }); };
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const build = () => act(async () => { useGameStore.setState({ isSpawnChunkLoaded: true, worldDrawn: true }); });
const press = (id) => act(async () => { fireEvent.click(screen.getByTestId(id)); });
const grant = () => act(async () => { setActive(true); });
const key = (code) => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); });
const atTitle = () => !!screen.queryByTestId('title-screen') && !useGameStore.getState().gameStarted;

describe('what a new player is told waits for play', () => {
  it('the first lines come after Start, however long the title was read', async () => {
    await mount();
    await build();
    await wait(60000);
    expect(localStorage.getItem('crafty_onboarded'), 'marked as told before anything was').toBeNull();
    await press('title-start');
    await grant();
    await wait(1700);
    expect(said.now).toContain('notice.tip.loop');
    await wait(7000);
    expect(said.now).toContain('notice.tip.goal');
  });

  it('what a load owes, and a dusk that falls due at the title, are read in play, one line after another', async () => {
    localStorage.setItem('crafty_onboarded', '1');
    useGameStore.setState({ _bootNotices: [['First thing owed', 'reward'], ['Second thing owed', 'reward']] });
    await mount();
    await build();
    act(() => { useGameStore.getState().addNotification('Dusk is near', 'warn'); }); // as ui/DuskWarning.jsx says it, once a day
    expect(screen.queryByTestId('title-notice'), 'the title says what belongs to the world').toBeNull();
    await wait(20000);
    await press('title-start');
    await wait(5000); // the browser has not given the mouse yet
    await grant();
    await wait(50);
    expect(said.now).toEqual(['First thing owed']);
    await act(async () => { setActive(false); }); // a menu, before the rest has been told: nothing is told behind it
    await wait(20000);
    expect(useGameStore.getState().showSettings, 'SETUP: the pause page is not up').toBe(true);
    await act(async () => { useGameStore.setState({ showSettings: false }); }); // closed: the mouse is not granted behind it (player/keys.ts)
    await grant();
    await wait(50);
    expect(said.now).toEqual(['Second thing owed']);
    await wait(4600); // one is gone before the next comes
    expect(said.now).toEqual(['Dusk is near']);
    await wait(4600);
    expect(said.now).toEqual([]);
  });
});

describe('the title is left by its own buttons', () => {
  it('a world that finishes building asks for the mouse only when Start was pressed', async () => {
    await mount();
    await build();
    await wait(200);
    expect(asks, 'the game began by itself').not.toHaveBeenCalled();
    cleanup();
    useGameStore.setState({ isSpawnChunkLoaded: false, worldDrawn: false });
    await mount();
    await press('title-start');
    asks.mockClear();
    await act(async () => { useGameStore.setState({ isSpawnChunkLoaded: true }); });
    await wait(200);
    expect(asks, 'the land stood, but its picture was still being built').not.toHaveBeenCalled();
    await build();
    await wait(200);
    expect(asks, 'Start pressed early was forgotten').toHaveBeenCalledTimes(1);
  });

  it('nothing moves behind the painting while the world wakes, and it goes on once it is seen', async () => {
    const { isWorldFrozenNow } = await import('../../src/game/worldClock.ts');
    await mount();
    await press('title-start');
    await grant();
    await act(async () => { useGameStore.setState({ isSpawnChunkLoaded: true }); });
    expect({ painting: !!screen.queryByTestId('world-waking'), held: isWorldFrozenNow() }).toEqual({ painting: true, held: true });
    await build();
    expect({ painting: !!screen.queryByTestId('world-waking'), held: isWorldFrozenNow() }).toEqual({ painting: false, held: false });
  });

  it('Esc over a panel goes back to it, and the panel keys open nothing there', async () => {
    await mount();
    await build();
    await press('title-settings');
    await key('KeyJ');
    expect({ journal: useGameStore.getState().showQuestLog, settings: useGameStore.getState().showSettings }).toEqual({ journal: false, settings: true });
    await key('Escape');
    expect(useGameStore.getState().showSettings, 'SETUP: Esc did not close Settings').toBe(false);
    expect({ asks: asks.mock.calls.length, title: atTitle() }).toEqual({ asks: 0, title: true });
  });

});

describe('a right click on a chest, on Windows, where the menu comes at the release', () => {
  const rightClick = async (between) => {
    act(() => { window.document.body.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })); });
    await between?.();
    const menu = new MouseEvent('contextmenu', { button: 2, bubbles: true, cancelable: true });
    act(() => { document.body.dispatchEvent(menu); });
    return menu.defaultPrevented;
  };
  it('raises no menu over the chest it opened; one made in the panel keeps its Paste', async () => {
    await mount();
    await build();
    await press('title-start');
    await grant();
    const openChest = async () => { await act(async () => { useGameStore.setState({ showInventory: true }); setActive(false); }); };
    expect(await rightClick(openChest)).toBe(true);
    expect(await rightClick()).toBe(false);
  });
});

describe('a fight', () => {
  it('draws the pieces that show it, and never the whole screen anew', async () => {
    await mount();
    await build();
    await press('title-start');
    await grant();
    await wait(100);
    const S = () => useGameStore.getState();
    useGameStore.setState({ mana: 10 });
    await wait(10);
    const drew = {};
    const during = async (what, does) => { const was = scene.drawn; await act(async () => { does(); }); drew[what] = scene.drawn - was; };
    await during('a spell cast', () => { S().onSpellCast(); S().onSpellHit(); });
    await during('a block broken', () => S().onBlockBreak());
    await during('a block picked up', () => S().addToInventory('dirt', 1));
    await during('a kill\'s XP', () => S().grantXP(5, 'kill'));
    await during('a blow taken', () => useGameStore.setState({ playerHealth: 40 }));
    await during('a blow on the dragon', () => useGameStore.setState({ bossHealth: S().bossHealth - 20 }));
    await during('a notice', () => S().addNotification('notice.dusk'));
    const was = scene.drawn, had = S().mana;
    await wait(1000);
    expect(S().mana, 'SETUP: no mana came back').toBeGreaterThan(had);
    drew['a second of mana'] = scene.drawn - was;
    expect(Object.entries(drew).filter(([, n]) => n)).toEqual([]);
    expect(S().questState.stats, 'SETUP: the quest log counted nothing').toMatchObject({ spells: 1, blocks_broken: 1 });
  });
});

describe('a pause', () => {
  // Each write would have the whole world drawn anew for a second (render/stillPicture.ts), on a phone that lies there with its page open.
  it('writes nothing that is seen, whatever the night and its lord look for meanwhile', async () => {
    await mount();
    await build();
    await press('title-start');
    await grant();
    installNight();
    await act(async () => { useGameStore.setState({ playerPosition: { x: 5, y: 60, z: 5 }, isDay: false, nightCount: 2, hearthLit: true, opened: true }); });
    for (let i = 0; i < 20; i++) { tickWorldClock(performance.now()); await wait(100); }
    const news = vi.fn(), off = hearNews({ news });
    await wait(1000);
    expect(news, 'SETUP: nothing is told in play either').toHaveBeenCalled();
    await act(async () => { setActive(false); });
    tickWorldClock(performance.now());
    await wait(3000);
    news.mockClear();
    await wait(20_000);
    off();
    expect(news).not.toHaveBeenCalled();
  });
});

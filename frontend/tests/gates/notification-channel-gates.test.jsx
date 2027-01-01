// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, render, screen, cleanup } from '@testing-library/react';
import { useQuestSystem } from '../../src/quests/useQuestSystem.js';
import { NotificationStack } from '../../src/ui/hud/News.jsx';
import { useCratesWon } from '../../src/store/crateWon.ts';
import { useShownNotices } from '../../src/ui/useNotices.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { TOAST_MS } from '../../src/ui/notifications.js';
import DuskWarning from '../../src/ui/DuskWarning.jsx';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { useSurvivalMode } from '../../src/world/survivalSystem.js';
import { setActive } from '../../src/input/inputState.ts';
import { EVENTS, emit } from '../../src/game/eventBus.js';
import { newBook } from '../../src/powers/book.ts';
import { giveLessons } from '../../src/powers/lessons.ts';
import { useWonGear } from '../../src/ui/wonGear.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { CRATE } from '../../src/game/crates.ts';
import { forgetInvites } from '../../src/store/invites.ts';

// What the notices say and when, through the hook that takes them (quests/useQuestSystem.ts).
describe('the notification channel', () => {
  beforeEach(() => { useGameStore.setState({ questState: null, locale: 'en' }); vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); setActive(false); useGameStore.setState({ locale: 'en', coach: null, showPowers: false, gameStarted: false }); });

  it('the dusk key twice inside the window shows one toast; after the window, a second', () => {
    const { result } = renderHook(() => useQuestSystem());
    const add = () => act(() => useGameStore.getState().addNotification('notice.dusk', 'warn'));
    add();
    add();
    const dusk = () => result.current.notifications.filter((n) => n.key === 'notice.dusk');
    expect(dusk(), 'a repeat inside the window made a second toast').toHaveLength(1);
    const first = dusk()[0].id;
    act(() => { vi.advanceTimersByTime(TOAST_MS); });
    expect(dusk(), 'the first toast did not expire with its life').toHaveLength(0);
    add();
    expect(dusk().map((n) => n.id), 'the same news after the window was dropped').toEqual([first + 1]);
  });

  it('an invitation that had to wait its turn is said while what it asks for is there, and never once that is gone, or in another world', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'performance'] });
    forgetInvites();
    const { result } = renderHook(() => useQuestSystem()), keys = () => result.current.notifications.map((n) => n.key);
    const ask = (key, more) => act(() => useGameStore.getState().addNotification(key, 'quest', more)), wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
    let there = true;
    const asked = () => { ask('little.found'); wait(8000); ask('little.come', { holds: () => there }); expect(keys(), 'one at a time').toEqual([]); };
    asked(); wait(28_000);
    expect(keys()).toEqual(['little.come']);
    wait(60_000); asked(); there = false; wait(28_000);
    expect(keys()).toEqual([]);
    there = true;
    wait(60_000); asked(); act(() => useGameStore.setState((s) => ({ worldLoadedAt: s.worldLoadedAt + 1 }))); wait(28_000);
    expect(keys()).toEqual([]);
    forgetInvites();
  });

  it('different news inside the window both show, and a plain-text denial repeated at once shows twice', () => {
    // A denial (store/denyToast.js) is plain text and answers each press; dropping the second would refuse a press in silence.
    const { result } = renderHook(() => useQuestSystem());
    act(() => {
      useGameStore.getState().addNotification('notice.dusk', 'warn');
      useGameStore.getState().addNotification('Your fire is not full yet', 'warn');
      useGameStore.getState().addNotification('Your fire is not full yet', 'warn');
    });
    expect(result.current.notifications.map((n) => n.key || n.text)).toEqual(['notice.dusk', 'Your fire is not full yet', 'Your fire is not full yet']);
  });

  it('a keyed toast reads in Chinese when zh-CN is selected, and in English when it is not', () => {
    const { result } = renderHook(() => useQuestSystem());
    act(() => useGameStore.getState().addNotification('notice.dusk', 'warn', { vars: { how: '' } }));
    const { rerender } = render(<NotificationStack notifications={result.current.notifications} />);
    expect(screen.getByTestId('notification').textContent).toMatch(/^Dusk approaches/);
    expect(screen.getByTestId('notification').getAttribute('data-notification-key')).toBe('notice.dusk');
    act(() => useGameStore.setState({ locale: 'zh-CN' }));
    rerender(<NotificationStack notifications={result.current.notifications} />);
    expect(screen.getByTestId('notification').textContent).toBe('黄昏将至。火焰积满即可唤醒你的心。');
  });

  it('what waited for the first fight to end waits for a page to close too, though on touch the game keeps the input behind it', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
    useGameStore.setState({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true, coach: 'coach.roar', questSpine: { index: 3 }, runeBook: { ...newBook(), owed: ['spell'] } });
    setActive(true); // a finger's play: nothing lowers it for a page
    const { result } = renderHook(() => useQuestSystem());
    act(() => { for (const key of ['notice.element.frost', 'notice.rune']) useGameStore.getState().addNotification(key, 'quest', { vars: { key: '2' } }); });
    const shown = () => result.current.notifications.map((n) => n.key);
    act(() => useGameStore.setState({ coach: null }));
    expect(shown()).toEqual(['notice.element.frost']);
    act(() => useGameStore.setState({ showPowers: true }));
    act(() => { vi.advanceTimersByTime(12000); });
    act(() => useGameStore.setState({ showPowers: false }));
    expect(shown(), 'the second line was told behind the page').toEqual(['notice.rune']);
  });

  it('after the first fight one thing is told at a time, what was won stands alone, and no crate is spoken of that was opened', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
    useGameStore.setState((s) => ({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true, coach: 'coach.brute', questSpine: { index: 0 }, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [CRATE]: 1 } } }));
    setActive(true);
    const { result } = renderHook(() => useQuestSystem());
    const say = (...args) => act(() => useGameStore.getState().addNotification(...args)), shown = () => result.current.notifications.map((n) => n.key);
    const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });
    say('notice.element.frost', 'success', { vars: { key: '2' } });
    say('notice.questReward', 'reward', { vars: { parts: ['+75 XP'] }, each: true });
    say('notice.blood.crate', 'reward', { each: true });
    say('notice.weather.rain', 'quest');
    expect(GameMethods.telling()).toBe(false);
    act(() => useGameStore.setState((s) => ({ coach: null, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, [CRATE]: 0 } } })));
    expect(shown()).toEqual(['notice.element.frost']);
    expect(GameMethods.telling(), 'the first stones would rise under it').toBe(true);
    wait(TOAST_MS);
    expect(shown()).toEqual([]);
    act(() => useWonGear.setState({ up: 'Iron Sword' }));
    wait(5000);
    expect(shown(), 'told beside what was won').toEqual([]);
    expect(GameMethods.telling()).toBe(true);
    act(() => useWonGear.setState({ up: null }));
    expect(shown()).toEqual(['notice.weather.rain']);
    wait(10000);
    expect(shown()).toEqual([]);
    expect(GameMethods.telling()).toBe(false);
  });

  describe('in a friends\' world, which runs on behind a page', () => {
    let said, off;
    const seconds = (n) => { for (let i = 0; i < n; i++) act(() => { vi.advanceTimersByTime(1000); }); };
    const say = (...args) => act(() => useGameStore.getState().addNotification(...args));
    const page = (up) => act(() => useGameStore.setState({ showInventory: up }));
    const tab = (visible) => { Object.defineProperty(document, 'visibilityState', { value: visible ? 'visible' : 'hidden', configurable: true }); act(() => { document.dispatchEvent(new Event('visibilitychange')); }); };
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
      useGameStore.setState({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true, isDay: true, questSpine: { index: 3 } });
      setActive(true);
      renderHook(() => useQuestSystem());
      said = [];
      off = useShownNotices.subscribe((s, was) => { for (const n of s.notices) if (!was.notices.includes(n)) said.push(n.vars?.items ? n.vars.items.join() : n.key); });
    });
    afterEach(() => { off(); tab(true); useGameStore.setState({ showInventory: false }); });
    const news = () => {
      say('notice.looted', 'loot', { vars: { items: ['Bone'] }, each: true });
      say('notice.dusk', 'warn');
      say('notice.weather.rain', 'info');
      say('notice.questComplete', 'quest', { vars: { title: 'Hunter' }, each: true });
      say('notice.looted', 'loot', { vars: { items: ['Leather'] }, each: true });
    };

    it('what is said behind the page is told once it closes, one line after another, and all that was picked up in one', () => {
      page(true);
      news();
      seconds(10);
      expect(said).toEqual([]);
      page(false);
      seconds(15);
      expect(said).toEqual(['notice.dusk', 'notice.weather.rain', 'notice.questComplete', 'Bone,Leather']);
    });

    it('after minutes behind it only what still matters is told', () => {
      page(true);
      news();
      seconds(90);
      act(() => useGameStore.setState({ isDay: false }));
      page(false);
      seconds(15);
      expect(said).toEqual(['notice.questComplete']);
    });

    it('that the game cannot save is told to whoever comes back to the tab, however late, before all else, and stays long enough to be read', () => {
      tab(false);
      say('notice.questComplete', 'quest', { vars: { title: 'Hunter' }, each: true });
      say('save.failed', 'warning');
      seconds(200);
      expect(said).toEqual([]);
      tab(true);
      expect(said).toEqual(['save.failed']);
      seconds(10);
      expect(useShownNotices.getState().notices.map((n) => n.key)).toEqual(['save.failed']);
    });

    it('and told while a prize is up, which holds back everything else', () => {
      page(true);
      say('notice.questComplete', 'quest', { vars: { title: 'Hunter' }, each: true });
      say('save.failed', 'warning');
      act(() => { useCratesWon.setState({ all: [{}] }); });
      page(false);
      seconds(12);
      expect(said).toEqual(['save.failed']);
      act(() => { useCratesWon.setState({ all: [] }); });
      seconds(12);
      expect(said).toEqual(['save.failed', 'notice.questComplete']);
    });

    it('and told again, whole, to whoever opened a page a moment after it came up', () => {
      say('save.failed', 'warning');
      seconds(1);
      page(true);
      seconds(20);
      page(false);
      seconds(10);
      expect(useShownNotices.getState().notices.map((n) => n.key)).toEqual(['save.failed']);
      seconds(5);
      expect(useShownNotices.getState().notices).toEqual([]);
    });
  });

  it.each([['told once after it', ['spell', 'heavy'], ['notice.rune']], ['not told once they are chosen', [], []]])('runes to choose, raised at every level before the first night is over, are %s', (_how, owed, told) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
    useGameStore.setState({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true, questSpine: { index: 2 }, runeBook: { ...newBook(), owed: ['spell', 'heavy'] } });
    setActive(true);
    renderHook(() => useQuestSystem());
    const said = [], off = useShownNotices.subscribe((s, was) => { for (const n of s.notices) if (!was.notices.includes(n)) said.push(n.key); });
    const seconds = (n) => { for (let i = 0; i < n; i++) act(() => { vi.advanceTimersByTime(1000); }); };
    for (let level = 2; level < 7; level++) { act(() => useGameStore.getState().addNotification('notice.rune', 'reward', { vars: { key: 'K' } })); seconds(30); }
    expect(said).toEqual([]);
    act(() => useGameStore.setState({ questSpine: { index: 3 }, runeBook: { ...newBook(), owed } }));
    seconds(30);
    off();
    expect(said).toEqual(told);
  });

  it.each([['in one visit', false], ['when the page was closed in the night', true]])('what a level brings before the first night is over is taught after it, %s', (_how, closed) => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
    useGameStore.setState({ isSpawnChunkLoaded: true, gameStarted: true, atTitle: false, isAlive: true, questSpine: { index: 2 }, spineTalk: () => null, level: 2, binds: 0, runeBook: newBook() });
    setActive(true);
    const open = () => { const log = renderHook(() => useQuestSystem()), end = giveLessons(); return () => { end(); log.unmount(); }; };
    let close = open();
    act(() => { useGameStore.setState({ level: 5 }); emit(EVENTS.levelUp, 5); useGameStore.setState({ binds: 2 }); });
    if (closed) { close(); close = open(); }
    const said = [], off = useShownNotices.subscribe((s, was) => { for (const n of s.notices) if (!was.notices.includes(n)) said.push(n.key); });
    const night = () => { for (let i = 0; i < 30; i++) act(() => { vi.advanceTimersByTime(1000); }); };
    night();
    expect(said).toEqual([]);
    act(() => useGameStore.setState({ questSpine: { index: 3 } }));
    night();
    close();
    expect(said).toEqual(['notice.element.storm', 'notice.element.void', 'notice.bind']);
    // Whoever comes back later has learnt them, and so has an old save, which the night's chunk puts past its first night as it comes in.
    for (const saved of [3, 2]) {
      said.length = 0;
      useGameStore.setState({ questSpine: { index: saved }, spineTalk: null });
      close = open();
      act(() => { useGameStore.setState({ questSpine: { index: 3 } }); useGameStore.setState({ spineTalk: () => null }); });
      night();
      close();
      expect(said).toEqual([]);
    }
    off();
  });

  it('on an upright phone the news waits for what a villager says, which stands in its place; elsewhere both are up', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearInterval'] });
    useGameStore.setState({ isSpawnChunkLoaded: true, isAlive: true });
    setActive(true);
    const { result } = renderHook(() => useQuestSystem());
    const levelInTheCard = () => {
      act(() => { useGameStore.setState({ spineCard: { mode: 'done', index: 0, at: 0 } }); useGameStore.getState().addNotification('notice.element.frost', 'success', { vars: { key: '2' } }); });
      const beside = result.current.notifications.length;
      act(() => { vi.advanceTimersByTime(12000); useGameStore.setState({ spineCard: null }); });
      return { beside, after: result.current.notifications.length };
    };
    expect(levelInTheCard()).toEqual({ beside: 1, after: 0 });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    const { innerWidth: w, innerHeight: h } = window;
    act(() => { Object.assign(window, { innerWidth: 390, innerHeight: 844 }); window.dispatchEvent(new Event('resize')); });
    expect(levelInTheCard()).toEqual({ beside: 0, after: 1 });
    Object.assign(window, { innerWidth: w, innerHeight: h });
    delete navigator.maxTouchPoints;
  });

  it('the dusk watcher sends the dusk KEY once on the edge, and again only after a night', () => {
    const sent = [];
    useGameStore.setState({ addNotification: (msg, type) => sent.push([msg, type]), gameTime: HALF_CYCLE_UNITS * 0.5, isDay: true });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'Date'] });
    render(<DuskWarning />);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(sent, 'SETUP: the watcher warned in the middle of the day').toEqual([]);
    act(() => { useGameStore.setState({ gameTime: HALF_CYCLE_UNITS * 0.95 }); vi.advanceTimersByTime(5000); });
    expect(sent).toEqual([['notice.dusk', 'warn']]);
    act(() => { useGameStore.setState({ gameTime: HALF_CYCLE_UNITS * 1.5, isDay: false }); vi.advanceTimersByTime(2000); });
    act(() => { useGameStore.setState({ gameTime: HALF_CYCLE_UNITS * 2.95, isDay: true }); vi.advanceTimersByTime(2000); });
    expect(sent, 'the next dusk, after a night, did not warn again').toHaveLength(2);
  });

  it('nightfall sends the numbered siege key, and a dawn the dawn key: no banner of their own', () => {
    const sent = [];
    useGameStore.setState({ addNotification: (msg, type, o) => sent.push([msg, type, o?.vars]), nightCount: 3, lastRewardedNight: 3 });
    const { rerender } = renderHook(({ day }) => useSurvivalMode(day), { initialProps: { day: true } });
    rerender({ day: false }); // the isDay edge alone is what a load into night looks like: no notice
    expect(sent, 'a load into night raised the siege notice').toEqual([]);
    act(() => emit(EVENTS.nightfall, 3, 0)); // the clock's crossing
    expect(sent).toEqual([['notice.siege.intensifies', 'danger', { n: 3 }]]);
    rerender({ day: true }); // night 3 already rewarded: the plain dawn notice
    expect(sent[1]).toEqual(['notice.dawn', 'warn', undefined]);
  });

  it('a name inside a notice is a key too, shown in the selected language', () => {
    const { result } = renderHook(() => useQuestSystem());
    act(() => useGameStore.getState().addNotification('notice.bossDefeated', 'danger', { vars: { boss: { key: 'boss.dragonRisen' }, xp: 900 } }));
    const { rerender } = render(<NotificationStack notifications={result.current.notifications} />);
    expect(screen.getByTestId('notification').textContent).toBe('You have slain the Shadow Dragon Risen! +900 XP');
    act(() => useGameStore.setState({ locale: 'zh-CN' }));
    rerender(<NotificationStack notifications={result.current.notifications} />);
    expect(screen.getByTestId('notification').textContent).toBe('你击杀了复苏的暗影巨龙！+900 经验');
  });
});

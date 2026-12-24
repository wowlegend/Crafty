// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

// THE GRAPHICS LOST BEHIND THE TITLE. A phone short of memory drops them, and the title stood on a black canvas under
// "Graphics were reset by the system" with a second button over its own. The page reloads by
// itself once if the browser has not brought them back, and Start is a way back too.
const reload = vi.fn();
vi.mock('../../src/game/pageReload.js', () => ({ reloadPage: () => reload() }));
import { useGameStore } from '../../src/store/useGameStore';
import { MotionProvider } from '../../src/ui/MotionProvider.jsx';
import { TitleScreen } from '../../src/ui/title/TitleScreen.jsx';
import { ContextLossPanel } from '../../src/ui/ContextLossPanel.jsx';

const mount = (onPlay = () => {}) => render(<MotionProvider><TitleScreen onPlay={onPlay} onOpen={() => {}} /><ContextLossPanel /></MotionProvider>);

beforeEach(() => {
  vi.useFakeTimers();
  reload.mockClear();
  window.sessionStorage.clear();
  useGameStore.setState({ isWebGLContextLost: false, isSpawnChunkLoaded: true, titleCovering: true, gameStarted: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); useGameStore.setState({ isWebGLContextLost: false, titleCovering: false }); });

describe('graphics lost behind the title', () => {
  it('no panel covers the title, and the page reloads by itself once a tab', () => {
    mount();
    act(() => useGameStore.setState({ isWebGLContextLost: true }));
    expect(screen.queryByTestId('context-loss-panel')).toBeNull();
    act(() => vi.advanceTimersByTime(5000));
    expect(reload).toHaveBeenCalledTimes(1);
    cleanup();
    mount();
    act(() => vi.advanceTimersByTime(60000));
    expect(reload, 'a phone that loses it every time reloads for ever').toHaveBeenCalledTimes(1);
  });

  it('a browser that brings the graphics back in time is left alone', () => {
    mount();
    act(() => useGameStore.setState({ isWebGLContextLost: true }));
    act(() => vi.advanceTimersByTime(1500));
    act(() => useGameStore.setState({ isWebGLContextLost: false }));
    act(() => vi.advanceTimersByTime(20000));
    expect(reload).not.toHaveBeenCalled();
  });

  it('Start while they are lost brings them back instead of starting a black game', () => {
    const play = vi.fn();
    mount(play);
    act(() => useGameStore.setState({ isWebGLContextLost: true }));
    fireEvent.click(document.querySelector('.title-play'));
    expect(play).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('the arrow keys on the title', () => {
  it('walk its list, and leave a page that stands over it to scroll and to turn its own dials', () => {
    mount();
    const walk = () => fireEvent.keyDown(document.body, { key: 'ArrowDown' });
    walk();
    const first = document.activeElement;
    expect(first?.closest('[data-testid=title-screen]'), 'the arrows no longer walk the title').toBeTruthy();
    useGameStore.setState({ panelCovering: true });
    try { walk(); } finally { useGameStore.setState({ panelCovering: false }); }
    expect(document.activeElement).toBe(first);
    walk();
    expect(document.activeElement).not.toBe(first);
  });
});

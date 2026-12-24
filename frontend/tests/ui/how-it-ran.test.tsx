// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { SettingsPanel } from '../../src/ui/panels/panelBundle.js';
import { DIARY_KEY } from '../../src/render/runDiary.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { whenLoaded } from '../_support/whenLoaded.js';

// The one way a player's own device can tell what happened on it: the record in storage, opened in Settings and copied.
const RUN = {
  start: Date.now() - 1000, played: 2_040_000, frames: 122_155, avg: 16.7, p99: 24, worst: 180, worstAt: 12, long: 3, early: 16.7, late: 16.7,
  tier: 'high', moves: [], losses: 0, errors: 0, said: [], closed: true,
  device: { ceiling: 'high', speed: null, renderer: 'WebGPU (apple)', canvas: [1912, 880], dpr: 2, screen: [440, 956, 3], touch: true, cap: 0 },
};
const written: string[] = [];
const clipboard = (writeText: (s: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
const open = () => { render(<SettingsPanel onClose={() => {}} showStats={false} setShowStats={() => {}} />); fireEvent.click(screen.getByTestId('how-it-ran')); };

beforeEach(() => { written.length = 0; useGameStore.setState({ locale: 'en' }); localStorage.setItem(DIARY_KEY, JSON.stringify([RUN])); });
afterEach(() => { cleanup(); Reflect.deleteProperty(navigator, 'clipboard'); localStorage.clear(); });

describe('Settings, How it ran', () => {
  it('opens to the visits kept, copies them, and shuts', async () => {
    clipboard(async (s) => { written.push(s); });
    open();
    expect(screen.getByTestId('how-it-ran-list').textContent).toContain('16.7 ms a frame (60 a second), slowest 1% 24 ms, worst 180 ms at 0:12.');
    fireEvent.click(screen.getByTestId('how-it-ran-copy'));
    expect(await whenLoaded(() => screen.queryByText('Copied'))).toBeTruthy();
    expect(written[0]).toContain('34 min');
    expect(written[0]).toContain('Frame limit: none.');
    fireEvent.click(screen.getByTestId('how-it-ran'));
    expect(screen.queryByTestId('how-it-ran-list')).toBeNull();
  });

  it('says so where the browser will not copy, and where nothing is kept', async () => {
    clipboard(() => Promise.reject(new Error('NotAllowedError')));
    open();
    fireEvent.click(screen.getByTestId('how-it-ran-copy'));
    expect(await whenLoaded(() => screen.queryByText(/Select the words/))).toBeTruthy();
    cleanup();
    localStorage.clear();
    open();
    expect(screen.getByTestId('how-it-ran-list').textContent).toMatch(/Nothing yet/);
    expect(screen.queryByTestId('how-it-ran-copy')).toBeNull();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

// The F3 readout, mounted: the frame count it publishes, the player's cap and the card's name.

const h = vi.hoisted(() => ({ frame: null, gl: null }));
vi.mock('@react-three/fiber', () => ({
  useFrame: (cb) => { h.frame = cb; },
  useThree: (sel) => sel({ gl: h.gl }),
}));

const { FrameStats } = await import('../../src/render/FrameStats.jsx');
const { trackRenderer, _resetGlDiagnosticsForTest } = await import('../../src/render/glDiagnostics.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

let clock = 0;
let lost = false;

const readout = () => document.querySelector('[data-testid="frame-stats"]');
/** Drive the stubbed useFrame callback at the given times (ms). The readout text refreshes at most every 250 ms. */
const frames = (...times) => { for (const t of times) { clock = t; h.frame(); } };

beforeEach(() => {
  clock = 0;
  lost = false;
  h.gl = {
    getPixelRatio: () => 1.5,
    domElement: { width: 100, height: 100 },
    backend: { get device() { return lost ? undefined : { adapterInfo: { vendor: 'apple', architecture: 'metal-3' } }; } },
  };
  trackRenderer(h.gl);
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  useGameStore.setState({ locale: 'en', qualityTier: 'high', frameCap: 60 });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  _resetGlDiagnosticsForTest();
  useGameStore.setState({ locale: 'en', frameCap: 60 });
});

describe('FrameStats, mounted', () => {
  it('publishes the frame count as data-fps, in every locale (F5)', () => {
    render(<FrameStats capActive />);
    expect(readout(), 'the readout element is not in the page — the instrument is dead').not.toBeNull();
    // Four frames inside one second; the refresh lands at 1000 (one frame seen) and at 1250 (all four).
    frames(1000, 1100, 1200, 1250);
    const el = readout();
    expect(el.dataset.fps, `data-fps after four frames in a second; the text is ${JSON.stringify(el.textContent)}`).toBe('4');
    expect(el.textContent.split('\n')[0], 'presence: the text carries the same count').toBe('4 FPS drawn · 83.3 ms');
    useGameStore.setState({ locale: 'zh-CN' });
    frames(1500);
    // Five frames now sit in the window ending at 1500 (1000 is exactly 500 old): the count follows, in Chinese text.
    expect(el.dataset.fps).toBe('5');
    expect(el.textContent.split('\n')[0], 'the zh-CN text must not be what a test parses').toBe('5 帧/秒（实际绘制） · 125 ms');
  });

  it('shows the cap in force, not a fixed 60 (F6)', () => {
    render(<FrameStats capActive />);
    frames(1000);
    expect(readout().textContent.split('\n')[1]).toBe('Tier High · DPR 1.50 · Frame cap 60 FPS');
    // frame-cap.spec holds a 1 fps cap through setState; the cap changes AFTER the readout mounted.
    useGameStore.setState({ frameCap: 1 });
    frames(1300);
    expect(readout().textContent.split('\n')[1], 'the readout still names the old cap').toBe('Tier High · DPR 1.50 · Frame cap 1 FPS');
  });

  it('names Unlimited when the cap is off, and follows the capActive PROP, not the store (review: mutant Sa)', () => {
    // The Unlimited setting: frameCap 0, so GameScene's capActive is false.
    useGameStore.setState({ frameCap: 0 });
    const { rerender } = render(<FrameStats capActive={false} />);
    frames(1000);
    expect(readout().textContent.split('\n')[1], 'frameCap 0 with the cap off must read Unlimited')
      .toBe('Tier High · DPR 1.50 · Frame cap Unlimited');
    // The cap turned on in Settings: GameScene re-renders FrameStats with capActive true.
    useGameStore.setState({ frameCap: 60 });
    rerender(<FrameStats capActive />);
    frames(1300);
    expect(readout().textContent.split('\n')[1], 'the cap came on and the readout did not follow the prop')
      .toBe('Tier High · DPR 1.50 · Frame cap 60 FPS');
    // A cap is SET but not in force. Only the prop knows that, so a readout deriving "capped" from the store reads 60 here.
    rerender(<FrameStats capActive={false} />);
    frames(1600);
    expect(readout().textContent.split('\n')[1], 'frameCap 60 not in force must read Unlimited')
      .toBe('Tier High · DPR 1.50 · Frame cap Unlimited');
  });

  it('the GPU line follows a card that is gone at its first read and then comes back (F4)', () => {
    lost = true;
    render(<FrameStats capActive />);
    frames(1000);
    expect(readout().textContent.split('\n')[2], 'a lost card reads "unknown"').toBe('GPU unknown');
    lost = false;
    frames(1300);
    expect(readout().textContent.split('\n')[2], 'the stuck "unknown" must be re-read once the card is back').toBe('GPU WebGPU (apple, metal-3)');
  });
});

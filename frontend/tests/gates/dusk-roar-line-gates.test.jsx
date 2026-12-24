// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import DuskWarning from '../../src/ui/DuskWarning.jsx';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { FIRST_BLOOD_NIGHT } from '../../src/game/bloodMoon.js';
import { NIGHT_STRINGS, mergeStrings } from '../../src/night/nightStrings.js';
import { tIn } from '../../src/i18n/i18n.js';
import { setPadHeld } from '../../src/input/pad.ts';
import { toNotification, notificationText } from '../../src/ui/notifications.js';

// The dusk warning says that a full fire wakes the Heart, and names its key only where there is a keyboard (game/ember.ts
// duskNotice). The watcher polls once a second and raises one notice on the rising edge into the dusk window
// (ui/DuskWarning.jsx); this reads the words the toast shows, in both languages.

const h = vi.hoisted(() => ({ touch: false }));
vi.mock('../../src/input/touchDevice', () => ({ isTouchUIMode: () => h.touch, isTouchDevice: () => h.touch }));

let raised;
beforeEach(() => {
  vi.useFakeTimers();
  raised = [];
  h.touch = false;
  useGameStore.setState({ isDay: true, gameTime: HALF_CYCLE_UNITS * 0.9, addNotification: (...a) => raised.push(a) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useGameStore.setState(useGameStore.getInitialState(), true);
});

/** The one notice the warning raised, as the toast shows it in each language. */
function shown() {
  render(<DuskWarning />);
  vi.advanceTimersByTime(1000);
  expect(raised.length, `SETUP: the warning raised ${raised.length} notices in the dusk window, not one`).toBe(1);
  const n = toNotification(...raised[0]);
  return { key: n.key, en: notificationText(n, (k, v) => tIn('en', k, v)), zh: notificationText(n, (k, v) => tIn('zh-CN', k, v)) };
}

describe('the dusk warning', () => {
  it('on the day a blood moon rises says so instead', () => {
    mergeStrings(NIGHT_STRINGS);
    useGameStore.setState({ worldSeed: 7, nightCount: FIRST_BLOOD_NIGHT - 1, bloodViews: {} }); // the night's chunk is in
    const s = shown();
    expect(s.key).toBe('notice.blood.dusk');
    expect([s.en, s.zh]).toEqual([NIGHT_STRINGS.en['notice.blood.dusk'], NIGHT_STRINGS['zh-CN']['notice.blood.dusk']]);
  });

  it('on a desktop names the key that wakes the Heart, in both languages', () => {
    const s = shown();
    expect([s.en, s.zh]).toEqual(['Dusk approaches. A full fire wakes your Heart (R).', '黄昏将至。火焰积满即可唤醒你的心（R）。']);
  });

  it('with a controller in hand names its buttons', () => {
    setPadHeld('xbox');
    const s = shown();
    setPadHeld(null);
    expect([s.en, s.zh]).toEqual(['Dusk approaches. A full fire wakes your Heart (L3 + R3).', '黄昏将至。火焰积满即可唤醒你的心（L3 + R3）。']);
  });

  it('on touch names none', () => {
    h.touch = true;
    const s = shown();
    expect([s.en, s.zh]).toEqual(['Dusk approaches. A full fire wakes your Heart.', '黄昏将至。火焰积满即可唤醒你的心。']);
  });
});

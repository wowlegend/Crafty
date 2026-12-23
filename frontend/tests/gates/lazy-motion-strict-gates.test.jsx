// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { motion, m } from 'framer-motion';
import { MotionProvider } from '../../src/ui/MotionProvider.jsx';
import { SoundProvider } from '../../src/SoundManager.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { MenuSystem } from '../../src/MenuSystem.jsx';
import { EndingScreen } from '../../src/ui/ending/EndingScreen.tsx';
import { DeathScreen } from '../../src/ui/hud/Over.jsx';
import { NotificationStack } from '../../src/ui/hud/News.jsx';
import { SimpleXPGainVisual, SimpleLevelUpEffect } from '../../src/SimpleExperienceSystem.jsx';
import DamageDirection, { DamageFlash } from '../../src/ui/DamageDirection.jsx';
import LowHealthVignette from '../../src/ui/LowHealthVignette.jsx';
import { setActive } from '../../src/input/inputState.js';

// EVERY ANIMATED PANEL RENDERS `m`, UNDER THE APP'S OWN STRICT LazyMotion PROVIDER (W2-L, DECISIONS 2026-10-30).
//
// `motion` ships every framer-motion feature (drag, layout, projection) into the boot chunk; `m` ships none and takes
// the features from the nearest LazyMotion. MotionProvider (src/ui/MotionProvider.jsx) is that provider, App's outermost
// element, with `strict`: a `motion.*` component rendered anywhere under it THROWS in dev and test (framer-motion 12.43
// `useStrictMode`, skipped in a production build). So this mounts one real component from each of the modules that
// render an animated element, under that provider and no other, and a `motion.*` left in any of them is a throw
// here, naming the file in the failure.
//
// PRESENCE FIRST. The first two cases show the instrument can see both ways in this very environment: a `motion.div`
// under the provider throws (strict is live: an `m` mounted with no throw would otherwise prove nothing), and an `m.div`
// under it animates to a value strictly between its start and its end (the provider's features are live: a provider
// whose features never load renders every `m` frozen at its `initial`, which no throw would report).
//
// DENOMINATOR. ROWS is the list of mounted components; every one mounted, every marker found.
// It counts the table and nothing outside it: a module added to src is not seen here.
//
// WHAT THIS DOES NOT CHECK: a `motion.*` in a module this table lacks, or in a branch the mount does not reach (a
// conditional element behind an unopened state). The shipped artifact is held by scripts/ci/bundle-budget.mjs, which
// reads every built chunk for the drag and projection code only a full `motion` brings (the lazy panel chunk included,
// where the index ceiling is blind). A second React root rendering `m` outside the
// provider is not seen either: today `src/index.jsx` has the only `createRoot`.
//
// Mutation-Proof: see the commit trailer.

const NOOP = () => {};

// framer-motion runs on performance.now, so slowing it stretches a tween across a stalled frame.
const slowPageClock = (factor) => { const real = performance.now.bind(performance), base = real(); performance.now = () => base + (real() - base) * factor; };
const restorePageClock = () => { if (Object.prototype.hasOwnProperty.call(performance, 'now')) delete performance.now; };
const PANELS_CLOSED = {
  showInventory: false, showForge: false, showMagic: false, showBuildingTools: false,
  showSettings: false, showChestInterface: false, showTradingInterface: false,
  showWorldManager: false, showCredits: false, showQuestLog: false,
};

/** The app's tree as far as a panel sees it: the strict provider outermost, then the sound context a few panels read. */
const inApp = ({ children }) => <MotionProvider><SoundProvider>{children}</SoundProvider></MotionProvider>;

// file: the module the component lives in (what the failure names). marker: what proves THIS component rendered.
const ROWS = [
  { file: 'MenuSystem.jsx', name: 'the title', marker: () => screen.getByRole('button', { name: /start adventure/i }),
    ui: () => <MenuSystem showAchievements={false} setShowAchievements={NOOP} showSpellUpgrades={false} setShowSpellUpgrades={NOOP}
      showStats={false} setShowStats={NOOP} isPointerLocked={false} setIsPointerLocked={NOOP}
      questSystem={{ achievements: [], unlockedAchievements: [], stats: {}, quests: [] }}
      gameState={{ ...PANELS_CLOSED, gameStarted: false, isAlive: true, requestPointerLock: NOOP }} /> },
  { file: 'ui/ending/EndingScreen.tsx', name: 'the ending', marker: () => screen.getByTestId('ending-stay'), ui: () => <EndingScreen /> },
  { file: 'ui/hud/Over.jsx', name: 'DeathScreen', marker: () => screen.getByTestId('death-screen'), ui: () => <DeathScreen onRespawn={NOOP} /> },
  { file: 'SimpleExperienceSystem.jsx', name: 'SimpleXPGainVisual', marker: () => screen.getByText('+7 XP'),
    ui: () => <SimpleXPGainVisual xpGains={[{ id: 1, amount: 3 }, { id: 2, amount: 4 }]} /> },
  { file: 'SimpleExperienceSystem.jsx', name: 'SimpleLevelUpEffect', marker: () => screen.getByText('Level 4'),
    ui: () => <SimpleLevelUpEffect levelUpEffects={[{ id: 1, level: 4 }]} onEffectComplete={NOOP} /> },
  { file: 'ui/hud/News.jsx', name: 'NotificationStack', marker: () => screen.getByTestId('notification'),
    ui: () => <NotificationStack notifications={[{ id: 1, type: 'info', text: 'hello' }]} /> },
  { file: 'ui/DamageDirection.jsx', name: 'DamageDirection', marker: () => screen.getByTestId('hit-from'),
    ui: () => { useGameStore.setState({ lastHitDir: { angle: 0, t: 1 } }); return <DamageDirection />; } },
  { file: 'ui/DamageDirection.jsx', name: 'DamageFlash', marker: () => screen.getByTestId('hit-flash'),
    ui: () => { useGameStore.setState({ damageFlash: true, screenShake: 1 }); return <DamageFlash />; } },
  { file: 'ui/LowHealthVignette.jsx', name: 'LowHealthVignette', marker: () => screen.getByTestId('low-health'),
    ui: () => { setActive(true); useGameStore.setState({ gameStarted: true, playerHealth: 5, maxHealth: 100 }); return <LowHealthVignette />; } },
];

const INITIAL = useGameStore.getInitialState();
beforeEach(() => { useGameStore.setState(INITIAL, true); });
afterEach(() => { cleanup(); restorePageClock(); useGameStore.setState(INITIAL, true); });

describe('the provider is strict and its features are live (the instrument sees both ways)', () => {
  it('a motion.div under the app provider throws, naming the rule', () => {
    // Without this, every mount below could pass on a provider that is not strict.
    const quiet = console.error;
    console.error = NOOP; // React logs the caught render error; the throw is the assertion
    try {
      expect(() => render(<motion.div />, { wrapper: MotionProvider }), 'a motion component under the provider did not throw: strict is off')
        .toThrow(/motion.*component.*LazyMotion|LazyMotion/);
    } finally {
      console.error = quiet;
    }
  });

  it('an m.div under the app provider animates: a value strictly between its start and its end is drawn', async () => {
    // Sampled on every animation frame the page gets. The tween runs against the clock framer-motion reads with
    // performance.now(): its frame loop clamps only its own delta (motion-dom batcher, maxElapsed 40), never an
    // animation's elapsed time, so a frame that stalls for longer than the tween steps over the whole of it and no middle
    // is ever drawn. The clock is slowed to a tenth (the sampler's own device), so the 0.5 s tween lasts 5 s and a stall
    // of a second still lands inside it. A provider whose features never loaded leaves the element at its `initial` forever.
    slowPageClock(0.1);
    render(<m.div data-testid="probe" initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ duration: 0.5, ease: 'linear' }} />, { wrapper: MotionProvider });
    const scaleOf = () => Number(/scale\(([\d.]+)\)/.exec(screen.getByTestId('probe').style.transform)?.[1] ?? 1);
    const seen = [];
    const deadline = Date.now() + 15000; // real time: performance.now is slowed
    while (Date.now() < deadline) {
      seen.push(scaleOf());
      if (seen.length > 3 && seen[seen.length - 1] === 1) break;
      await new Promise((r) => requestAnimationFrame(r));
    }
    const between = seen.filter((v) => v > 0.5 && v < 1);
    expect(seen[0], `the start was not the initial value: ${JSON.stringify(seen.slice(0, 5))}`).toBe(0.5);
    expect(seen[seen.length - 1], `it never reached its end in ${seen.length} samples`).toBe(1);
    expect(between.length, `it went from start to end with no value between them in ${seen.length} samples`).toBeGreaterThan(0);
  }, 30000);
});

describe('every module that renders an animated element mounts under the strict provider', () => {
  it.each(ROWS.map((r) => [r.file, r.name, r]))('%s: %s', async (_file, _name, row) => {
    render(row.ui(), { wrapper: inApp });
    if (row.after) row.after();
    expect(row.marker(), `${row.file} ${row.name} mounted without its marker: SETUP, the mount proves nothing`).toBeTruthy();
  });
});

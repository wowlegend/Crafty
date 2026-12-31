// page.tsx: `?speed` in the address. The game plays by itself in a world that nobody keeps, is timed as it goes, and says how
// fast this device ran it (docs/PERF-PROTOCOL.md says what each number is). The result stays on the device until its player
// copies it. This is a chunk of its own: only that address asks for it.
import { createRoot } from 'react-dom/client';
import { mergeStrings } from '../night/nightStrings.js';
import { setActive } from '../input/inputState.ts';
import { deviceLocale, loadSettings } from '../game/settingsPersist.ts';
import { readControls } from '../game/controlsSeen.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { borrowStorage } from './borrowed.ts';
import { watchFrames } from './frames.ts';
import { keptRuns, suddenEnds } from '../render/runDiary.ts';
import { asText, GONE, type SpeedResult } from './result.ts';
import { run } from './run.ts';
import { SpeedTest, type At } from './SpeedTest.tsx';
import { SPEED_WORDS } from './words.ts';

const KEPT = 'crafty_speed';
/** A phone that runs out of memory loads the page again, in the middle or while the result is read: what was measured until
 *  then is shown, not measured again. */
const RECENT_MS = 10 * 60_000;

/** Keeps the screen from going dark, for as long as the page is looked at. False where the browser wants a press for it. */
async function stayAwake() {
  if (!('wakeLock' in navigator)) return false;
  try { await navigator.wakeLock.request('screen'); return true; } catch { return false; }
}
/** A phone's slowest first visit takes a minute and a half. A game that has not come by now has failed, under this page. */
const NO_WORLD_MS = 4 * 60_000;
/** Resolves once `is` says yes. */
const when = (is: (s: ReturnType<typeof useGameStore.getState>) => boolean, left: AbortSignal) => new Promise<void>((done, stop) => {
  if (is(useGameStore.getState())) { done(); return; }
  const off = useGameStore.subscribe((s) => { if (is(s)) { off(); done(); } });
  left.addEventListener('abort', () => { off(); stop(left.reason); }, { once: true });
});

/** The game lies under this page and only the test plays it: nothing in it takes the focus or a press, and a player's key goes to what has the focus
 *  here and is heard by nobody else. The test gives its own to the window itself (scenes.ts). */
function overTheGame() {
  const game = document.getElementById('root');
  if (game) game.inert = true;
  for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (e) => { if (e.target instanceof Node) e.stopImmediatePropagation(); }, true);
}

export function openSpeedTest(boot: () => void) {
  const search = new URLSearchParams(location.search), quick = search.get('speed') === 'quick';
  const own = borrowStorage(), frames = watchFrames(), ends = suddenEnds(keptRuns(() => own));
  const forget = () => { try { own?.removeItem(KEPT); } catch { /* nothing was kept */ } };
  const keep = (result: SpeedResult) => { try { own?.setItem(KEPT, JSON.stringify({ when: Date.now(), result })); } catch { /* it is only lost to a crash */ } };
  const kept = (): SpeedResult | null => { try { const k = JSON.parse(own?.getItem(KEPT) ?? 'null'); return k && Date.now() - k.when < RECENT_MS ? k.result : null; } catch { return null; } };

  overTheGame();
  useGameStore.setState(readControls()); // it was made before the copies stood in: a new player's keys lay over the first scene as it was timed
  mergeStrings(SPEED_WORDS);
  const { locale = deviceLocale() } = loadSettings(localStorage);
  useGameStore.getState().setLocale(locale); // a kept result is shown with no game under it
  const root = createRoot(document.body.appendChild(Object.assign(document.createElement('div'), { id: 'speed' })));
  const left = new AbortController();
  const stop = (why: string) => left.abort(new Error(why));
  let begun = false, last: SpeedResult | null = null, step = 'the start';
  const show = (at: At) => {
    window.__craftySpeed = at.is === 'done' ? { done: true, result: at.result, text: at.result && asText(at.result, ends) } : { done: false, at };
    root.render(<SpeedTest at={at} ends={ends} onStart={start} onStop={() => stop('stopped by hand')} onLeave={() => { forget(); location.assign('/'); }} onAgain={() => { forget(); location.reload(); }} />);
  };

  async function start() {
    if (begun) return;
    begun = true;
    stayAwake();
    show({ is: 'ready' });
    try {
      const late = setTimeout(() => stop('the world never came'), NO_WORLD_MS);
      await when((s) => s.isSpawnChunkLoaded && s.worldDrawn && !!s.gameCamera && !!s.playerRigidBodyRef?.current, left.signal);
      clearTimeout(late);
      // The page has the input, as after a press on Start; it never asks for the mouse.
      useGameStore.setState({ requestPointerLock: null });
      setActive(true);
      useGameStore.getState().markGameStarted();
      const result = await run(frames, { quick, left: left.signal, at: (now) => { step = now; show({ is: 'playing', step: now }); }, keep: (r) => { last = r; keep({ ...r, stoppedAt: step }); } });
      keep(result);
      show({ is: 'done', result, again: false });
    } catch (e) {
      if (!left.signal.aborted) console.error('the speed test stopped', e);
      const why = e instanceof Error ? e.message : String(e);
      show({ is: 'done', why, result: last && { ...(last as SpeedResult), stoppedAt: `${step}: ${why}` }, again: true });
    }
    setActive(false);
  }

  const before = kept();
  if (before) { show({ is: 'done', result: before, again: true }); return; }
  // A window beside another one, on a laptop, is slowed down when it has not the focus. This one is timed, so it is told that it has.
  document.hasFocus = () => true;
  // oxlint-disable-next-line crafty/never -- it keeps the news from the rest
  window.addEventListener('blur', (e) => e.stopImmediatePropagation(), true);
  document.addEventListener('visibilitychange', () => { if (begun && document.visibilityState === 'hidden') stop('the page was left'); });
  // The game gets them back by itself (game/contextRecovery.ts), or says a moment later that it could not.
  useGameStore.subscribe((s) => { if (begun && s.graphicsLost) setTimeout(() => { const g = useGameStore.getState(); if (g.graphicsLost && !g.graphicsReturning) stop(GONE); }, 50); });
  show({ is: 'asked' });
  boot();
  // Where the screen stays on without a press, none is needed.
  stayAwake().then((awake) => { if (awake || quick) start(); });
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__debugLogs = window.__debugLogs || [];
  window.__debugListeners = window.__debugListeners || new Set();

  const addLog = (type: 'info' | 'warn' | 'error', args: unknown[]) => {
    const message = args.map(arg => {
      if (arg instanceof Error) return arg.stack || arg.toString();
      if (typeof arg === 'object') {
        try { return JSON.stringify(arg); } catch { return String(arg); }
      }
      return String(arg);
    }).join(' ');

    const logEntry = {
      id: Math.random().toString(36).substr(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      type,
      message
    };

    window.__debugLogs.push(logEntry);
    if (window.__debugLogs.length > 100) {
      window.__debugLogs.shift();
    }

    window.__debugListeners.forEach((listener: (entry: typeof logEntry) => void) => {
      try { listener(logEntry); } catch {}
    });
  };

  const origLog = console.log;
  const origWarn = console.warn;
  const origError = console.error;

  console.log = (...args) => { origLog(...args); addLog('info', args); };
  console.warn = (...args) => { origWarn(...args); addLog('warn', args); };
  console.error = (...args) => { origError(...args); addLog('error', args); };

  // addEventListener (not window.onerror = ) so we augment rather than clobber any other handler
  window.addEventListener('error', (event) => {
    addLog('error', [`error: ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`, event.error]);
  });

  window.addEventListener('unhandledrejection', (event) => {
    addLog('error', [`unhandledrejection: ${event.reason}`]);
  });
}

import ReactDOM from 'react-dom/client';
import './theme/hud.css';
import './theme/menu.css';
import './theme/pages.css';
import './theme/map.css';
import './theme/counters.css';
import './theme/firelight.css'; // before index.css, so a Tailwind utility on an element wins over these
import './index.css';
import './theme/fonts.css';
import './theme/cjkFonts.css';
import { applyThemeVars } from './theme/cssVars.ts';
import { startGame } from './startGame.tsx';
import { startTerrain } from './world/terrainStream.js';
import { useGameStore } from './store/useGameStore.jsx';
import { firstWords } from './ui/title/firstWords.ts';
import { readControls } from './game/controlsSeen.ts';
import { GameMethods } from './GameMethods.ts';
import { parseLookbookParam } from './render/lookbookState.js';
import { loadNightWhenBuilt } from './night/nightLoader.ts';
import { loadMissionsSurely } from './missions/missionLoader.ts';
import { loadShipSurely } from './ship/loader.ts';
import { loadFishingSurely } from './fishing/fishingLoader.ts';
import { loadCreatures } from './creatures/creatureLoader.ts';
import { robotEyes } from './robotEyes.ts';
import { surely } from './utils/late.ts';
import { picturesComeAgain, sheetsComeAgain } from './utils/comesAgain.ts';
import { keepPageAtTop } from './utils/pageTop.ts';
import { isTextEntry } from './input/textEntry.ts';
import { spare, worldSeen } from './utils/turns.ts';
import { askAhead } from './render/askAhead.ts';
import { registerServiceWorker } from './pwa/registerServiceWorker.ts';
import { fromIcon } from './input/fullScreen.ts';
import { countPlay } from './systems/countPlay.ts';

void askAhead();
applyThemeVars(); // write --ui-* onto :root before first paint
sheetsComeAgain(window);
picturesComeAgain(document);
keepPageAtTop(window, () => isTextEntry(document.activeElement));

// The page's start. `installSeam` opens the lookbook probe's door into the PRODUCTION build (render/lookbookInstall.js) or
// is undefined: that module is its own chunk, fetched only for a `?lookbook=1` page, so no player downloads it. Everything
// that waits on the store (the e2e boot, the probes, scripts/ci/prod-smoke.mjs) finds the seam installed the moment
// window.useGameStore exists, because both happen here in one run, before the first render.
function boot(installSeam: (() => void) | null) {
  if (typeof window !== 'undefined') {
    window.useGameStore = useGameStore;
    // DEV-only: the terrain verbs (mine/place/open) and the build raycasts live on GameMethods, a plain
    // module object Terrain populates on mount. Exposing it here lets an E2E drive the REAL verb closures
    // the mouse router calls, rather than a re-implementation — the same reason window.useGameStore and
    // window.__craftyTest exist. Added 2026-08-11 because no E2E had ever placed a block, in a game whose
    // core loop is build-by-day / survive-by-night, which is how an inert Building Tools panel survived on
    // four advertised entry surfaces. `import.meta.env.DEV` is statically false in prod, so this is
    // tree-shaken out of the shipped bundle.
    if (import.meta.env.DEV) window.GameMethods = GameMethods;
    window.__craftyEyes = robotEyes;
    installSeam?.();
  }

  // The world this tab plays is loaded before the first render (startGame.jsx, game/worldBoot.js). The renderer is chosen
  // while the title draws: only the world's scene waits for it (ui/lazyScene.js).
  countPlay(); // before a world of its own is begun
  startGame(ReactDOM.createRoot(document.getElementById('root')!));
  startTerrain(); // the ground of that world, built while the scene's code is still arriving
  // From here on what gets the game ready takes turns once there is a picture to hold up (utils/turns.ts).
  const seen = ({ isSpawnChunkLoaded, worldDrawn }: ReturnType<typeof useGameStore.getState>) => isSpawnChunkLoaded && worldDrawn;
  const now = useGameStore.getState();
  worldSeen(seen(now), now.gameStarted);
  useGameStore.subscribe((s, was) => { if (seen(s) !== seen(was) || s.gameStarted !== was.gameStarted) worldSeen(seen(s), s.gameStarted); });
  // The First Night's chunk, fetched once that world is built (night/nightLoader.js). It and the missions wait for nobody: a
  // game may be saved at dusk, or behind a mission's shut door.
  loadNightWhenBuilt();
  // The creature roster's chunk, fetched the same way (creatures/creatureLoader.js).
  loadNightWhenBuilt(useGameStore, surely(loadCreatures));
  // The missions' chunk, the same way (missions/missionLoader.js).
  loadNightWhenBuilt(useGameStore, loadMissionsSurely);
  // The ship's, the same way (ship/loader.ts).
  loadNightWhenBuilt(useGameStore, loadShipSurely);
  // Fishing's (fishing/fishingLoader.js).
  loadNightWhenBuilt(useGameStore, () => spare().then(loadFishingSurely));
}

// A `?lookbook=1` page boots when the seam's chunk arrives; if that fetch fails the page stops with the error, and only
// the probe opens that page. The destructuring is the form knip and the bundler read as using one export.
async function bootLookbookPage() {
  const { installLookbook } = await import('./render/lookbookInstall.js');
  boot(installLookbook);
}

// A player's page boots in this same run, and only a player's page keeps an offline copy: the lookbook probe measures
// frames, and a service worker's downloads in the background would be one more thing running beside them.
if (typeof window !== 'undefined' && parseLookbookParam(window.location?.search)) {
  bootLookbookPage();
} else if (typeof window !== 'undefined' && /[?&]speed\b/.test(window.location?.search ?? '')) {
  import('./speedTest/page.tsx').then(({ openSpeedTest }) => openSpeedTest(() => boot(null))).catch(() => location.replace('/')); // and never the game itself: its storage may be the test's by now
} else {
  const begin = () => { useGameStore.setState(readControls()); boot(null); loadNightWhenBuilt(useGameStore, registerServiceWorker); };
  const start = () => { const words = firstWords(); return words ? words.then(begin) : begin(); };
  // A link that carries worlds (game/worldArrival.ts) puts them here before the page looks for one to play.
  // The cookie stays where a browser throws away what a page kept, as Safari does after a week without a visit.
  const keepsHero = () => { try { return localStorage.getItem('crafty_kept_hero') !== null || /(^|; )hero_here=1/.test(document.cookie); } catch { return false; } };
  /** What was played on another device, waited for no longer than this even when its code does not come. */
  const heroComes = async () => {
    if (!keepsHero()) return;
    const late = AbortSignal.timeout(9000);
    await Promise.race([import('./net/keptHero.ts').then(({ arriveWithHero }) => arriveWithHero(late)).catch(() => {}), new Promise((ok) => { late.addEventListener('abort', ok); })]);
  };
  const carries = () => location.hash.startsWith('#CRAFTY1.');
  window.addEventListener('hashchange', () => { if (carries()) location.reload(); }); // pasted over the address of a game that is open
  /** Whether this page goes elsewhere: from the address the game had to the one it has, or back there for the worlds that one link did not hold. */
  const goesOn = async () => {
    const next = location.search.includes('moved=') ? (await import('./game/newHome.ts')).nextTrip() : null;
    if (carries()) { // a home screen icon opens such a link every time
      const said = await import('./game/worldArrival.ts').then(({ arriveWithWorlds }) => arriveWithWorlds()).catch(() => null);
      if (said) useGameStore.setState({ titleNotice: said });
    }
    if (next) { location.replace(next); return true; }
    if (!window.__home) return false;
    const went = await import('./game/newHome.ts').then(({ moveHome }) => moveHome(fromIcon()));
    if (went === 'tooBig') useGameStore.setState({ titleNotice: 'menu.tooBig' });
    return went === true;
  };
  /** The title's way to worlds of theirs at another address; it comes when it is known, and holds nothing up. */
  const others = () => {
    try { if (!window.__home && !localStorage.getItem('crafty_left_behind')) return; } catch { return; } // storage blocked
    void import('./game/newHome.ts').then(({ titleWay }) => titleWay()).then((way) => { if (way) useGameStore.setState({ titleWay: way }); });
  };
  if (carries() || window.__home) goesOn().catch(() => false).then((gone) => (gone ? undefined : heroComes().then(start).then(others)));
  else if (keepsHero()) heroComes().then(start);
  else { void start(); others(); }
}

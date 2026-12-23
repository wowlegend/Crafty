// lazyPanels.js — the panels, loaded on demand from ONE chunk (plan 2026-09-23-crafty-lazy-panels).
//
// Every on-demand panel (inventory, the Forge, magic, building, settings, spell upgrades, chest, trading, quest log,
// credits, world manager) was in the boot bundle, parsed before the first frame and paid for by every player who
// never opens half of them — and the byte budget for that chunk had 0.7 KB left. They now share one import():
// one request, one chunk. prefetchPanels() starts it once the game is idle, so the first panel a player opens is
// normally already there; a panel opened before that renders nothing for the moment the chunk takes (Suspense).
import { lazy, createElement, Component, Suspense, useEffect, useRef, useState, type ComponentProps, type ComponentType, type FunctionComponent, type LazyExoticComponent, type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { t } from '../../i18n/i18n.ts';

/**
 * `load`, run at most once while it is pending or has succeeded; a REJECTED load is forgotten, so the next call
 * tries again (offline, a CDN hiccup) instead of every panel failing for the rest of the session.
 */
export function onceRetrying<M>(load: () => Promise<M>): () => Promise<M> {
  let pending: Promise<M> | null = null;
  return () => {
    if (!pending) {
      pending = load().catch((err) => {
        pending = null;
        throw err;
      });
    }
    return pending;
  };
}

/**
 * One panel's failure stays in that panel (QUEUE R9.1). A rejected React.lazy rethrows its error on every render,
 * and the nearest boundary used to be the app-wide one: a panel opened while its chunk failed — offline, or a tab
 * left open across a deploy, whose old hashed chunk now 404s — replaced the whole game with the reload screen. This
 * renders nothing instead, and tells the panel to drop its failed lazy so the next open builds a fresh one.
 *
 * And it GIVES THE GAME BACK (review #8 #1, ultrareview U2, 2026-10-27): rendering null left the panel's open flag set,
 * and the onClose that clears it (and re-enters play) lives in the panel UI that never rendered — the player sat in
 * panel-open mode with nothing on screen, worst on touch. So it calls the panel's own onClose and tells the player.
 * Every error it sees is a LOAD failure: a panel that suspended on mount is re-mounted on the loaded path once the
 * chunk resolves, so a render bug never meets this boundary (pinned in lazy-panels-render-gates).
 */
interface BoundaryProps { onFail?: () => void; onChunkFail?: (() => void) | undefined; onClose?: (() => void) | undefined; children?: ReactNode }

export class PanelBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch() {
    this.props.onFail?.();
    this.props.onChunkFail?.();
    this.props.onClose?.();
  }
  override render() { return this.state.failed ? null : this.props.children; }
}

/** After a failed load a slot asks again this many times, SLOT_RETRY_MS after the failure and doubling. */
export const SLOT_RETRIES = 4;
export const SLOT_RETRY_MS = 4000;

/**
 * A piece of the world or the HUD that loads as its own chunk: `load` answers { default: Component }. While it loads, and
 * after it failed, `fallback` stands in its place. One failed fetch at boot (flaky Wi-Fi) drops the piece for some seconds
 * and never the game; the retries are bounded, so a tab left open across a deploy, whose hashed chunk now 404s, stops
 * asking. The count is the piece's and not each mounted copy's: the meadow mounts one a chunk, and a player who walked on in
 * such a tab asked five times more for every chunk they came to. After the last try only a copy mounted later asks again, at
 * most once a wait. A React.lazy keeps its rejection for good, so each try mounts a fresh one.
 */
export function lazySlot<C extends ComponentType<any>>(load: () => Promise<{ default: C }>, fallback: ReactNode = null): FunctionComponent<ComponentProps<C>> {
  const loadOnce = onceRetrying(load);
  let Lazy: LazyExoticComponent<C> | null = null, lost = 0, due = 0; // the tries lost in a row, and when the next may be made
  return function Slot(props: ComponentProps<C>) {
    const [failed, setFailed] = useState(() => performance.now() < due);
    useEffect(() => {
      if (!failed || lost > SLOT_RETRIES) return undefined;
      const timer = setTimeout(() => setFailed(false), due - performance.now());
      return () => clearTimeout(timer);
    }, [failed]);
    if (failed) return fallback;
    const Piece = (Lazy ??= lazy(loadOnce));
    const onFail = () => {
      if (Lazy === Piece) {
        Lazy = null;
        due = performance.now() + SLOT_RETRY_MS * 2 ** Math.min(lost, SLOT_RETRIES);
        lost += 1;
      }
      setFailed(true);
    };
    return createElement(PanelBoundary, { onFail },
      createElement(Suspense, { fallback }, createElement(Piece, props)));
  };
}

/**
 * The loader and a panel factory over any chunk loader (the tests drive a fake one; the game passes panelBundle).
 *
 * A panel whose chunk has LOADED renders the component directly (QUEUE R9.4): React.lazy suspends on its first
 * render even when its promise has already resolved (its .then marks it a microtask later — React 19.2.8's
 * lazyInitializer), so going through a lazy after the idle prefetch still showed a blank beat on every first open.
 * An instance that opened through the lazy stays on it: switching the element type under an open panel would
 * remount it and drop its state.
 */
export function makeLazyPanels<M extends { readonly [name: string]: ComponentType<any> }>(load: () => Promise<M>, { onChunkFail }: { onChunkFail?: () => void } = {}) {
  let loaded: M | null = null;
  const loadPanels = onceRetrying(() => load().then((m) => { loaded = m; return m; }));
  const lazyPanel = <K extends string & keyof M>(name: K) => {
    let Lazy: LazyExoticComponent<M[K]> | null = null;
    const Panel: FunctionComponent<ComponentProps<M[K]>> = (props) => {
      const direct = useRef(loaded !== null);
      if (direct.current) return createElement(loaded![name], props);
      if (!Lazy) Lazy = lazy(() => loadPanels().then((m) => ({ default: m[name] })));
      return createElement(PanelBoundary, { onFail: () => { Lazy = null; }, onChunkFail, onClose: props.onClose }, createElement(Lazy, props));
    };
    Panel.displayName = `Panel(${name})`;
    return Panel;
  };
  return { loadPanels, lazyPanel };
}

// The player hears why the panel did not open. Offline, or a tab left open across a deploy (its old hashed chunk now
// 404s on every retry) — the notice names both, since only a reload fixes the second.
const panels = makeLazyPanels(() => import('./panelBundle.js'), {
  // At the title it is said there (ui/title/TitleScreen.jsx): a notice would wait for play.
  onChunkFail: () => {
    if (useGameStore.getState().atTitle) useGameStore.setState({ titleNotice: 'notice.panelLoadFailed' });
    else useGameStore.getState().addNotification?.(t('notice.panelLoadFailed'), 'warn');
  },
});

/** The panel chunk, imported once (and again only after a failure). */
export const loadPanels = panels.loadPanels;

/** Start loading the panels without waiting (called on idle after boot). A failure here is silent: loadPanels retries. */
export function prefetchPanels() {
  loadPanels().catch(() => {});
}

const lazyPanel = panels.lazyPanel;
export const Inventory = lazyPanel('Inventory');
export const ForgePanel = lazyPanel('ForgePanel');
export const BuildingTools = lazyPanel('BuildingTools');
export const SettingsPanel = lazyPanel('SettingsPanel');
export const MagicSystem = lazyPanel('MagicSystem');
export const SpellUpgradePanel = lazyPanel('SpellUpgradePanel');
export const CreditsScreen = lazyPanel('CreditsScreen');
export const WorldManager = lazyPanel('WorldManager');
export const TradingInterface = lazyPanel('TradingInterface');
export const QuestLog = lazyPanel('QuestLog');
export const ChestInventoryPanel = lazyPanel('ChestInventoryPanel');
// The Journal's feats tab and the controls panel H opens joined them to make room in the boot chunk for the First
// Night (DECISIONS 2026-11-01 (W3-A PR C) item 495).
export const AchievementsPanel = lazyPanel('AchievementsPanel');
export const ControlsPanel = lazyPanel('ControlsPanel');
export const FieldGuidePanel = lazyPanel('FieldGuidePanel');
export const PupNamePanel = lazyPanel('PupNamePanel');
export const SeaMapPanel = lazyPanel('SeaMapPanel');
export const CratePanel = lazyPanel('CratePanel');
// Not panels: on-demand pieces nothing needs before the world is built, out of the boot chunk to make room under its
// ceiling (DECISIONS 2026-11-01 (W3-A PR C) item 480). The boss bar shows in a fight only, the Show Stats readout on F3
// or its setting only; each mounts inside its own <Suspense>, so a first mount before the idle prefetch suspends itself
// and nothing around it.
export const BossHealthBar = lazyPanel('BossHealthBar');
export const FrameStats = lazyPanel('FrameStats');
// The end of the game, seen once in it.
export const VictoryScreen = lazyPanel('VictoryScreen');

// lazyPanels.ts: every panel, from one download (panelBundle.ts) that is asked for once the game is idle. One opened before it is here shows
// nothing for that moment.
import { lazy, createElement, useRef, type ComponentProps, type ComponentType, type FunctionComponent, type LazyExoticComponent } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { t } from '../../i18n/i18n.ts';
import { onceRetrying, PanelBoundary } from '../../utils/late.ts';

/**
 * A panel whose download is here is drawn straight away: a lazy suspends at its first render even when it has long resolved, and the panel would
 * blink. One that opened through the lazy stays on it, since another type under an open panel would mount it anew and lose its state.
 */
function makeLazyPanels<M extends { readonly [name: string]: ComponentType<any> }>(load: () => Promise<M>, { onChunkFail }: { onChunkFail?: () => void } = {}) {
  let loaded: M | null = null;
  const loadPanels = onceRetrying(() => load().then((m) => { loaded = m; return m; }));
  const lazyPanel = <K extends string & keyof M>(name: K) => {
    let Lazy: LazyExoticComponent<M[K]> | null = null;
    const Panel: FunctionComponent<ComponentProps<M[K]>> = (props) => {
      const direct = useRef(loaded !== null);
      if (direct.current) return createElement(loaded![name], props);
      // oxlint-disable-next-line crafty/never -- dropped by onFail, so the next open asks again
      if (!Lazy) Lazy = lazy(() => loadPanels().then((m) => ({ default: m[name] })));
      return createElement(PanelBoundary, { onFail: () => { Lazy = null; }, onChunkFail, onClose: props.onClose }, createElement(Lazy, props));
    };
    Panel.displayName = `Panel(${name})`;
    return Panel;
  };
  return { loadPanels, lazyPanel };
}

// Offline, or a tab left open while a new version came, whose old file is gone: the notice names both, since only a reload helps the second.
const said = {
  // At the title it is said there (ui/title/TitleScreen.tsx): a notice would wait for play.
  onChunkFail: () => {
    if (useGameStore.getState().atTitle) useGameStore.setState({ titleNotice: 'notice.panelLoadFailed' });
    else useGameStore.getState().addNotification?.(t('notice.panelLoadFailed'), 'warn');
  },
};
const panels = makeLazyPanels(() => import('./panelBundle.js'), said);

export const loadPanels = panels.loadPanels;

/** Ask for them ahead of need. A failure is nobody's yet: the panel that is opened asks again. */
export function prefetchPanels() {
  loadPanels().catch(() => {});
}

const lazyPanel = panels.lazyPanel;
export const Inventory = lazyPanel('Inventory');
export const LandMapPage = lazyPanel('LandMapPage');
export const ForgePanel = lazyPanel('ForgePanel');
export const BuildingTools = lazyPanel('BuildingTools');
export const SettingsPanel = lazyPanel('SettingsPanel');
export const PowersPanel = lazyPanel('PowersPanel');
export const CreditsScreen = lazyPanel('CreditsScreen');
export const WorldManager = lazyPanel('WorldManager');
export const TradingInterface = lazyPanel('TradingInterface');
export const QuestLog = lazyPanel('QuestLog');
export const ChestInventoryPanel = lazyPanel('ChestInventoryPanel');
export const AchievementsPanel = lazyPanel('AchievementsPanel');
export const ControlsPanel = lazyPanel('ControlsPanel');
export const FieldGuidePanel = lazyPanel('FieldGuidePanel');
export const PupNamePanel = lazyPanel('PupNamePanel');
export const SeaMapPanel = lazyPanel('SeaMapPanel');
export const CratePanel = lazyPanel('CratePanel');
export const DarkPage = lazyPanel('DarkPage');
export const HomeScreenPage = lazyPanel('HomeScreenPage');
export const PicturePage = lazyPanel('PicturePage');
// Not panels, but wanted as late: the title's word about the icon on a phone that needs it, the dragon's bar and the readout of F3.
export const HomeScreenOffer = lazyPanel('HomeScreenOffer');
export const InsideAppOffer = lazyPanel('InsideAppOffer');
export const BossHealthBar = lazyPanel('BossHealthBar');
export const FrameStats = lazyPanel('FrameStats');
/** The friends' panel, with the friends' own code. */
export const CoopPanel = makeLazyPanels(() => import('../../net/ui/CoopPanel.tsx'), said).lazyPanel('CoopPanel');
/** The shop's page and the storybook, which most visits never ask for. */
export const ShopPage = makeLazyPanels(() => import('../shop/ShopPage.tsx'), said).lazyPanel('ShopPage');

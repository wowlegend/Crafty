// loader.ts: the Shadow Dragon's code is its own chunk. encounter.ts preloads it once the player qualifies for a fight, so it is normally
// in long before the arrival; GameScene mounts <LazyDragon> only while the fight is on.
import { lazy, createElement, Component, Suspense, useRef, type ComponentProps, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react';
import { onceRetrying, surely } from '../utils/late.ts';
import { useGameStore } from '../store/useGameStore';

type DragonModule = Pick<typeof import('./Dragon.tsx'), 'Dragon'>;
type DragonProps = ComponentProps<DragonModule['Dragon']>;

/** `importer` run at most once while pending or loaded, and again after a rejection (offline, a CDN hiccup). */
export function makeDragonLoader(importer: () => Promise<DragonModule>) {
  let mod: DragonModule | null = null;
  const load = onceRetrying(() => importer().then((m) => { mod = m; return m; })) as () => Promise<DragonModule>;
  return {
    load,
    // A failed preload is silent and tried again: the fight is minutes away, and a line that dropped it once has it in by then.
    preload: surely(load),
    loaded: () => mod,
  };
}

const dragonLoader = makeDragonLoader(() => import('./Dragon.tsx'));

export const preloadDragon = () => dragonLoader.preload();

/** The dragon is drawn while its fight is on, and after the kill while it collapses (the store's dragonDying). */
export const dragonMounted = ({ bossActive, dragonDying }: { bossActive: boolean; dragonDying: boolean }) => !!(bossActive || dragonDying);

/** A failed chunk is tried again this long after the failure, this many times, before the encounter is suspended. */
export const DRAGON_RETRY_MS = 5000;
export const DRAGON_RETRIES = 3;

/** The dragon's failure stays the dragon's: it renders nothing, tells the player, and mounts again after DRAGON_RETRY_MS, DRAGON_RETRIES
 *  times; then the encounter is suspended with its health kept. A tab left open across a deploy asks for a chunk that is gone, and only a
 *  reload cures that. `children` is a function of the attempt, since a rejected React.lazy rethrows on every render. */
interface Told { notify?: (key: string) => void; onGiveUp?: () => void }
class DragonBoundary extends Component<Told & { children?: (attempt: number) => ReactNode }, { failed: boolean; attempt: number }> {
  timer: ReturnType<typeof setTimeout> | null;
  constructor(props: Told) {
    super(props);
    this.state = { failed: false, attempt: 0 };
    this.timer = null;
  }
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch() {
    const { notify, onGiveUp } = this.props;
    if (this.state.attempt >= DRAGON_RETRIES) {
      notify?.('notice.dragonLoadGaveUp');
      onGiveUp?.();
      return;
    }
    notify?.('notice.dragonLoadFailed');
    this.timer = setTimeout(() => {
      this.timer = null;
      this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
    }, DRAGON_RETRY_MS);
  }
  override componentWillUnmount() { if (this.timer) clearTimeout(this.timer); }
  override render() { return this.state.failed ? null : this.props.children?.(this.state.attempt); }
}

/** The dragon over `loader`. Once the chunk is in it is rendered directly: React.lazy suspends on its first render even when its promise
 *  has resolved. Until then the lazy sits in a <Suspense> of its own: GameScene's also wraps the world, the player and the picture, and
 *  would hide them all. */
export function makeLazyDragon(loader: ReturnType<typeof makeDragonLoader>, { notify, onGiveUp }: Told = {}) {
  const Dragon = (props: DragonProps) => {
    const direct = useRef(loader.loaded() !== null);
    const lazies = useRef<LazyExoticComponent<ComponentType<any>>[]>([]);
    if (direct.current) return createElement(loader.loaded()!.Dragon, props);
    return createElement(DragonBoundary, { notify, onGiveUp, children: (attempt: number) => {
      if (!lazies.current[attempt]) {
        // oxlint-disable-next-line crafty/never -- a fresh one an attempt
        lazies.current[attempt] = lazy(() => loader.load().then((m) => ({ default: m.Dragon })));
      }
      return createElement(Suspense, { fallback: null }, createElement(lazies.current[attempt], props));
    } });
  };
  Dragon.displayName = 'LazyDragon';
  return Dragon;
}

export const LazyDragon = makeLazyDragon(dragonLoader, {
  notify: (key) => useGameStore.getState().addNotification?.(key, 'warning'),
  onGiveUp: () => useGameStore.getState().suspendBossEncounter?.(),
});

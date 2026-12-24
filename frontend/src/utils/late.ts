// late.ts: the parts of the game that come after the first picture, each its own download. Every one goes through here, since a
// bare React.lazy keeps its failure for good: one lost request took a player's magic away until they reloaded the page.
//   lazySlot      a piece of the world or the screen: `const Trees = lazySlot(() => import('./Trees.tsx'))`
//   surely        a part with no picture of its own, installed when it comes
//   Later         a piece whose code is here, and whose making would hold a frame up
//   onceRetrying  what somebody asks for at the moment they need it
import { spare, turn, type Rank } from './turns.ts';
import { createElement, Component, Suspense, useEffect, useState, type ComponentProps, type ComponentType, type FunctionComponent, type ReactNode } from 'react';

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

/** `load`, asked for again until it comes: at `wait`, doubling to a minute. For a part nothing else would ask for twice. */
export function surely<M>(load: () => Promise<M>, wait = 4000): () => Promise<unknown> {
  const ask = (ms: number): Promise<unknown> => load().catch(() => { setTimeout(() => ask(Math.min(60_000, ms * 2)), ms); });
  return () => ask(wait);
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
 * most once a wait. It is no React.lazy: what one of those brings React mounts when it has nothing else to do, and in the first seconds of a slow
 * machine it always has: the village's houses lay ready there for twelve seconds.
 */
export function lazySlot<C extends ComponentType<any>>(load: () => Promise<{ default: C }>, fallback: ReactNode = null, rank?: Rank): FunctionComponent<ComponentProps<C>> {
  let part: C | null = null, lost = 0, due = 0; // the tries lost in a row, and when the next may be made
  const fell = () => {
    if (performance.now() < due) return; // the same loss, told by another copy
    due = performance.now() + SLOT_RETRY_MS * 2 ** Math.min(lost, SLOT_RETRIES);
    lost += 1;
  };
  const loadOnce = onceRetrying(async () => {
    const got = await load();
    await turn(rank);
    part = got.default;
  });
  return function Slot(props: ComponentProps<C>) {
    const [failed, setFailed] = useState(() => performance.now() < due), [, see] = useState(false);
    useEffect(() => {
      if (!failed || lost > SLOT_RETRIES) return undefined;
      const timer = setTimeout(() => setFailed(false), due - performance.now());
      return () => clearTimeout(timer);
    }, [failed]);
    const onFail = () => { fell(); setFailed(true); };
    useEffect(() => {
      if (failed) return undefined;
      let here = true;
      loadOnce().then(() => { if (here) see(true); }, () => { fell(); if (here) setFailed(true); });
      return () => { here = false; };
    }, [failed]);
    if (failed || !part) return fallback;
    return createElement(PanelBoundary, { onFail }, createElement(Suspense, { fallback }, createElement(part, props)));
  };
}

/** What the world can do without for a moment longer, mounted in a spare frame of its own (utils/turns.ts); `soon`, in the next that is
 *  free, before all that can wait. */
export function Later({ children, soon = false }: { children?: ReactNode; soon?: boolean | Rank }) {
  const [due, setDue] = useState(false);
  useEffect(() => {
    let on = true;
    (soon ? turn(soon === true ? undefined : soon) : spare()).then(() => { if (on) setDue(true); });
    return () => { on = false; };
  }, [soon]);
  return due ? children : null;
}

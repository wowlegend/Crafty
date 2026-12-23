// FarFieldSlot.tsx: the far horizon loads as its own chunk, behind the panels' boundary.
//
// The boot chunk has a byte ceiling that is never raised (scripts/ci/bundle-budget.mjs). The horizon is the one large
// piece of scenery that draws nothing a player needs before the near chunks exist, so its mesh builder and shader
// arrive a moment after the canvas mounts, from a chunk the service worker precaches with the rest. A failed fetch
// (flaky Wi-Fi at boot) drops the horizon, never the game: the slot asks again a bounded number of times, doubling the
// wait, and a tab left open across a deploy, whose hashed chunk now 404s, stops asking.
import { lazy, Suspense, useEffect, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { PanelBoundary, onceRetrying } from '../ui/panels/lazyPanels.js';

const loadFarField = onceRetrying(() => import('./FarFieldView.tsx').then((m) => ({ default: m.FarField })));
let FarFieldLazy: LazyExoticComponent<ComponentType<{ renderDistance: number }>> | null = null;
export const FAR_FIELD_RETRIES = 4;
export const FAR_FIELD_RETRY_MS = 4000;

export function FarFieldSlot({ renderDistance }: { renderDistance: number }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed || attempt >= FAR_FIELD_RETRIES) return undefined;
    const t = setTimeout(() => { setFailed(false); setAttempt((a) => a + 1); }, FAR_FIELD_RETRY_MS * 2 ** attempt);
    return () => clearTimeout(t);
  }, [failed, attempt]);
  if (failed) return null;
  // A rejected React.lazy keeps its rejection for good, so a failure drops this one and a retry builds a fresh one.
  if (!FarFieldLazy) FarFieldLazy = lazy(loadFarField);
  return (
    <PanelBoundary onFail={() => { FarFieldLazy = null; setFailed(true); }}>
      <Suspense fallback={null}><FarFieldLazy renderDistance={renderDistance} /></Suspense>
    </PanelBoundary>
  );
}

// EndingSlot.tsx — where the ending shows, in the boot chunk. The dead see it once they rise: a friend may take the treasure
// while they are down, and the death screen has the page.
import { Suspense, lazy, useEffect, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { PanelBoundary } from '../../utils/late.ts';
import { closeEnding, loadEnding } from './ending.ts';

const RETRY_MS = [800, 2400];
// oxlint-disable-next-line crafty/never -- a fresh one an attempt
const fresh = (): LazyExoticComponent<ComponentType> => lazy(() => loadEnding().then((m: typeof import('./EndingScreen.tsx')) => ({ default: m.EndingScreen })));
let Screen = fresh();

/** Its chunk would not come after every try: the player hears that they won, and the game is theirs again. */
function giveBack() {
  useGameStore.getState().addNotification?.('ending.unloaded', 'success');
  closeEnding();
}

function Attempt() {
  const [failed, setFailed] = useState(0);
  const [mount, setMount] = useState(0);
  useEffect(() => {
    if (failed <= mount) return undefined;
    const wait = RETRY_MS[mount];
    if (wait === undefined) { giveBack(); return undefined; }
    const timer = setTimeout(() => setMount(failed), wait);
    return () => clearTimeout(timer);
  }, [failed, mount]);
  if (failed > mount) return <Veil />;
  return (
    <PanelBoundary key={mount} onFail={() => { Screen = fresh(); setFailed((n) => n + 1); }}>
      <Suspense fallback={<Veil />}><Screen /></Suspense>
    </PanelBoundary>
  );
}

const Veil = () => <div className="fixed inset-0 bg-ink/80 z-modal" data-testid="ending-veil" />;

export function EndingSlot() {
  const up = useGameStore((s) => s.endingPending && s.isAlive);
  return up ? <Attempt /> : null;
}

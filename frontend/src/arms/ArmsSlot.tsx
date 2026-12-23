// ArmsSlot.tsx — mounts the arms' chunk once the world is up. A chunk that fails to load is asked for again on the next
// mount; until it is in, a swing hits as it does and leaves no picture.
import { lazy, Suspense } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';

const ArmsVfx = lazy(() => import('./ArmsVfx.tsx').then((m) => ({ default: m.ArmsVfx })));

export const ArmsSlot = () => <PanelBoundary><Suspense fallback={null}><ArmsVfx /></Suspense></PanelBoundary>;

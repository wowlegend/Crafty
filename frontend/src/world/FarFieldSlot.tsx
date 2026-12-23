// FarFieldSlot.tsx: the far horizon loads as its own chunk, behind the panels' boundary.
//
// The boot chunk has a byte ceiling that is never raised (scripts/ci/bundle-budget.mjs). The horizon is the one large
// piece of scenery that draws nothing a player needs before the near chunks exist, so its mesh builder and shader
// arrive a moment after the canvas mounts, from a chunk the service worker precaches with the rest.
import { lazySlot } from '../ui/panels/lazyPanels.js';

export const FarFieldSlot = lazySlot(() => import('./FarFieldView.tsx').then((m) => ({ default: m.FarField })));

// PowersSlot.tsx: mounts the powers' chunk once the world is up, where they are on (on.ts).
import { lazy, Suspense } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { powersAsked, powersOn } from './on.ts';
import { WEBGPU } from '../render/rendererBackend.js';


const Rig = lazy(async () => {
  const [{ PowersRig }, { looks }, { wearNamed }] = await Promise.all([import('./PowersRig.tsx'), WEBGPU ? import('./fx/node.ts') : import('./fx/classic.ts'), import('./build.ts')]);
  if (powersAsked) wearNamed(powersAsked);
  return { default: () => <PowersRig looks={looks} /> };
});

export const PowersSlot = () => (!powersOn ? null : <PanelBoundary><Suspense fallback={null}><Rig /></Suspense></PanelBoundary>);

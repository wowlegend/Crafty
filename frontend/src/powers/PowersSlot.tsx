// PowersSlot.tsx: mounts the powers' chunk once the world is up. While they are being built they come with `?powers` in the address
// (`?powers=steel` wears a family of runes; build.ts wearNamed).
import { lazy, Suspense } from 'react';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { WEBGPU } from '../render/rendererBackend.js';

const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('powers');

const Rig = lazy(async () => {
  const [{ PowersRig }, { looks }, { wearNamed }] = await Promise.all([import('./PowersRig.tsx'), WEBGPU ? import('./fx/node.ts') : import('./fx/classic.ts'), import('./build.ts')]);
  if (asked) wearNamed(asked);
  return { default: () => <PowersRig looks={looks} /> };
});

export const PowersSlot = () => (asked === null ? null : <PanelBoundary><Suspense fallback={null}><Rig /></Suspense></PanelBoundary>);

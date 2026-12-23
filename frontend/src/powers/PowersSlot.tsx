// PowersSlot.tsx: mounts the powers' chunk once the world is up, where they are on (on.ts).
import { lazySlot } from '../utils/late.ts';
import { powersAsked } from './on.ts';
import { WEBGPU } from '../render/rendererBackend.js';

export const PowersSlot = lazySlot(async () => {
  const [{ PowersRig }, { looks }, { wearNamed }] = await Promise.all([import('./PowersRig.tsx'), WEBGPU ? import('./fx/node.ts') : import('./fx/classic.ts'), import('./build.ts')]);
  if (powersAsked) wearNamed(powersAsked);
  return { default: () => <PowersRig looks={looks} /> };
});

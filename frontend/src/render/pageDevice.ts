// pageDevice.ts: the device that the page asks for in its first line (index.html) is there seconds before the code that draws with it. A phone takes it from
// a page that is put away meanwhile, and three, given a dead one, draws nothing for good. So whoever comes for it asks here.
import { whenGraphicsAreBack } from './pageSight.ts';

/** As index.html asks. */
const another = () => whenGraphicsAreBack(async () => {
  const card = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  return card?.requestDevice({ requiredFeatures: [...card.features] as GPUFeatureName[] });
});

/** The page's device, until the renderer has taken it; where that one is known to be lost, one asked for in its place, the same for all who come. */
export async function livingDevice(): Promise<GPUDevice | undefined> {
  const asked = window.__device, device = await asked;
  if (!device || !await Promise.race([device.lost, null])) return device; // the loss stands first: one that has happened wins
  if (window.__device === asked) window.__device = another();
  return livingDevice();
}

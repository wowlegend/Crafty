// PowersSlot.tsx: mounts the powers' chunk once the world is up, where they are on (on.ts).
import { lazySlot } from '../utils/late.ts';
import { bonds, powersAsked } from './on.ts';

export const PowersSlot = lazySlot(async () => {
  const [{ PowersRig }, { looks }, { wearNamed }] = await Promise.all([import('./PowersRig.tsx'), import('./fx/node.ts'), import('./build.ts')]);
  // The stones that rise, once the rest is up.
  const Stones = bonds.on ? lazySlot(() => import('./stones/StonesView.tsx').then((m) => ({ default: m.Stones }))) : null;
  if (powersAsked) wearNamed(powersAsked);
  return { default: () => <><PowersRig looks={looks} />{Stones && <Stones />}</> };
});

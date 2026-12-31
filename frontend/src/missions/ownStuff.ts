// ownStuff.ts: what a view makes for itself, its materials and shapes, when its place comes near, let go of as it goes. The card keeps whatever was drawn, with all it
// holds, till its material says so: a walk past a hundred old stones would else end in a page the phone throws out.
import { useEffect, useMemo } from 'react';

interface Kept { dispose(): void }
export function useOwn<T extends Readonly<Record<string, Kept | readonly Kept[]>>>(make: () => T): T {
  const own = useMemo(make, []); // made once a mount, whatever is asked for later
  useEffect(() => () => { for (const m of Object.values(own).flat()) m.dispose(); }, [own]);
  return own;
}

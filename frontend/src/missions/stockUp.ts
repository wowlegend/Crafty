// stockUp.ts: has the worker make the missions' shapes (shapes.ts), and says when a load of them is there.
import { useEffect, useState } from 'react';
import { workOf } from './halls/quarry.ts';
import { keepAll } from './stock.ts';

type Which = 'homeShapes' | 'farShapes';
const loads = new Map<Which, Promise<void>>();
export function stockUp(which: Which) {
  let load = loads.get(which);
  if (!load) loads.set(which, load = workOf(which).then(keepAll));
  return load;
}
/** For a scene that is made of them: it stands there a moment later instead of stopping the game to make its own. */
export function useStock(which: Which) {
  const [here, setHere] = useState(false);
  useEffect(() => { let gone = false; void stockUp(which).then(() => { if (!gone) setHere(true); }); return () => { gone = true; }; }, [which]);
  return here;
}

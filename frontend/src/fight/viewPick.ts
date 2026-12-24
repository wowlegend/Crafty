// viewPick.ts: which of the two views the player picked: behind the hero, or the hero's own eyes. Kept for the next visit. Settings, the
// corner button and the V key all ask here; where the camera then stands is fightView.ts's.
import { useSyncExternalStore } from 'react';
import { notifyDenied } from '../store/denyToast.ts';

export type View = 'behind' | 'eyes';
const KEY = 'crafty-view';
const known = (v: string | null): View | null => (v === 'eyes' || v === 'behind' ? v : null);
function kept(): View {
  try { return known(new URLSearchParams(location.search).get('fight')) ?? known(localStorage.getItem(KEY)) ?? 'behind'; } catch { return 'behind'; }
}
// Read when first asked: a link that carries worlds (game/worldArrival.ts) may bring it after this file was read.
let view: View | null = null;
const told = new Set<() => void>();

export const viewNow = () => (view ??= kept());
export function setView(next: View) {
  view = next;
  try { localStorage.setItem(KEY, next); } catch { /* a private window keeps it for the visit */ }
  for (const f of told) f();
}
/** Whether the picture is that choice's now: a body not their own, a ship's wheel and a rod are each seen one way only (player/Player.tsx says). */
let free = true;
export const viewIsFree = (on: boolean) => { free = on; };
/** The key's and the corner button's: the other view, or why not now. A change nobody sees would come as a surprise later. */
export function turnView() {
  if (free) setView(viewNow() === 'eyes' ? 'behind' : 'eyes'); else notifyDenied('view-shut');
}
export const useView = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, viewNow);

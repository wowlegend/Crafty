// viewPick.ts: which of the two views the player picked: behind the hero, or the hero's own eyes. Kept for the next visit. Settings, the
// corner button and the V key all ask here; where the camera then stands is fightView.ts's.
import { useSyncExternalStore } from 'react';

export type View = 'behind' | 'eyes';
const KEY = 'crafty-view';
const known = (v: string | null): View | null => (v === 'eyes' || v === 'behind' ? v : null);
function kept(): View {
  try { return known(new URLSearchParams(location.search).get('fight')) ?? known(localStorage.getItem(KEY)) ?? 'behind'; } catch { return 'behind'; }
}
let view = kept();
const told = new Set<() => void>();

export const viewNow = () => view;
export function setView(next: View) {
  view = next;
  try { localStorage.setItem(KEY, next); } catch { /* a private window keeps it for the visit */ }
  for (const f of told) f();
}
export const otherView = () => setView(view === 'eyes' ? 'behind' : 'eyes');
export const useView = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, viewNow);

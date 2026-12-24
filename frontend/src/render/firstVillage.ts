// firstVillage.ts: who wakes at home sees the village in their first picture. Its houses are drawn by a program that a card builds for a second or two, and
// asked for after the first picture it came behind the grass: on a slow Mac the people stood on bare ground for twenty-five seconds.
import type { Object3D } from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { wakesAtHome } from './fetchAhead.ts';
import { stillToCome } from './stagedDraws.ts';

/** A save puts its player where they were a moment after it is read. */
const atHome = () => { const { resumeSpawn, playerPosition } = useGameStore.getState(); return wakesAtHome(resumeSpawn ?? playerPosition); };

/** The village once it is set out (HubModels.tsx), and how many frames have met it since. */
export const firstVillage: { stands: Object3D | null; met: number } = { stands: null, met: 0 };
/** What of it the first picture waits for. The fire and the smoke join after it. */
export const isHouse = ({ name }: { name?: string }) => !!name && /^village-(?!smoke)/.test(name);

/** Its place in the line of what the game gets ready (utils/turns.ts). */
export const villageRank = () => (atHome() ? 'picture' : undefined);

const MET = 2;
let told = 0;
/** Each frame that it stands in, before it is drawn. tests/phone/first-visit.mjs reads when it was set out and when it showed. */
export function meetVillage(stands: Object3D) {
  if (firstVillage.stands !== stands) { firstVillage.stands = stands; firstVillage.met = 0; }
  firstVillage.met += 1;
  if (!told) { told = 1; performance.mark('the houses are set out'); }
  if (told === 1 && firstVillage.met > MET && !stillToCome(stands)) { told = 2; performance.mark('the houses are built'); }
}

/** All else being there, milliseconds that it is waited for: on a slow line it comes when it comes. */
const LONGEST_MS = 4000;
let from = 0;
/** Whether the first picture, which has everything else and the player standing in it, still waits for it. */
export function villageToCome(now = performance.now()) {
  if (!atHome()) return false;
  from ||= now;
  return now - from < LONGEST_MS && (!firstVillage.stands || firstVillage.met <= MET || stillToCome(firstVillage.stands));
}

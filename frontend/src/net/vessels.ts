// vessels.ts — what sails, as every friend sees it. One browser moves a ship and tells where she is many times a second;
// the others are handed that, smoothed, each frame (net/vesselSync.ts). Alone, nothing here does anything.
import type { PlayerId } from './messages.ts';

/**
 * A ship's place and motion as plain numbers, the same length and order every time, or null while she is not about.
 *
 * What is measured (a place, a speed, an angle) is drawn between two packets, and runs on a little when one is late. A number
 * that is whole in both is taken for a count or a flag, and steps. Let an angle run on past a full turn where you can; one
 * that wraps is turned the short way.
 */
export type VesselPose = readonly number[] | null;
export interface Vessel {
  /** The leader's: where she is now. */
  read(): VesselPose;
  /** A friend's: where she is now, and how many seconds have passed since that was true. */
  put(pose: VesselPose, age: number): void;
  /** Whose browser moves her now, when it is not always the leader's: that one reads, and everyone else is put. */
  pilot?(): PlayerId;
  /** Once a step of the session, a hidden page's too, where no frame would look after her. */
  tend?(): void;
}

const vessels = new Map<string, Vessel>();
/** Share a ship by name. Answers the way to stop. */
export function shareVessel(name: string, vessel: Vessel): () => void {
  vessels.set(name, vessel);
  return () => { if (vessels.get(name) === vessel) vessels.delete(name); };
}
/** Every ship shared now, by name, for the session. */
export const sharedVessels = (): ReadonlyMap<string, Vessel> => vessels;

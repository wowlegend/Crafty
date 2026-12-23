// vessels.ts — what sails, as every friend sees it. The leader's browser moves a ship and sends where she is many times a
// second; the others are handed that, smoothed, each frame. Alone, nothing here does anything.

/** A ship's place and motion as plain numbers, the same length and order every time, or null while she is not about. */
export type VesselPose = readonly number[] | null;
export interface Vessel {
  /** The leader's: where she is now. */
  read(): VesselPose;
  /** A friend's: where she is now, and how many seconds have passed since that was true. */
  put(pose: VesselPose, age: number): void;
}

const vessels = new Map<string, Vessel>();
/** Share a ship by name. Answers the way to stop. */
export function shareVessel(name: string, vessel: Vessel): () => void {
  vessels.set(name, vessel);
  return () => { if (vessels.get(name) === vessel) vessels.delete(name); };
}

/** What a gain is set to for a volume, 0 to 1. */
export function audioGain(volume: number, muted = false): number {
  if (muted) return 0;
  return Math.max(0, Math.min(1, volume));
}

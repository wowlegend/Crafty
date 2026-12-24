/** How strong the shake and the freezes are: none for whoever wants less motion, else what they chose. */
export function motionIntensity(prefersReduced: boolean, userScale = 1): number {
  if (prefersReduced) return 0;
  return Math.max(0, Math.min(1, userScale));
}

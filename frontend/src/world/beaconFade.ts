// beaconFade — how much of a guiding beam (world/Terrain.jsx FarBeacon) shows at a distance from its target.
//
// The beams lead the player to the nearest dark shrine and to the Blight Heart. Once the player has arrived, the beam
// has done its job and stands next to the camera instead: the Blight Heart's 8 m halo, seen from the dragon arena,
// filled a third of the first real-GPU dragon frames with a flat violet wall (DECISIONS item for this change). So a
// beam is whole beyond BEACON_FULL_M of its target, gone within BEACON_GONE_M, and eases between. The shrine itself,
// and the lair's monolith, are in sight by then (world/LandmarkField.jsx).

export const BEACON_GONE_M = 40;
export const BEACON_FULL_M = 120;

/** PURE. The share of a beam's opacity at `dist` metres (horizontal) from its target: 0 near, 1 far, smooth between. */
export function beaconFade(dist: number) {
  const t = Math.min(1, Math.max(0, (dist - BEACON_GONE_M) / (BEACON_FULL_M - BEACON_GONE_M)));
  return t * t * (3 - 2 * t);
}

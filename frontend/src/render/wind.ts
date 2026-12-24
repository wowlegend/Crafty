// The world's one wind: grass, leaves, petals, ripples, banners and clouds all bend to it, so a gust crosses the land as
// one thing. Atmosphere advances it once a frame; the node materials read it through render/windNode.js.
/** Toward which the wind blows, as a unit (x, z). */
export const WIND_DIR: readonly [x: number, z: number] = [0.8, 0.6];
/** Strength on a fair day and in a full storm (0 still, 1 gale). */
export const WIND_CALM = 0.35;
export const WIND_STORM = 1;

/** Read live by the wind's uniforms. `time` runs faster in a strong wind, so a gust front moves faster too. `blast`: the air a great blow on the
 *  ground drives out: where it struck (x, z), how far its front is out now (m), and how hard it blows there, 0 when none does. */
export const wind = { time: 0, strength: WIND_CALM, blast: [0, 0, 0, 0] as [x: number, z: number, front: number, push: number] };

const BLAST_S = 1.25;
let blastFar = 0, blastAge = BLAST_S;
/** A blow has struck the ground at (x, z), its shock felt for `far` metres: the grass bows away from it as the front goes by, and swings back. */
export function blow(x: number, z: number, far: number) {
  blastFar = far * 1.7; blastAge = 0;
  wind.blast[0] = x; wind.blast[1] = z;
}

/** One frame of wind: `storm` 0 fair to 1 full storm. */
export function advanceWind(delta: number, storm = 0) {
  const target = WIND_CALM + (WIND_STORM - WIND_CALM) * Math.min(1, Math.max(0, storm));
  wind.strength += (target - wind.strength) * Math.min(1, delta * 0.5);
  wind.time += delta * (0.6 + wind.strength);
  blastAge = Math.min(BLAST_S, blastAge + delta);
  wind.blast[2] = blastFar * (1 - Math.exp(-blastAge * 4.2));
  wind.blast[3] = 2.6 * (1 - blastAge / BLAST_S) ** 1.6;
}

// The world's one wind: grass, leaves, petals, ripples, banners and clouds all bend to it, so a gust crosses the land as
// one thing. Atmosphere advances it once a frame; the node materials read it through render/windNode.js.
/** Toward which the wind blows, as a unit (x, z). */
export const WIND_DIR: readonly [x: number, z: number] = [0.8, 0.6];
/** Strength on a fair day and in a full storm (0 still, 1 gale). */
export const WIND_CALM = 0.35;
export const WIND_STORM = 1;

/** Read live by the wind's uniforms. `time` runs faster in a strong wind, so a gust front moves faster too. `blasts`: the air that great blows on
 *  the ground drive out, the last two of them: where each struck (x, z), how far its front is out now (m), and how hard it blows there, 0 when none
 *  does. What grows low bows to them; a tree, a banner and the smoke of a chimney do not. */
export const wind = { time: 0, strength: WIND_CALM, blasts: [[0, 0, 0, 0], [0, 0, 0, 0]] as [x: number, z: number, front: number, push: number][] };
/** The same a frame ago: from the two the picture knows how far a leaf has gone since, and stays sharp while it moves. */
export const windBefore = { time: 0, strength: WIND_CALM, blasts: wind.blasts.map((at) => [...at] as typeof at) };

const BLAST_S = 1.25;
const going = wind.blasts.map((at) => ({ at, far: 0, age: BLAST_S }));
/** A blow has struck the ground at (x, z), its shock felt for `far` metres: the grass bows away from it as the front goes by, and swings back. */
export function blow(x: number, z: number, far: number) {
  const b = going[0].age > going[1].age ? going[0] : going[1];
  b.far = far * 1.7; b.age = 0;
  b.at[0] = x; b.at[1] = z;
}

/** One frame of wind: `storm` 0 fair to 1 full storm. */
export function advanceWind(delta: number, storm = 0) {
  windBefore.time = wind.time; windBefore.strength = wind.strength;
  wind.blasts.forEach((at, i) => at.forEach((v, j) => { windBefore.blasts[i][j] = v; }));
  const target = WIND_CALM + (WIND_STORM - WIND_CALM) * Math.min(1, Math.max(0, storm));
  wind.strength += (target - wind.strength) * Math.min(1, delta * 0.5);
  wind.time += delta * (0.6 + wind.strength);
  for (const b of going) {
    b.age = Math.min(BLAST_S, b.age + delta);
    b.at[2] = b.far * (1 - Math.exp(-b.age * 4.2));
    b.at[3] = 2.6 * (1 - b.age / BLAST_S) ** 1.6;
  }
}

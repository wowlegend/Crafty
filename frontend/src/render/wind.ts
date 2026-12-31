// The world's one wind: grass, leaves, petals, ripples, banners and clouds all bend to it, so a gust crosses the land as
// one thing. Atmosphere advances it once a frame; the node materials read it through render/windNode.ts.
/** Toward which the wind blows, as a unit (x, z). */
export const WIND_DIR: readonly [x: number, z: number] = [0.8, 0.6];
/** Strength on a fair day and in a full storm (0 still, 1 gale). */
export const WIND_CALM = 0.35;
export const WIND_STORM = 1;
/** From what share of a gust on grass shows its pale backs. */
export const GUST_PALE = 0.62;

/** Read live by the wind's uniforms. `time` runs faster in a strong wind, so a gust front moves faster too. `blasts`: the air that great blows on
 *  the ground drive out, the last two of them: where each struck (x, z), how far its front is out now (m), and how hard it blows there, 0 when none
 *  does. What grows low bows to them; a tree, a banner and the smoke of a chimney do not. */
export const wind = { time: 0, strength: WIND_CALM, blasts: [[0, 0, 0, 0], [0, 0, 0, 0]] as [x: number, z: number, front: number, push: number][] };
/** The same a frame ago: from the two the picture knows how far a leaf has gone since, and stays sharp while it moves. */
export const windBefore = { time: 0, strength: WIND_CALM, blasts: wind.blasts.map((at) => [...at] as typeof at) };

const BLAST_S = 1.25;
const going = wind.blasts.map((at) => ({ at, far: 0, age: BLAST_S, held: 0 }));
/** A blow has struck the ground at (x, z), its shock felt for `far` metres: the grass bows away from it as the front goes by, and swings back. */
export function blow(x: number, z: number, far: number) {
  const b = going[0].age > going[1].age ? going[0] : going[1];
  b.far = far * 1.7; b.age = 0; b.held = 0;
  b.at[0] = x; b.at[1] = z;
}
/** The air is pressed away from (x, z), and stays so for as long as this is said each frame: `how` hard, 0 to 1, and how much it flutters meanwhile. */
export function press(x: number, z: number, how: number, flutters = 1) {
  const b = going.find((g) => g.held && Math.hypot(g.at[0] - x, g.at[1] - z) < 1) ?? (going[1].held || !going[0].held && going[0].age > going[1].age ? going[0] : going[1]);
  b.held = 2; b.age = BLAST_S * 0.45; b.far = 1;
  b.at[0] = x; b.at[1] = z;
  b.at[2] = 0.5 + 0.8 * how + 0.09 * flutters * Math.sin(wind.time * 23);
  b.at[3] = (0.5 + 1.5 * how) * (1 + 0.22 * flutters * Math.sin(wind.time * 31 + 1));
}

/** A front that somebody else drives (render/goldWave.ts) goes by, `front` metres out from (x, z) now, `push` hard. */
export function sweep(x: number, z: number, front: number, push: number) {
  const b = going.find((g) => g.held && g.at[0] === x && g.at[1] === z) ?? (going[0].age > going[1].age ? going[0] : going[1]);
  b.held = 2; b.age = BLAST_S;
  b.at[0] = x; b.at[1] = z; b.at[2] = front; b.at[3] = push;
}

/** One frame of wind: `storm` 0 fair to 1 full storm; `least`, what it never falls under (a land under the great wind, world/law.ts). */
export function advanceWind(delta: number, storm = 0, least = 0) {
  windBefore.time = wind.time; windBefore.strength = wind.strength;
  wind.blasts.forEach((at, i) => at.forEach((v, j) => { windBefore.blasts[i][j] = v; }));
  const target = Math.max(least, WIND_CALM + (WIND_STORM - WIND_CALM) * Math.min(1, Math.max(0, storm)));
  wind.strength += (target - wind.strength) * Math.min(1, delta * 0.5);
  wind.time += delta * (0.6 + wind.strength);
  for (const b of going) {
    if (b.held) { b.held--; continue; }
    b.age = Math.min(BLAST_S, b.age + delta);
    b.at[2] = b.far * (1 - Math.exp(-b.age * 4.2));
    b.at[3] = 2.6 * (1 - b.age / BLAST_S) ** 1.6;
  }
}

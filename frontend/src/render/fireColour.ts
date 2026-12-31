// fireColour.ts: a fire that burns in the colour its keeper chose (game/looks.ts 'fire'). A flame is a ramp from ember to white, so a colour here is a
// turn of the whole ramp: what was red in it becomes blue, say, and its heart stays the brightest thing there is.
import * as THREE from 'three';

/** Each as the rows of a matrix over a warm fire's red, green and blue, in the order of SWATCHES.fire; the first is the fire as it always was. */
const TURNS: readonly (readonly number[])[] = [
  [1, 0, 0, 0, 1, 0, 0, 0, 1],
  [0, 0.12, 1, 0.06, 1, 0, 1.15, 0, 0], // blue
  [0.03, 0.42, 0.5, 0.92, 0.1, 0, 0.1, 0.5, 0.3], // green
  [0.36, 0.2, 0.3, 0, 0.5, 0.7, 1.2, 0, 0], // violet
  [1, 0, 0.1, 0, 0.55, 0.6, 0.42, 0.3, 0.4], // rose
  [0.55, 0.42, 0, 0.6, 0.42, 0, 0.74, 0.4, 0], // moonlight
];
const at = (n: number) => TURNS[n] ?? TURNS[0]!;

/** `to` from a warm fire's own `of`, as the `n`th fire burns. */
export function inFire(n: number, of: THREE.ColorRepresentation, to: THREE.Color): THREE.Color {
  const m = at(n), { r, g, b } = to.set(of);
  return to.setRGB(m[0]! * r + m[1]! * g + m[2]! * b, m[3]! * r + m[4]! * g + m[5]! * b, m[6]! * r + m[7]! * g + m[8]! * b);
}

/** The Hearth's fire now: whose colours it burns in (night/fireViews.tsx says), and its ramp's turn on the way there. */
export const hearthFire = { n: 0, turn: new THREE.Matrix3() };
/** One frame of it, `dt` seconds: a new colour climbs through the flame, and does not jump. */
export function stepHearthFire(dt: number) {
  const m = at(hearthFire.n), e = hearthFire.turn.elements, k = 1 - Math.exp(-dt * 3.5);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) { const i = col * 3 + row; e[i] = e[i]! + (m[row * 3 + col]! - e[i]!) * k; }
}

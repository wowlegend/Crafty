// What the meadow's two pictures were taken with, for living.ts to move them by: the lens, where the eye stood and looked, and
// where the giant and the wolf are. `fit` is where firelight.css holds each on a screen of another shape.
import type { Shot } from './living.ts';
import wide from './meadow-wide.avif';
import wideMap from './meadow-wide-map.webp';
import wideSky from './meadow-wide-sky.webp';
import tall from './meadow-tall.avif';
import tallMap from './meadow-tall-map.webp';
import tallSky from './meadow-tall-sky.webp';

export const WIDE: Shot = { picture: wide, map: wideMap, sky: wideSky, lens: 0.63889, shift: [-0.165, 0.03], eye: [0.1, -6.6, 1.4147], right: [1.0, -0.00208, 0.0], up: [-0.00011, -0.05512, 0.99848], on: [0.00208, 0.99848, 0.05512], near: 3.2739, giant: [1.8, 2.1, -0.008], wolf: [-1.3, -1.35, -0.021], fit: [0.78, 0.6] };
export const TALL: Shot = { picture: tall, map: tallMap, sky: tallSky, lens: 1.0, shift: [0.0, -0.22], eye: [0.1, -6.6, 1.4147], right: [1.0, -0.00208, 0.0], up: [-0.00011, -0.05512, 0.99848], on: [0.00208, 0.99848, 0.05512], near: 1.202, giant: [1.8, 2.1, -0.008], wolf: [-1.3, -1.35, -0.021], fit: [0.5, 0.34] };

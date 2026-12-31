// What the meadow's two pictures were taken with (scripts/art/title/title.py writes this file), for living.ts to move them by: the lens, the
// way the eye looked, and the chests of the three heroes and the pup, each with how small it is. `fit` is where firelight.css holds each on a screen of another shape.
import type { Shot } from './living.ts';
import wide from './meadow-wide.avif';
import wideMap from './meadow-wide-map.webp';
import wideSky from './meadow-wide-sky.avif';
import tall from './meadow-tall.avif';
import tallMap from './meadow-tall-map.webp';
import tallSky from './meadow-tall-sky.avif';

export const WIDE: Shot = { picture: wide, map: wideMap, sky: wideSky, shift: [0, 0], eye: [0, 0, 0], near: 5.0818, fit: [0.78, 0.7], lens: 0.69612, right: [0.96126, 0.27564, 0], up: [0.0355, -0.12381, 0.99167], on: [-0.27334, 0.95326, 0.1288], folk: [-0.59007, 6.59275, -0.52083, 9, 0.32244, 7.58261, -0.4746, 9, 1.27096, 6.8143, -0.52768, 9, -1.1674, 5.59496, -1.40634, 16] };
export const TALL: Shot = { picture: tall, map: tallMap, sky: tallSky, shift: [0, 0], eye: [0, 0, 0], near: 1.8088, fit: [0.5, 0.34], lens: 1.55669, right: [0.96815, 0.25038, 0], up: [0.01092, -0.04223, 0.99905], on: [-0.25014, 0.96723, 0.04362], folk: [-2.28514, 6.63932, -0.5655, 9, -1.46722, 7.47059, -0.46258, 9, -0.54081, 6.88386, -0.50622, 9, -2.56391, 5.12117, -1.58074, 16] };

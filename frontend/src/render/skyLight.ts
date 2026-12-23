// The sky as light on the realistic materials (render/MobRealMaterial.jsx): without it metal has nothing to reflect and is
// black, and a shaded side is flat. One small painted sky, a gradient from zenith to horizon to the ground's bounce, shared
// by every body; three filters it by roughness itself, on either renderer. The clock dims it (render/Atmosphere.jsx).
import * as THREE from 'three';
import { mirrorAgain } from './graphicsBack.ts';

const W = 64, H = 32;
type Rgb = [r: number, g: number, b: number];
const ZENITH: Readonly<Rgb> = [0.20, 0.42, 0.95], HORIZON: Readonly<Rgb> = [0.98, 1.10, 1.22], GROUND: Readonly<Rgb> = [0.17, 0.20, 0.10];

/** The painted sky's light from `up` (-1 straight down to 1 straight up), linear RGB into `out`. */
export function skyAt(up: number, out: Rgb = [0, 0, 0]): Rgb {
  const low = up < 0;
  const t = low ? Math.min(1, -up / 0.25) : up ** 0.55;
  const from = HORIZON, to = low ? GROUND : ZENITH;
  for (let i = 0; i < 3; i++) out[i] = from[i] + (to[i] - from[i]) * t;
  return out;
}

let sky: THREE.DataTexture | null = null;
/** The sky's texture, made once for the session and never disposed. */
export function skyLight() {
  if (sky) return sky;
  const data = new Uint16Array(W * H * 4);
  const c: Rgb = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    skyAt(Math.sin(((y + 0.5) / H - 0.5) * Math.PI), c);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = THREE.DataUtils.toHalfFloat(c[k]);
      data[i + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  }
  sky = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
  sky.magFilter = sky.minFilter = THREE.LinearFilter;
  sky.colorSpace = THREE.LinearSRGBColorSpace;
  sky.needsUpdate = true;
  return mirrorAgain(sky);
}

const NOON = 0.55; // render/mood.js: the hemisphere light by day
/** How bright the sky is now, 1 at noon; every realistic material reads it each frame. */
export const skyLevel = { value: 1 };
export function setSkyLevel(color: THREE.Color, intensity: number) {
  const luma = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  skyLevel.value = Math.min(1.2, (intensity / NOON) * Math.min(1, luma * 1.6));
}

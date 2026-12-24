// hdrGain.ts: lifts a colour past the bloom's threshold. The scene is drawn into the chain's half-float buffer and tone-mapped once,
// so a material's toneMapped flag does nothing and what makes a colour bloom is its luminance there, by three's own weights.
import * as THREE from 'three';

/** The luminance above which a colour blooms (render/nodePostFx.tsx). */
export const BLOOM_THRESHOLD = 1.1;

const W = THREE.ColorManagement.getLuminanceCoefficients(new THREE.Vector3());

/** A linear colour's luminance, by the bloom pass's own weights. */
export const linearLuminance = (c: THREE.Color) => W.x * c.r + W.y * c.g + W.z * c.b;

/** The gain that lifts `hex` to `threshold * margin` luminance. */
export const hdrGain = (hex: string, threshold: number, margin: number) => (threshold * margin) / linearLuminance(new THREE.Color(hex));

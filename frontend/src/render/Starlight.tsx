// Starlight.tsx: the small stars that wink about a starlit creature (game/starlit.ts), which is how it is seen from across a meadow. Each lives a second or two
// at one place about the body and comes again at another. One draw a creature, and there are seldom two.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, float, floor, fract, length, max, mix, modelWorldMatrix, positionGeometry, positionLocal, sin, time, uv, varying, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';

const STARS = 9, FEWER = 5; // on the lowest tier: each is laid over what is behind it

class Standing extends MeshBasicNodeMaterial { override setupPosition() { return positionLocal; } }

let shared: Standing | null = null;
/** `aStar`: which of them it is. The mesh's scale is the body's half size. */
function material() {
  if (shared) return shared;
  const n = attribute('aStar', 'float') as unknown as Float, life = time.mul(n.mul(0.043).add(0.42)).add(n.mul(0.377)), k = fract(life), turn = floor(life).add(n.mul(13.7));
  const die = (of: number) => fract(sin(turn.mul(of)).mul(43758.5453)), round = die(12.99).mul(Math.PI * 2);
  const at = modelWorldMatrix.mul(vec4(cos(round), die(78.23).mul(2).sub(0.7), sin(round), 1)).xyz as unknown as Vec3;
  // Grown with the distance, so that it still winks where the body is a few pixels.
  const size = sin(k.mul(Math.PI)).pow(2).mul(die(39.35).mul(0.5).add(0.75)).mul(0.24).mul(clamp(length(cameraPosition.sub(at)).div(11), 1, 5));
  const eye = cameraViewMatrix.mul(vec4(at, 1)), m = new Standing({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
  m.vertexNode = cameraProjectionMatrix.mul(vec4(eye.xy.add(positionGeometry.xy.mul(size)), eye.zw));
  const p = abs(uv().sub(0.5).mul(2)), rays = float(0.012).div(p.x.mul(p.y).add(0.012)), soft = max(float(1).sub(length(p)), 0);
  m.colorNode = vec4(mix(vec3(1.0, 0.82, 0.45), vec3(0.75, 0.9, 1.0), varying(die(5.13), 'vStarTone')).mul(rays.mul(soft.mul(soft)).add(soft.pow(6).mul(2))).mul(3.2), 1);
  m.name = 'starlight';
  return (shared = m);
}

/** `size`: the body's width, height and length, metres. */
export function Starlight({ size: [w, h, l] }: { size: Triple }) {
  const n = useGameStore((s) => s.qualityTier === 'low') ? FEWER : STARS;
  const geometry = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    for (const k of ['position', 'uv', 'normal']) g.setAttribute(k, quad.getAttribute(k));
    g.setAttribute('aStar', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i + 1), 1));
    g.instanceCount = n;
    return g;
  }, [n]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="starlight" geometry={geometry} material={material()} scale={[Math.max(w, l) * 0.42 + 0.12, h * 0.5 + 0.2, Math.max(w, l) * 0.42 + 0.12]} frustumCulled={false} renderOrder={3} />;
}

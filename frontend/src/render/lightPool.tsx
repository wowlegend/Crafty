// lightPool.tsx: point lights that come and go with play (a cast, a spell's impact, a chest, a lantern, the boss) are lent from a
// fixed pool. three bakes the number of point lights into every lit shader, so a light that mounts or unmounts builds them all again.
// A <PooledLight> is an anchor in the scene and a request (colour, intensity, reach, decay); each frame <PointLightPool> gives its
// lights to the requests whose light reaches nearest the camera, and the rest go dark. The number changes only with the tier.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.jsx';
import { registerTestHook } from '../devtest/testBridge.ts';
import type { Tier } from './tierGovernor.ts';

/** Pool lights per quality tier. */
export const POOL_SIZE: Readonly<Record<Tier, number>> = { low: 2, med: 4, high: 6 };

const requests = new Set<LightRequest>();

// Every point light the world draws with: the pool's and the always-mounted ones (WorldPointLight). The first-person
// hands take the strongest of them at the eye (render/viewmodel.ts mirrorPointLights). An array, so a frame's walk
// over it allocates no iterator.
const worldLights: THREE.PointLight[] = [];

/** Register a world point light for the hands to take; returns the unregister. */
function registerWorldLight(light: THREE.PointLight) {
  worldLights.push(light);
  return () => {
    const i = worldLights.indexOf(light);
    if (i >= 0) worldLights.splice(i, 1);
  };
}

/** The world's point lights, live. Read-only. */
export function worldPointLights() {
  return worldLights;
}

/** A <pointLight> that is always mounted (the Hearth's brazier), registered so the
 *  hands take it. Its props are named, not spread, so no caller can switch on a point light's six-pass shadow;
 *  `ref` is the light. */
export const WorldPointLight = forwardRef<THREE.PointLight, LightProps>(function WorldPointLight({ position, color = '#ffffff', intensity = 1, distance = 0, decay = 2 }, ref) {
  const light = useRef<THREE.PointLight>(null);
  useImperativeHandle(ref, () => light.current as THREE.PointLight, []);
  useLayoutEffect(() => (light.current ? registerWorldLight(light.current) : undefined), []);
  return <pointLight ref={light} position={position} color={color} intensity={intensity} distance={distance} decay={decay} />;
});

/** What a light is asked to be: a light's own props, by name, so none can switch on a point light's six-pass shadow. */
interface LightProps {
  position?: ThreeElements['group']['position'];
  color?: THREE.ColorRepresentation;
  intensity?: number;
  /** 0 reaches for ever. */
  distance?: number;
  decay?: number;
}
interface LightRequest {
  anchor: THREE.Object3D | null;
  world: THREE.Vector3;
  color: THREE.Color;
  intensity: number; distance: number; decay: number;
  score: number;
  lightsHands: boolean;
}

/** A request: where (anchor), what colour, how bright, how far it reaches (0 = unbounded), its decay. */
export function makeLightRequest(): LightRequest {
  return { anchor: null, world: new THREE.Vector3(), color: new THREE.Color(), intensity: 0, distance: 0, decay: 2, score: 0, lightsHands: true };
}

/** Returns the unregister. */
export function registerPooledLight(req: LightRequest) {
  requests.add(req);
  return () => requests.delete(req);
}

/** @internal The light pool readout its gate reads. */
export function pooledLightCount() {
  return requests.size;
}

const byScore = (a: LightRequest, b: LightRequest) => a.score - b.score;
const candidates: LightRequest[] = [];
const camPos = new THREE.Vector3();

/**
 * The per-frame job. Finds every lit, anchored request's WORLD position, ranks by (distance to the camera - reach), gives
 * the first `lights.length` to the pool and darkens the rest of the pool. Returns the requests that got a light, in pool
 * order.
 */
export function poolFrame(reqs: Iterable<LightRequest>, camera: THREE.Camera, lights: readonly (THREE.PointLight | null | undefined)[]) {
  camera.getWorldPosition(camPos);
  candidates.length = 0;
  for (const r of reqs) {
    if (!(r.intensity > 0) || !r.anchor) continue;
    r.anchor.getWorldPosition(r.world);
    r.score = r.world.distanceTo(camPos) - (r.distance || 0);
    candidates.push(r);
  }
  candidates.sort(byScore);
  const n = Math.min(lights.length, candidates.length);
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i];
    if (!L) continue;
    if (i < n) {
      const r = candidates[i];
      L.position.copy(r.world);
      L.color.copy(r.color);
      L.intensity = r.intensity;
      L.distance = r.distance;
      L.decay = r.decay;
      L.userData.lightsHands = r.lightsHands;
    } else if (L.intensity !== 0) {
      L.intensity = 0;
    }
  }
  return candidates.slice(0, n);
}

/** Every place where something is lit, the nearest first, as of the last frame. */
export const litPlaces = (): readonly LightRequest[] => candidates;

/** Mount once, at the scene root (world space): the tier's fixed set of point lights, assigned every frame. */
export function PointLightPool() {
  const tier = useGameStore((s) => s.litAs ?? s.qualityTier);
  const n = POOL_SIZE[tier] ?? POOL_SIZE.low;
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  useFrame(({ camera }) => {
    lights.current.length = n;
    poolFrame(requests, camera, lights.current);
  });
  useLayoutEffect(() => {
    const offs = lights.current.slice(0, n).filter((l) => !!l).map(registerWorldLight);
    return () => { for (const off of offs) off(); };
  }, [n]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // DEV-only: the light-pool e2e reads the registry and the pool.
    registerTestHook('readLightPool', () => ({ requests: requests.size, pool: n }));
  }, [n]);
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <pointLight key={i} ref={(el) => { lights.current[i] = el; }} intensity={0} />
      ))}
    </>
  );
}

/**
 * Stands in for a <pointLight> that mounts and unmounts with play, with its props. `ref` is the request, so a loop may drive
 * `ref.current.intensity`: props are applied on change only and do not overwrite it. `lightsHands={false}` keeps the light off the
 * first-person hands: one inside the player's own body, which would stand between it and them.
 */
export const PooledLight = forwardRef<Pick<LightRequest, 'intensity'>, LightProps & { lightsHands?: boolean }>(function PooledLight({ position, color = '#ffffff', intensity = 1, distance = 0, decay = 2, lightsHands = true }, ref) {
  const anchor = useRef<THREE.Group>(null);
  const req = useMemo(makeLightRequest, []);
  useLayoutEffect(() => { req.color.set(color); }, [req, color]);
  useLayoutEffect(() => { req.intensity = intensity; }, [req, intensity]);
  useLayoutEffect(() => { req.distance = distance; }, [req, distance]);
  useLayoutEffect(() => { req.decay = decay; }, [req, decay]);
  useLayoutEffect(() => { req.lightsHands = lightsHands; }, [req, lightsHands]);
  useLayoutEffect(() => {
    req.anchor = anchor.current;
    const off = registerPooledLight(req);
    return () => {
      off();
      req.anchor = null;
    };
  }, [req]);
  useImperativeHandle(ref, () => req, [req]);
  return <group ref={anchor} position={position} />;
});

import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { crowns } from './crowns.ts';
import { SWARD_TIERS, Sward } from './sward.ts';
import { useGameStore } from '../../store/useGameStore';
import { SwardMaterial } from './swardMaterial.ts';

/** scripts/perf/play-perf.mjs turns it off for a moment, to price it. */
export const swardShows = () => !(globalThis as { __craftyPasses?: Set<string> }).__craftyPasses?.has('sward');

/** The grass near the eye (sward.ts), once its tufts are here. `bodies` press it; `onReady` hears where the plainer grass is to begin: nowhere, while this one is here. */
export function SwardView({ bodies, onReady }: { bodies: THREE.Vector4[]; onReady: (reach: number) => void }) {
  const [here, setHere] = useState(false);
  const sward = useMemo(() => new Sward(), []);
  const tier = useGameStore((s) => s.qualityTier);
  useEffect(() => { Object.assign(sward.set, SWARD_TIERS[tier] ?? SWARD_TIERS.low); }, [sward, tier]);
  useEffect(() => {
    let gone = false;
    sward.bodies = bodies;
    sward.load().then(() => { if (!gone) { setHere(true); onReady(1e4); } }, (e) => console.warn('The thick grass did not load; the plain grass stays.', e));
    return () => { gone = true; onReady(0); crowns.on = false; sward.dispose(); };
  }, [sward, bodies, onReady]);
  const mesh = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(g, new SwardMaterial(sward));
    m.name = 'sward'; m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false;
    m.userData.sward = sward;
    m.renderOrder = -0.5; // after the sky, before the land it hides
    m.onBeforeRender = (renderer, _scene, camera) => { const r = renderer as unknown as WebGPURenderer; sward.update(r, camera as THREE.PerspectiveCamera, r.getRenderTarget() as THREE.RenderTarget | null); };
    return m;
  }, [sward]);
  useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); }, [mesh]);
  useFrame(() => { mesh.visible = crowns.on = swardShows(); });
  return here && <primitive object={mesh} />;
}

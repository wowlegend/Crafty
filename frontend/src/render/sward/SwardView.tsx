import { useEffect, useMemo, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { crowns } from './crowns.ts';
import { PROVED_MS, firstTime } from './firstTime.ts';
import { FIRST, SWARD_TIERS, Sward } from './sward.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { afterTheBars, curtainUp, shown as pictured, turn } from '../../utils/turns.ts';
import { SwardMaterial } from './swardMaterial.ts';
import { onGraphicsBack } from '../graphicsBack.ts';

/** scripts/perf/play-perf.mjs turns it off for a moment, to price it. */
export const swardShows = () => !(globalThis as { __craftyPasses?: Set<string> }).__craftyPasses?.has('sward');

/** The meadow's grass (sward.ts). `bodies` press it. `onStands` hears when it is first seen and when it goes: until then the plain grass and the leaves on cards stay. */
export function SwardView({ bodies, shown, onStands }: { bodies: THREE.Vector4[]; shown: () => boolean; onStands: (stands: boolean) => void }) {
  const [here, setHere] = useState(false), [card, setCard] = useState(0), [refused, setRefused] = useState(false);
  useEffect(() => onGraphicsBack(() => setCard((n) => n + 1)), []); // what it draws with went with the old one
  const sward = useMemo(() => new Sward(), []), gl = useThree((s) => s.gl) as unknown as WebGPURenderer;
  const tier = useGameStore((s) => s.qualityTier);
  useEffect(() => { Object.assign(sward.set, SWARD_TIERS[tier] ?? SWARD_TIERS.low); }, [sward, tier]);
  const mesh = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const m = new THREE.Mesh(g, new SwardMaterial(sward));
    m.name = 'sward'; m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false;
    m.userData.sward = sward;
    m.renderOrder = -0.5; // after the sky, before the land it hides
    return m;
  }, [sward]);
  useEffect(() => {
    if (refused) return undefined; // the clean-up below has given back all that was made for it
    let gone = false, drawn = 0, proved: ReturnType<typeof setTimeout> | undefined;
    const calls = () => gl.info.render.drawCalls;
    sward.bodies = bodies;
    mesh.userData.stands = false;
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      drawn = calls();
      const { worldDrawn, atTitle } = useGameStore.getState();
      if (!worldDrawn || atTitle) return;
      if (!sward.ready) firstTime.begins();
      sward.update(gl, camera as THREE.PerspectiveCamera, gl.getRenderTarget() as THREE.RenderTarget | null);
    };
    // Its own light is held back until its shader is built (stagedDraws.ts), and three says nothing of that.
    mesh.onAfterRender = () => { if (!mesh.userData.stands && calls() > drawn && sward.clean === FIRST) { mesh.userData.stands = true; onStands(true); proved = setTimeout(() => firstTime.proved(), PROVED_MS); } };
    sward.broke = () => { firstTime.lost(); if (gone) return; mesh.userData.stands = false; onStands(false); setHere(false); setRefused(true); };
    pictured().then(curtainUp).then(afterTheBars).then(() => turn()).then(async () => {
      if (gone) return;
      crowns.due = true;
      await sward.load((gl.backend as unknown as { device: GPUDevice }).device);
      if (!gone) setHere(true);
    }).catch((e) => { if (!gone) firstTime.over(); console.warn('The thick grass did not load; the plain grass stays.', e); });
    return () => { gone = true; clearTimeout(proved); firstTime.over(); setHere(false); onStands(false); crowns.on = mesh.userData.stands = false; sward.dispose(); };
  }, [sward, bodies, onStands, gl, mesh, card, refused]);
  useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); }, [mesh]);
  useFrame(() => { mesh.visible = swardShows() && shown(); crowns.on = mesh.visible && mesh.userData.stands; });
  return here && <primitive object={mesh} />;
}

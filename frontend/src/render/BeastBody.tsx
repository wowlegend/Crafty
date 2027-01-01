// BeastBody.tsx: one of the four beasts (render/beastForms.ts), drawn at its feet facing +Z. `read` says each frame what its
// player is doing; `seen` whether the camera about to draw it may, so a player never looks out from inside their own beast.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Motion } from '../motion/pack.ts';
import { BeastMotion } from './beastMotion.ts';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BEASTS, beastPose, faceWay, makeBeastPose, type BeastDeed, type Element } from './beastForms.ts';
import { makeLayers, stepLayers } from './clipLayers.ts';
import { characterModel, loadCharacterModel } from './characterModels.js';
import { drawAs } from './characterInstance.js';
import { wearLight } from './feedbackGrammar.ts';
import { wantPictures } from './nearPictures.ts';
import { makeSprings, stepSprings } from './springBones.js';
import { BodyGlowMaterial, MobRealMaterial } from './MobRealMaterial.jsx';
import { worldDelta, worldNow } from '../game/worldClock.js';

// Over the bloom's threshold; the sky's share of its light; and enough light of its own, in its own colours, for the night.
const GLOW = 1.25, LIT_BY_ITSELF = 0.10;
const RATES = { fade: 6, take: 22, give: 9 };
const DETAIL_M = 20;
const _at = new THREE.Vector3();
const _c = new THREE.Color();

type Rimmed = THREE.MeshStandardMaterial & { userData: { rim: { uFlash: { value: number } } } };
export interface BeastRead {
  /** The deed this frame, and the share of the ground speed to the look's left. */
  deed: BeastDeed; side: number;
  /** How white a blow has it, 0 to 1. */
  flash: number;
  /** How much of it is light, as it comes out of its player, 0 to 1, and in what colour. */
  light?: number; colour?: string;
}

interface Model { gltf: GLTF; motion?: Motion | null }
/** The model of `el`, with its recorded moves where it has them, or null while it loads. */
function useBeast(el: Element): Model | null {
  const { url } = BEASTS[el];
  const [got, setGot] = useState<{ url: string; model: Model } | null>(() => { const model = characterModel(url) as Model | null; return model && { url, model }; });
  useEffect(() => {
    let on = true;
    loadCharacterModel(url).then((model: Model | null) => { if (on && model) setGot({ url, model }); });
    return () => { on = false; };
  }, [url]);
  return got?.url === url ? got.model : null;
}

export function BeastBody({ element, read, seen, own = false, legend = null }: {
  element: Element; read: () => BeastRead | null; seen?: (camera: THREE.Camera) => boolean;
  /** The player's own: the lens is behind it. A friend's opens before that lens as any body does. */
  own?: boolean;
  /** A bound legendary's own light, which its element's beast burns with. */
  legend?: string | null;
}) {
  const model = useBeast(element);
  return model && <Body key={element} gltf={model.gltf} motion={model.motion ?? null} element={element} read={read} seen={seen} own={own} legend={legend} />;
}

function Body({ gltf, motion, element, read, seen, own, legend }: { gltf: GLTF; motion: Motion | null; element: Element; read: () => BeastRead | null; seen?: (camera: THREE.Camera) => boolean; own: boolean; legend: string | null }) {
  const Glow = own ? 'meshBasicMaterial' : BodyGlowMaterial;
  const root = useRef<THREE.Group>(null), turn = useRef<THREE.Group>(null), glow = useRef<THREE.MeshBasicMaterial>(null), body = useRef<THREE.SkinnedMesh>(null);
  const it = useMemo(() => {
    const { loops, held } = BEASTS[element];
    const layers = motion ? makeLayers(gltf, [], []) : makeLayers(gltf, loops, held); // one that moves by recordings brings no clips
    const meshes = layers.meshes.map(({ mesh, part }) => {
      mesh.removeFromParent();
      const like = mesh.material.clone();
      like.emissiveMap = like.map;
      return { mesh, part, like };
    });
    const springs = makeSprings(layers.root, gltf.scene.userData.springs);
    return { layers, moves: motion && new BeastMotion(layers.root, motion, element), meshes, springs, loose: springs.map((s) => ({ bone: s.bone, q: s.bone.quaternion.clone() })), pose: makeBeastPose(), lit: false, far: false, yaw: 0, lift: 0, pitch: 0, bank: 0, began: false };
  }, [gltf, motion, element]);

  useEffect(() => () => { for (const { mesh } of it.meshes) mesh.skeleton.dispose(); }, [it]); // the card holds its bones as a picture

  useFrame(({ camera }, delta) => {
    const g = turn.current, now = read();
    if (!g || !now) return;
    wantPictures(gltf);
    const first = !it.began, dt = first ? 0 : worldDelta(delta); // the world's own time stands still for a blow
    it.began = true;
    const wnow = worldNow();
    const pose = beastPose(element, now.deed, performance.now(), wnow, it.pose);
    const ease = first ? 1 : 1 - Math.exp(-8 * dt);
    const was = it.yaw;
    it.yaw = faceWay(it.yaw, now.deed, now.side, pose.held !== null && pose.held !== 'roar' && pose.held !== 'hit', dt);
    it.lift += (pose.lift - it.lift) * ease;
    it.pitch += (pose.pitch - it.pitch) * ease;
    const lean = dt > 0 ? THREE.MathUtils.clamp(((was - it.yaw) / dt) * 0.12, -0.35, 0.35) : 0;
    it.bank += (lean - it.bank) * ease;
    g.position.y = it.lift;
    g.rotation.set(it.pitch, it.yaw, it.bank, 'YXZ');
    for (const s of it.loose) s.bone.quaternion.copy(s.q);
    if (it.moves) it.moves.step(now.deed, pose, dt, performance.now(), wnow); else stepLayers(it.layers, dt, pose, RATES, first);
    g.getWorldPosition(_at);
    const off = _at.distanceTo(camera.position);
    it.far = off > DETAIL_M;
    if (!it.far && it.springs.length) { it.layers.root.updateWorldMatrix(true, false); stepSprings(it.springs, dt); }
    if (body.current) {
      const m = body.current.material as Rimmed;
      m.userData.rim.uFlash.value = now.flash;
      const light = now.light ?? 0;
      if (light > 0 || it.lit) { it.lit = light > 0; wearLight(m, now.colour ?? '#ffffff', light); }
    }
    if (glow.current) {
      const flicker = 1 + 0.08 * Math.sin(wnow * 0.006) + 0.05 * Math.sin(wnow * 0.017 + 1);
      glow.current.color.setScalar(GLOW * flicker);
      if (legend) glow.current.color.lerp(_c.set(legend).multiplyScalar(GLOW * 1.3 * flicker), 0.7);
    }
  });

  return (
    <group ref={root} name="beast-body">
      <group ref={turn}>
        <primitive object={it.layers.root} />
        {it.meshes.map(({ mesh, part, like }) => {
          const { geometry } = mesh;
          return (
            <skinnedMesh key={mesh.name} name={mesh.name} ref={part === 'body' ? body : undefined} geometry={geometry} skeleton={mesh.skeleton}
              castShadow={part === 'body'} receiveShadow={part === 'body'} frustumCulled={false}
              onBeforeRender={(_r, _s, camera, _g, material) => {
                const on = seen ? seen(camera) : true;
                (material as THREE.Material).colorWrite = on;
                (material as THREE.Material).depthWrite = on;
                drawAs(geometry, it.far ? 'far' : 'near');
              }}
              onBeforeShadow={() => drawAs(geometry, 'far')}
              onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}>
              {part === 'glow' ? <Glow ref={glow} vertexColors toneMapped={false} /> : <MobRealMaterial own={own} like={like} vertexColors={!!geometry.getAttribute('color')} emissiveIntensity={LIT_BY_ITSELF} />}
            </skinnedMesh>
          );
        })}
      </group>
    </group>
  );
}

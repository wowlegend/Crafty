// Vision.tsx: whoever comes tonight, in the Hearth's fire: the body's own model, alive and slowly turning, made of nothing but light and embers (looks.ts),
// with the signs of what it is going round it. By day only, and only near enough to be seen. On a world's first day it is a tatter nobody could name.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore.jsx';
import { characterModel, characterModelUrl, loadCharacterModel, type CharacterModel } from '../../render/characterModels.ts';
import { makeCharacterInstance, stepCharacter, stepCrawlingCharacter, stepRecordedCharacter, type CharacterInstance } from '../../render/characterInstance.ts';
import { FlatBones } from '../../render/flatBones.ts';
import { hearthGlowRef } from '../../render/hearthGlow.ts';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.ts';
import { HUB_FIRE } from '../../world/hubLayout.ts';
import { HEARTH_Y } from '../../world/homeAnchor.ts';
import type { Mob } from '../../ecs/entity.ts';
import { emberBody, glowOf, haloPicture, signPicture } from './looks.ts';
import { SIGNS } from './signs.ts';
import { book, comingIn } from './run.ts';
import type { Lord, Nature } from './rules.ts';

/** Its feet over the pad, how tall it stands and how long it may be, and from how far off it shows, metres. */
const FEET_M = 1.8, HIGH_M = 2.7, LONG_M = 3.5, SEEN_M = 34, WHOLE_M = 20;
const MOTES = 70;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** The model of a kind of body, once it is here. */
export function useBody(type: string | null): CharacterModel | null {
  const url = type ? characterModelUrl({ type } as Mob) : null;
  const [model, setModel] = useState<CharacterModel | null>(() => (url ? characterModel(url) : null));
  useEffect(() => {
    let live = true;
    setModel(url ? characterModel(url) : null);
    if (url) loadCharacterModel(url).then((m) => { if (live) setModel(m); });
    return () => { live = false; };
  }, [url]);
  return model;
}

/** One step of a body that stands by itself, with nobody behind it. */
export function stepAlone(inst: CharacterInstance, dt: number, now: number) {
  const wall = performance.now();
  if (inst.crawling) stepCrawlingCharacter(inst, inst.crawling, null, dt, wall, now, null);
  else if (inst.recorded) stepRecordedCharacter(inst, inst.recorded, null, dt, 0, wall, now);
  else stepCharacter(inst, dt, 0);
  inst.flat.place(null, dt);
}

function Figure({ model, first }: { model: CharacterModel; first: boolean }) {
  const root = useRef<THREE.Group>(null), shown = useRef(0), smoke = useRef<THREE.Mesh>(null);
  // By day the light of it would be lost against the sky, so it stands in its own smoke.
  const dark = useMemo(() => new THREE.MeshBasicMaterial({ map: haloPicture(), color: '#150b12', transparent: true, opacity: 0, depthWrite: false, fog: false }), []);
  useEffect(() => () => dark.dispose(), [dark]);
  const [inst, look, scale, middle] = useMemo(() => {
    const i = makeCharacterInstance(model.gltf, model.motion ?? null), l = emberBody();
    i.root.visible = false;
    const box = new THREE.Box3();
    for (const { mesh } of i.meshes) { mesh.removeFromParent(); mesh.geometry.computeBoundingBox(); box.union(mesh.geometry.boundingBox!); }
    const size = box.getSize(new THREE.Vector3());
    return [i, l, Math.min(HIGH_M / Math.max(0.3, box.max.y), LONG_M / Math.max(0.3, size.z, size.x)), (box.max.z + box.min.z) / 2] as const;
  }, [model]);
  useEffect(() => () => { look.material.dispose(); }, [look]);
  useFrame((state, frameDelta) => {
    const g = root.current;
    if (!g) return;
    const dt = worldDelta(frameDelta), real = realDelta(frameDelta), away = Math.hypot(state.camera.position.x - HUB_FIRE.x, state.camera.position.z - HUB_FIRE.z), now = worldNow();
    const want = away > SEEN_M ? 0 : (1 - Math.max(0, away - WHOLE_M) / (SEEN_M - WHOLE_M)) * (first ? 0.44 + 0.1 * Math.sin(now / 900) : 1) * Math.min(1, hearthGlowRef.current);
    shown.current += (want - shown.current) * (1 - Math.exp(-real * 1.6));
    g.visible = shown.current > 0.02;
    if (!g.visible) { if (smoke.current) smoke.current.visible = false; return; }
    // It breathes with the flames under it.
    g.position.y = HEARTH_Y + 1 + FEET_M + Math.sin(now / 1100) * 0.07;
    g.rotation.y = now / 2900;
    look.form.value = shown.current;
    dark.opacity = 0.9 * shown.current;
    if (smoke.current) {
      // Behind it, whichever side it is seen from.
      const p = smoke.current.position, c = state.camera.position, dx = HUB_FIRE.x - c.x, dz = HUB_FIRE.z - c.z, d = Math.hypot(dx, dz) || 1;
      p.set(HUB_FIRE.x + (dx / d) * 1.1, g.position.y + HIGH_M * 0.5, HUB_FIRE.z + (dz / d) * 1.1);
      smoke.current.rotation.y = Math.atan2(-dx, -dz);
      smoke.current.visible = true;
    }
    look.foot.value = g.position.y; look.high.value = HIGH_M;
    stepAlone(inst, dt, now);
  });
  return (<>
    <mesh ref={smoke} material={dark} renderOrder={3} visible={false} scale={[LONG_M * 1.75, HIGH_M * 1.9, 1]}><planeGeometry args={[1, 1]} /></mesh>
    <group ref={root} name="lord-vision" position={[HUB_FIRE.x, HEARTH_Y + 1 + FEET_M, HUB_FIRE.z]} visible={false}>
      <group scale={scale} position={[0, 0, -middle * scale]}>
        <primitive object={inst.root} />
        {inst.meshes.filter((m) => m.part === 'body' || m.part === 'face').map(({ mesh }) => (
          <skinnedMesh key={mesh.name} geometry={mesh.geometry} skeleton={mesh.skeleton} material={look.material} frustumCulled={false} renderOrder={4} onUpdate={(m) => FlatBones.wear(m, mesh.skeleton, mesh.bindMatrix)} />
        ))}
      </group>
    </group>
  </>);
}

/** Sparks that climb in a slow turn about it, and the signs of its natures on the same road. */
function Round({ natures }: { natures: readonly Nature[] }) {
  const motes = useRef<THREE.InstancedMesh>(null), signs = useRef<THREE.Group>(null), near = useRef(0);
  const [geometry, material] = useMemo(() => [new THREE.PlaneGeometry(1, 1), glowOf(haloPicture(), '#FFA544', 2.4)] as const, []);
  const glows = useMemo(() => natures.map((n) => glowOf(signPicture(n), SIGNS[n].colour, 1.9)), [natures]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useEffect(() => () => { for (const m of glows) m.dispose(); }, [glows]);
  useFrame(({ camera }, frameDelta) => {
    const delta = realDelta(frameDelta), now = worldNow() / 1000, mesh = motes.current;
    const away = Math.hypot(camera.position.x - HUB_FIRE.x, camera.position.z - HUB_FIRE.z), on = away < WHOLE_M && hearthGlowRef.current > 0.1 ? 1 : 0;
    near.current += (on - near.current) * (1 - Math.exp(-delta * 1.8));
    if (mesh) mesh.visible = near.current > 0.02;
    if (signs.current) signs.current.visible = near.current > 0.02;
    if (near.current <= 0.02 || !mesh) return;
    for (let i = 0; i < MOTES; i++) {
      const k = (i * 0.618 + now * (0.07 + (i % 5) * 0.012)) % 1, a = i * 2.4 + now * 0.5 + k * 3.4, r = 0.45 + 1.15 * Math.sin(Math.PI * Math.min(1, k * 1.15));
      mesh.setMatrixAt(i, _m.compose(_p.set(Math.cos(a) * r, -1.6 + k * 5.4, Math.sin(a) * r), camera.quaternion, _s.setScalar((0.05 + (i % 7) * 0.011) * Math.sin(Math.PI * k) * 1.6)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    material.opacity = near.current;
    signs.current?.children.forEach((s, i) => {
      const a = now * 0.55 + (i / natures.length) * Math.PI * 2, lean = 0.62;
      s.position.set(Math.cos(a) * 1.95, 0.85 + Math.sin(a * 2 + i) * 0.16, Math.sin(a) * 1.95);
      s.scale.setScalar(lean * near.current);
      s.quaternion.copy(camera.quaternion);
      glows[i].opacity = near.current;
    });
  });
  return (
    <group position={[HUB_FIRE.x, HEARTH_Y + 1 + FEET_M, HUB_FIRE.z]}>
      <instancedMesh ref={motes} args={[geometry, material, MOTES]} frustumCulled={false} renderOrder={5} />
      <group ref={signs}>{natures.map((n, i) => <mesh key={n} material={glows[i]} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>)}</group>
    </group>
  );
}

const NONE: readonly Nature[] = [];
export function Vision() {
  const isDay = useGameStore((s) => s.isDay), lords = useGameStore((s) => s.lords), night = useGameStore((s) => s.nightCount);
  const lord = useMemo<Lord | null>(() => (isDay && lords ? book({ lords }).coming : null), [isDay, lords]);
  void night;
  const model = useBody(lord?.type ?? null), first = !!lord && !comingIn(useGameStore.getState());
  if (!lord || !model) return null;
  return <><Figure key={`${lord.type}:${lord.night}`} model={model} first={first} /><Round natures={first ? NONE : lord.natures} /></>;
}

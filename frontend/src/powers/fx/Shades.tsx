// Shades.tsx: a likeness of the player made of light, for as long as a rune needs one: it stands, strikes or casts, and is gone. The body is
// the one friends wear (render/heroBody.tsx), drawn as light alone.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BONES, HIP_M, makeHero, useHero } from '../../render/heroBody.tsx';
import { useOwnHero } from '../../game/heroes.ts';
import { worldNow } from '../../game/worldClock.ts';
import { TINT } from './draw.ts';
import { shades, type Shade } from '../fields.ts';

const MOST = 4;
const drawn: Shade[] = [];
const pose = new Float32Array(Object.keys(BONES).length * 3);
const set = (bone: keyof typeof BONES, x: number, y = 0, z = 0) => { const i = BONES[bone] * 3; pose[i] = x; pose[i + 1] = y; pose[i + 2] = z; };
const ease = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };

/** The body of `s` at `now`. */
function poseOf(s: Shade, now: number) {
  pose.fill(0);
  const t = now - s.from, sway = Math.sin(now * 0.004) * 0.03;
  set('legL', 0.18, 0, 0.1); set('legR', -0.24, 0, -0.1); set('shinL', 0.2); set('shinR', 0.3);
  set('spine', 0.06 + sway); set('armL', -0.35, 0, 0.35); set('foreL', -0.7); set('armR', -0.5, 0, -0.3); set('foreR', -0.9);
  if (s.act === 'strike') {
    // Back and up, held a blink, then all the way across and down.
    const back = ease(t / 130) * (1 - ease((t - 160) / 90)), go = ease((t - 160) / 90) * (1 - 0.6 * ease((t - 330) / 260));
    set('spine', -0.15 * back + 0.35 * go, 0.75 * back - 0.9 * go); set('hips', 0, 0.25 * back - 0.4 * go);
    set('armR', -0.5 - 2.1 * back - 0.75 * go, 0, -0.3 - 0.5 * back + 0.9 * go); set('foreR', -0.9 - 0.5 * back + 0.75 * go);
    set('legR', -0.24 - 0.5 * go); set('shinR', 0.3 + 0.35 * go); set('legL', 0.18 + 0.45 * go);
  } else if (s.act === 'cast') {
    const u = ease(t / 140);
    set('armL', -0.35 - 1.2 * u, 0, 0.35 - 0.25 * u); set('foreL', -0.7 + 0.6 * u); set('spine', 0.06 + 0.12 * u, -0.35 * u);
  }
}

export function Shades() {
  const gltf = useHero(useOwnHero((o) => o.hero));
  const bodies = useMemo(() => (gltf ? Array.from({ length: MOST }, () => {
    const hero = makeHero(gltf, null), material = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: true });
    const skin = new THREE.SkinnedMesh(hero.geometry, material);
    skin.bind(hero.skeleton, new THREE.Matrix4());
    skin.frustumCulled = false;
    skin.renderOrder = 10;
    const group = new THREE.Group();
    // A blade of the same light in its fist.
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.05, 1, 4).rotateX(Math.PI / 2).translate(0, 0, 0.6), material);
    hero.fistR.add(blade);
    group.add(hero.root, skin);
    group.visible = false;
    return { hero, group, material, blade };
  }) : []), [gltf]);
  const root = useRef<THREE.Group>(null);
  useEffect(() => () => { for (const b of bodies) { b.hero.dispose(); b.material.dispose(); b.blade.geometry.dispose(); } }, [bodies]);
  useFrame(() => {
    const now = worldNow();
    // The player's own before their friends', of whom there may be more than there are bodies.
    drawn.length = 0;
    for (const s of shades) if (s.theirs === undefined) drawn.push(s);
    for (const s of shades) if (s.theirs !== undefined) drawn.push(s);
    bodies.forEach((b, i) => {
      const s = drawn[i];
      b.group.visible = !!s;
      if (!s) return;
      const lit = Math.min(1, (now - s.from) / 70) * Math.min(1, Math.max(0, (s.until - now) / 160)), [r, g, bl] = TINT[s.el].glow;
      const step = s.act === 'strike' ? 0.7 * ease((now - s.from - 120) / 120) : 0;
      b.group.position.set(s.x - Math.sin(s.yaw) * step, s.y, s.z - Math.cos(s.yaw) * step);
      b.group.rotation.y = s.yaw + Math.PI;
      b.material.color.setRGB(r * 0.5 * lit, g * 0.5 * lit, bl * 0.5 * lit);
      poseOf(s, now);
      b.hero.pose(pose, 0, HIP_M - 0.03, 0, s.act === 'cast' ? 1 : 0);
    });
  });
  return <group ref={root}>{bodies.map((b, i) => <primitive key={i} object={b.group} />)}</group>;
}

// GyreView.tsx: a storm that walks (gyre.ts): the dust that turns about a still eye (gyreAir.ts), what it has picked up and carries
// round, and in its middle the light that keeps it going.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, exp, fract, mix, normalize, positionGeometry, sin, smoothstep, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.ts';
import { makeSeededRandom } from '../../game/seededRandom.ts';
import { createFallsBed, HEARD } from '../../audio/fallsBed.ts';
import { gale } from '../../render/air.ts';
import { throughAirNode } from '../../render/heightFogNode.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { hexLinear } from '../../world/farPalette.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import type { Float, Vec3 } from '../../types/nodes.ts';
import { GYRE_SEEN_M, type Gyres } from './gyre.ts';
import { gyreAir, spine, widensNode } from './gyreAir.ts';
import { HIGH, WALL, type Gyre } from './gyreWay.ts';
import { GOLD } from '../glows.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));
/** What the air in its wall is, over how light the hour is. */
const AIR = { sand: new THREE.Color(1.25, 0.86, 0.5), snow: new THREE.Color(0.96, 1.02, 1.12) };
const BITS = 260, TAU = Math.PI * 2;

let shapes: { hull: THREE.BufferGeometry; bits: THREE.BufferGeometry; heart: THREE.BufferGeometry } | null = null;
function make() {
  // x round it 0 to 1, y up it 0 to 1; the shader gives them their place.
  const grid = (nx: number, ny: number) => new THREE.PlaneGeometry(1, 1, nx, ny).translate(0.5, 0.5, 0);
  const bits = new THREE.InstancedBufferGeometry(), rock = new THREE.TetrahedronGeometry(1), r = makeSeededRandom('gyre bits');
  bits.setAttribute('position', rock.getAttribute('position')); bits.setAttribute('normal', rock.getAttribute('normal'));
  bits.setAttribute('dice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: BITS * 4 }, () => r()), 4));
  bits.instanceCount = BITS;
  return { hull: grid(40, 14), bits, heart: new THREE.OctahedronGeometry(1, 0) };
}

function stuff(kind: Gyre['kind']) {
  const u = { mid: uniform(new THREE.Vector3()), t: uniform(0), /** Another at every picture. */ jig: uniform(0), show: uniform(0), key: uniform(new THREE.Color()), sky: uniform(new THREE.Color()), sun: uniform(new THREE.Vector3(0, 1, 0)), dark: uniform(0) };
  const mid = u.mid as unknown as Vec3, t = u.t as unknown as Float, show = u.show as unknown as Float, key = u.key as unknown as Vec3, sky = u.sky as unknown as Vec3;
  const air = gyreAir(kind, u, c3);

  // Stones, twigs and shards it carries round.
  const bits = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre bits' }), { fog: false }), d = attribute<'vec4'>('dice', 'vec4');
  const bh = fract(d.x.add(t.mul(d.w.mul(0.02).add(0.012)))) as unknown as Float, turn = d.y.mul(TAU).add(t.mul(d.z.mul(0.7).add(0.9))), off = widensNode(bh).mul(d.w.mul(17).add(WALL - 8));
  const about = mid.add(spine(bh, t)).add(vec3(cos(turn).mul(off), bh.mul(HIGH * 0.72).add(1), sin(turn).mul(off))), size = d.z.mul(d.z).mul(0.62).add(0.12).mul(smoothstep(0, 0.05, bh)).mul(smoothstep(1, 0.8, bh)).mul(show);
  const s1 = t.mul(d.x.mul(3).add(1.5)).add(d.y.mul(9)), g = positionGeometry.mul(vec3(1, 0.7, 1.5)), g1 = vec3(g.x.mul(cos(s1)).sub(g.y.mul(sin(s1))), g.x.mul(sin(s1)).add(g.y.mul(cos(s1))), g.z), g2 = vec3(g1.x, g1.y.mul(cos(s1)).sub(g1.z.mul(sin(s1))), g1.y.mul(sin(s1)).add(g1.z.mul(cos(s1))));
  const bAt = about.add(g2.mul(size)), bWorld = varying(bAt) as unknown as Vec3;
  bits.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(bAt, 1)));
  const shade = varying(normalize(g2).y.mul(0.35).add(0.65));
  bits.colorNode = vec4(throughAirNode((kind === 'sand' ? mix(c3('#6B4A38'), c3('#B98A5E'), varying(d.x)) : mix(c3('#7FB2E0'), c3('#EAF6FF'), varying(d.x))).mul(sky.add(key.mul(0.6))).mul(shade) as unknown as Vec3, bWorld, cameraPosition as unknown as Vec3), 1) as unknown as Node<'vec4'>;

  const heart = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre light' }), { fog: false });
  const beam = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre beam', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), { fog: false }), have = uniform(1);
  heart.colorNode = vec4(c3(GOLD).mul(2.6), 1) as unknown as Node<'vec4'>;
  const bx = uv().x.sub(0.5).abs().mul(2);
  beam.colorNode = vec4(c3(GOLD).mul(1.5), exp(bx.mul(bx).mul(-7)).mul(smoothstep(0, 0.05, uv().y)).mul(smoothstep(1, 0.2, uv().y)).mul(0.55).mul(have as unknown as Float).mul(show)) as unknown as Node<'vec4'>;
  return { u, have, air, bits, heart, beam };
}

function OneGyre({ q, gyres }: { q: Gyre; gyres: Pick<Gyres, 'at' | 'shows' | 'has'> }) {
  const root = useRef<THREE.Group>(null), light = useRef<THREE.Group>(null), m = useMemo(() => stuff(q.kind), [q.kind]), g = (shapes ??= make());
  const mats = [m.air, m.bits, m.heart, m.beam];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const x of mats) x.dispose(); }, [m]);
  useFrame(({ camera }) => {
    const o = root.current, l = light.current;
    if (!o || !l) return;
    const at = gyres.at(q), off = Math.hypot(camera.position.x - at.x, camera.position.z - at.z), k = gyres.shows() * Math.min(1, Math.max(0, (GYRE_SEEN_M - off) / 250));
    o.visible = k > 0.004;
    if (!o.visible) return;
    const t = worldNow() / 1000, f = skyFrameRef.current, { u } = m;
    u.mid.value.set(at.x, at.y, at.z); u.t.value = t % 3600; u.jig.value = (u.jig.value + 1) % 64; u.show.value = k; u.dark.value = 1 - Math.min(1, f.daylight * 3);
    u.key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
    u.sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
    u.sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; u.sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; u.sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
    u.sun.value.fromArray(f.sunDir);
    const has = gyres.has(q);
    m.have.value += ((has ? 1 : 0) - m.have.value) * 0.06;
    l.visible = m.have.value > 0.01;
    l.position.set(at.x, at.y + 1.9 + Math.sin(t * 1.4) * 0.25, at.z);
    l.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
    l.children[0]!.rotation.set(0, t * 1.3, 0);
    l.children[0]!.scale.set(0.42, 0.75, 0.42).multiplyScalar(m.have.value);
    const within = off < WALL * 3.4, { air } = m, { few, many } = air.STEPS;
    o.children[0]!.visible = !within; o.children[1]!.visible = within;
    air.outside.steps.value = air.inside.steps.value = useGameStore.getState().qualityTier === 'low' ? few : many;
  });
  return (
    <group ref={root} visible={false} name="gyre">
      <mesh geometry={g.hull} material={m.air.outside.lay} onBeforeRender={(renderer, _scene, camera, shape) => m.air.outside.walk(renderer as unknown as WebGPURenderer, shape as THREE.BufferGeometry, camera)} frustumCulled={false} renderOrder={5} />
      <mesh geometry={g.hull} material={m.air.inside.lay} onBeforeRender={(renderer, _scene, camera, shape) => m.air.inside.walk(renderer as unknown as WebGPURenderer, shape as THREE.BufferGeometry, camera)} frustumCulled={false} renderOrder={5} />
      <mesh geometry={g.bits} material={m.bits} frustumCulled={false} />
      <group ref={light}>
        <mesh geometry={g.heart} material={m.heart} />
        <mesh material={m.beam} position={[0, 24, 0]} renderOrder={3}><planeGeometry args={[2.6, 52]} /></mesh>
      </group>
    </group>
  );
}

export function Storms({ gyres }: { gyres: Pick<Gyres, 'near' | 'at' | 'shows' | 'has' | 'thick'> }) {
  const [near, setNear] = useState(gyres.near), wind = useMemo(() => ({ bed: createFallsBed(), at: 0 }), []);
  useEffect(() => () => { wind.bed.stop(); gale.much = 0; }, [wind]);
  useFrame(({ camera }) => {
    if (gyres.near() !== near) setNear(gyres.near());
    const c = camera.position, k = gyres.shows();
    let nearest: Gyre | null = null, off = Infinity;
    for (const q of near) { const m = gyres.at(q), d = Math.hypot(c.x - m.x, c.z - m.z); if (d < off) { off = d; nearest = q; } }
    gale.much = nearest ? gyres.thick(c) * 0.92 : 0;
    if (nearest) gale.tint.copy(AIR[nearest.kind]);
    const now = performance.now();
    if (now - wind.at < 250) return;
    wind.at = now;
    const m = nearest && k > 0.1 ? gyres.at(nearest) : null, e = camera.matrixWorld.elements;
    // It roars all round whoever is in its wall, and is far away again in its eye, and up over a cave.
    wind.bed.hear(m ? Math.max(8, Math.abs(off - WALL) * (off < WALL ? 5 : 1)) + Math.max(0, m.y - c.y - 4) * 8 : HEARD + 1, m ? ((m.x - c.x) * e[0]! + (m.z - c.z) * e[2]!) / Math.max(1, off) : 0);
  });
  return <>{near.map((q) => <OneGyre key={q.key} q={q} gyres={gyres} />)}</>;
}

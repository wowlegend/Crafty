// GyreView.tsx: a storm that walks (gyre.ts): two torn veils that turn about a still eye, the dust at its foot, what it has picked up and carries
// round, and in its middle the light that keeps it going.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, cross, dFdx, dFdy, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, dot, exp, float, fract, mix, normalize, positionGeometry, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.ts';
import { makeSeededRandom } from '../../game/seededRandom.ts';
import { createFallsBed, HEARD } from '../../audio/fallsBed.ts';
import { gale } from '../../render/air.ts';
import { throughAirNode } from '../../render/heightFogNode.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { hexLinear } from '../../world/farPalette.ts';
import { cloths } from '../../world/farLandMaps.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import type { Float, Vec3, Vec4 } from '../../types/nodes.ts';
import { GYRE_SEEN_M, type Gyres } from './gyre.ts';
import { EDGE, HIGH, WALL, type Gyre } from './gyreWay.ts';
import { GOLD } from '../glows.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));
/** What the air in its wall is, over how light the hour is. */
const AIR = { sand: new THREE.Color(1.25, 0.86, 0.5), snow: new THREE.Color(0.96, 1.02, 1.12) };
const BITS = 260, TAU = Math.PI * 2;

let shapes: { veil: THREE.BufferGeometry; skirt: THREE.BufferGeometry; bits: THREE.BufferGeometry; heart: THREE.BufferGeometry } | null = null;
function make() {
  // x round it 0 to 1, y up it 0 to 1; the shader gives them their place.
  const grid = (nx: number, ny: number) => new THREE.PlaneGeometry(1, 1, nx, ny).translate(0.5, 0.5, 0);
  const bits = new THREE.InstancedBufferGeometry(), rock = new THREE.TetrahedronGeometry(1), r = makeSeededRandom('gyre bits');
  bits.setAttribute('position', rock.getAttribute('position')); bits.setAttribute('normal', rock.getAttribute('normal'));
  bits.setAttribute('dice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: BITS * 4 }, () => r()), 4));
  bits.instanceCount = BITS;
  return { veil: grid(56, 18), skirt: grid(48, 4), bits, heart: new THREE.OctahedronGeometry(1, 0) };
}

function stuff(kind: Gyre['kind']) {
  const u = { mid: uniform(new THREE.Vector3()), t: uniform(0), show: uniform(0), key: uniform(new THREE.Color()), sky: uniform(new THREE.Color()), sun: uniform(new THREE.Vector3(0, 1, 0)), dark: uniform(0) };
  const mid = u.mid as unknown as Vec3, t = u.t as unknown as Float, show = u.show as unknown as Float, key = u.key as unknown as Vec3, sky = u.sky as unknown as Vec3, sun = u.sun as unknown as Vec3;
  const pale = kind === 'sand' ? c3('#E8BE84') : c3('#F4F8FF'), deep = kind === 'sand' ? c3('#8E5A3A') : c3('#8FA6CC');
  const widens = (h: Float) => { const x = h.mul(1.6).min(1); return float(1).sub(sin(x.mul(Math.PI)).mul(0.28).mul(h.oneMinus())).add(pow(h, 1.7).mul(1.5)); };
  /** It leans and bends as it goes, its head behind its foot. */
  const spine = (h: Float) => vec3(sin(h.mul(2.6).sub(t.mul(0.31))).mul(h).mul(15), 0, cos(h.mul(2.1).sub(t.mul(0.27))).mul(h).mul(15));
  const air = (name: string, side: THREE.Side) => Object.assign(new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, side }), { fog: false });
  const cloth = (x: Float, y: Float) => texture(cloths.cloth, vec2(x, y)) as unknown as Vec4;

  const veil = (name: string, wide: number, spin: number, thick: number, side: THREE.Side) => {
    const m = air(name, side), round = positionGeometry.x.mul(TAU), h = positionGeometry.y as unknown as Float;
    const out = vec3(cos(round), 0, sin(round)), bulge = sin(round.mul(3).add(h.mul(9)).sub(t.mul(spin * 2.4))).mul(0.05).add(sin(round.mul(2).sub(h.mul(5)).sub(t.mul(spin * 1.5))).mul(0.07)).add(1);
    const at = mid.add(spine(h)).add(out.mul(widens(h).mul(wide).mul(bulge))).add(vec3(0, h.mul(HIGH).mul(show.mul(0.6).add(0.4)).sub(7), 0)), world = varying(at) as unknown as Vec3;
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
    const x = uv().x as unknown as Float, y = uv().y as unknown as Float, n = varying(out) as unknown as Vec3;
    // Bands that climb as they turn, torn finer where they are thin.
    const wind = x.add(y.mul(0.85)).sub(t.mul(spin / TAU)), bands = cloth(wind.mul(2) as Float, y.mul(2.2).sub(t.mul(0.035)) as Float), torn = cloth(wind.mul(5).add(0.3) as Float, y.mul(4.5).sub(t.mul(0.09)) as Float);
    const body = bands.r.mul(0.62).add(torn.a.mul(0.38)), streak = smoothstep(0.34, 0.68, body.add(sin(y.mul(30).add(x.mul(TAU * 2)).sub(t.mul(spin * 2))).mul(0.045)));
    const to = normalize(world.sub(cameraPosition)), flat = abs(dot(to, normalize(cross(dFdx(world), dFdy(world))))), far = world.sub(cameraPosition).length();
    const thickness = streak.mul(0.7).add(mix(float(0.42), float(0.16), smoothstep(0, 0.5, y))).mul(smoothstep(0.04, 0.6, flat)).mul(smoothstep(1, 0.55, y)).mul(smoothstep(4, 15, far));
    // The sun is on one side of it and comes through it from behind, warm; its hollows are dark.
    const lit = dot(n, sun).mul(0.5).add(0.5), through = pow(max0(dot(to, sun)), 5).mul(0.9);
    const colour = mix(deep, pale, body.sub(0.3).mul(1.9).clamp(0, 1).mul(0.75).add(lit.mul(0.25)));
    m.colorNode = vec4(throughAirNode(colour.mul(sky.mul(0.8).add(key.mul(lit.mul(0.62).add(0.1).add(through)))) as unknown as Vec3, world, cameraPosition as unknown as Vec3), thickness.mul(thick).mul(show)) as unknown as Node<'vec4'>;
    return m;
  };
  const outer = veil('gyre veil', WALL + 6, 0.62, 0.93, THREE.DoubleSide), inner = veil('gyre heart veil', WALL - 6, 1.05, 0.85, THREE.FrontSide);

  // What it kicks up at its foot: a low ring that rolls outward.
  const skirt = air('gyre foot', THREE.DoubleSide), sr = positionGeometry.x.mul(TAU), sh = positionGeometry.y as unknown as Float, so = vec3(cos(sr), 0, sin(sr));
  const sAt = mid.add(so.mul(float(WALL).add(sh.oneMinus().mul(EDGE - WALL + 16)).add(sin(sr.mul(5).sub(t.mul(1.3))).mul(2.5)))).add(vec3(0, pow(sh, 1.6).mul(26).sub(3), 0)), sWorld = varying(sAt) as unknown as Vec3;
  skirt.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(sAt, 1)));
  const sx = uv().x as unknown as Float, sy = uv().y as unknown as Float, puff = cloth(sx.mul(4).sub(t.mul(0.13)) as Float, sy.mul(0.9).add(t.mul(0.05)) as Float).r.mul(0.6).add(cloth(sx.mul(9).sub(t.mul(0.2)) as Float, sy.mul(1.9).add(t.mul(0.09)) as Float).a.mul(0.4));
  skirt.colorNode = vec4(throughAirNode(mix(deep, pale, puff.mul(1.3).clamp(0, 1)).mul(sky.mul(0.85).add(key.mul(0.5))) as unknown as Vec3, sWorld, cameraPosition as unknown as Vec3),
    smoothstep(0.3, 0.62, puff.add(sy.mul(0.12))).mul(smoothstep(0, 0.3, sy)).mul(smoothstep(1, 0.6, sy)).mul(0.8).mul(smoothstep(3, 14, sWorld.sub(cameraPosition).length())).mul(show)) as unknown as Node<'vec4'>;

  // Stones, twigs and shards it carries round.
  const bits = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre bits' }), { fog: false }), d = attribute<'vec4'>('dice', 'vec4');
  const bh = fract(d.x.add(t.mul(d.w.mul(0.02).add(0.012)))) as unknown as Float, turn = d.y.mul(TAU).add(t.mul(d.z.mul(0.7).add(0.9))), off = widens(bh).mul(d.w.mul(17).add(WALL - 8));
  const about = mid.add(spine(bh)).add(vec3(cos(turn).mul(off), bh.mul(HIGH * 0.72).add(1), sin(turn).mul(off))), size = d.z.mul(d.z).mul(0.62).add(0.12).mul(smoothstep(0, 0.05, bh)).mul(smoothstep(1, 0.8, bh)).mul(show);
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
  return { u, have, outer, inner, skirt, bits, heart, beam };
}
const max0 = (v: Float) => v.max(0) as Float;

function OneGyre({ q, gyres }: { q: Gyre; gyres: Pick<Gyres, 'at' | 'shows' | 'has'> }) {
  const root = useRef<THREE.Group>(null), light = useRef<THREE.Group>(null), m = useMemo(() => stuff(q.kind), [q.kind]), g = (shapes ??= make());
  const mats = [m.outer, m.inner, m.skirt, m.bits, m.heart, m.beam];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const x of mats) x.dispose(); }, [m]);
  useFrame(({ camera }) => {
    const o = root.current, l = light.current;
    if (!o || !l) return;
    const at = gyres.at(q), off = Math.hypot(camera.position.x - at.x, camera.position.z - at.z), k = gyres.shows() * Math.min(1, Math.max(0, (GYRE_SEEN_M - off) / 250));
    o.visible = k > 0.004;
    if (!o.visible) return;
    const t = worldNow() / 1000, f = skyFrameRef.current, { u } = m;
    u.mid.value.set(at.x, at.y, at.z); u.t.value = t % 3600; u.show.value = k;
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
    o.children[1]!.visible = useGameStore.getState().qualityTier !== 'low';
  });
  return (
    <group ref={root} visible={false} name="gyre">
      <mesh geometry={g.veil} material={m.outer} frustumCulled={false} renderOrder={5} />
      <mesh geometry={g.veil} material={m.inner} frustumCulled={false} renderOrder={4} />
      <mesh geometry={g.skirt} material={m.skirt} frustumCulled={false} renderOrder={6} />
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

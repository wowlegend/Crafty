// The look of falling water (world/torrents.ts): threads that stretch as they fall, white where the sheet is torn and where it strikes, clear and green
// where it slides over rock; and the spray about its foot, in which a rainbow stands for whoever has the sun behind them.
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial } from 'three/webgpu';
import {
  abs, acos, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fract, length, max, mix, normalize, positionGeometry, positionLocal,
  smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4,
} from 'three/tsl';
import * as THREE from 'three';
import { cloths } from '../world/farLandMaps.ts';
import { hexLinear } from '../world/farPalette.ts';
import { throughAirNode } from './heightFogNode.ts';
import { skyFrameRef } from './mood.ts';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex));
const u = { time: uniform(0), key: uniform(new THREE.Color()), sky: uniform(new THREE.Color()), sun: uniform(new THREE.Vector3(0, 1, 0)), bow: uniform(0) };

/** The hour's light and the water's own time, once a frame. */
export function lightTorrents(delta: number) {
  const f = skyFrameRef.current;
  u.time.value = (u.time.value + delta) % 3600;
  u.key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI);
  u.sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI);
  u.sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; u.sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; u.sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
  u.sun.value.fromArray(f.sunDir);
  // A bow needs the sun itself, and none stands when it is higher than the bow is wide.
  u.bow.value = THREE.MathUtils.smoothstep(f.sunDir[1]!, 0.02, 0.12) * (1 - THREE.MathUtils.smoothstep(f.sunDir[1]!, 0.5, 0.66)) * (1 - f.storm);
}
const time = u.time as unknown as Float;
/** `world` on the picture, drawn a little nearer than it is: the far land is coarser than the rock the water was laid on. */
const project = (world: Vec3) => { const v = cameraViewMatrix.mul(vec4(world, 1)).xyz, far = length(v).max(1); return cameraProjectionMatrix.mul(vec4(v.mul(float(0.985).sub(float(0.7).div(far))), 1)); };

export function torrentMaterial() {
  const flow = varying(attribute<'vec4'>('flow', 'vec4')) as unknown as Vec4, at = uv(), free = flow.x, strikes = flow.y, down = flow.z, side = abs(flow.w).toVar();
  const sheet = (across: number, along: number, pace: number, slip: number) => texture(cloths.cloth, vec2(at.x.div(across).add(slip), at.y.div(along).sub(fract(time.mul(pace / along)))));
  const broad = sheet(11, 46, 10, 0.13), mid = sheet(4.2, 19, 13, 0.57), fine = sheet(1.5, 6, 16, 0.31);
  // Across a lake it is one pale thread in the air, neither torn nor whiter than the snow.
  const afar = smoothstep(140, 620, varying(length(positionLocal.sub(cameraPosition)))).toVar();
  const threads = mix(broad.r.mul(0.44).add(mid.a.mul(0.34)).add(fine.b.mul(0.22)), float(0.52), afar.mul(0.6)).toVar();
  // Its edge is torn by the same threads, more the farther it has come down; where it strikes a ledge, which lies flat, the spray is its edge.
  const edge = smoothstep(1, 0.35, side.add(strikes.mul(0.45)).add(threads.sub(0.47).mul(mix(float(1.5), float(3), down))));
  // White nearly everywhere: only a thin sheet that slides over rock lets the rock be seen.
  const white = max(smoothstep(0.34, 0.56, threads.add(free.mul(0.1))), strikes).toVar();
  const thick = mix(mix(float(0.5), float(0.36), free), float(1), white);
  const m = new MeshLambertNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.colorNode = vec4(mix(c3('#CFE4E6'), c3('#FBFDFD'), white), 1);
  m.opacityNode = clamp(edge.mul(thick).mul(smoothstep(0, 0.03, down)).mul(smoothstep(1, 0.93, down)), 0, 1).mul(mix(float(0.97), float(0.62), afar));
  // Light goes through falling water from every side: it is never as dark as rock that faces away, and takes some of the sun from behind.
  m.emissiveNode = mix(c3('#9DBFC2'), vec3(1), white).mul((u.sky as unknown as Vec3).mul(0.55).add((u.key as unknown as Vec3).mul(0.36)));
  m.vertexNode = project(positionLocal);
  m.name = 'torrent';
  return m;
}

export function sprayMaterial() {
  const about = attribute<'vec4'>('about', 'vec4'), own = varying(attribute<'vec2'>('own', 'vec2')), at = varying(positionGeometry.xy);
  const life = fract(time.mul(0.11).add(attribute<'vec2'>('own', 'vec2').x.mul(9))), size = about.w.mul(life.mul(0.8).add(0.6)), mid = about.xyz.add(vec3(life.mul(1.2), life.mul(about.w).mul(0.75), 0));
  const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x), up = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);
  const world = varying(mid.add(right.mul(positionGeometry.x).mul(size)).add(up.mul(positionGeometry.y).mul(size))) as unknown as Vec3;
  const wisps = texture(cloths.cloth, at.mul(0.17).add(vec2(own.x.mul(5), own.x.mul(3).sub(time.mul(0.02)))));
  // It comes and goes softly, and is not there for an eye inside it.
  const born = varying(smoothstep(0, 0.2, life).mul(smoothstep(1, 0.45, life)).mul(smoothstep(2, 9, length(mid.sub(cameraPosition)))));
  const puff = exp(dot(at, at).mul(-2.6)).sub(0.075).max(0).mul(smoothstep(0.28, 0.66, wisps.r.mul(0.6).add(wisps.a.mul(0.4)))).mul(own.y).mul(born).mul(0.75);
  const way = normalize(world.sub(cameraPosition)), off = acos(clamp(dot(way, (u.sun as unknown as Vec3).negate()), -1, 1)).mul(180 / Math.PI), t = off.sub(40.2).div(2.6).toVar();
  const hump = (mid0: number, wide: number) => { const d = t.sub(mid0).div(wide); return exp(d.mul(d).negate()); };
  const bow = vec3(hump(0.95, 0.34), hump(0.55, 0.3), hump(0.12, 0.34)).mul(u.bow as unknown as Float).mul(u.key as unknown as Vec3).mul(0.75);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const lit = vec3(0.95, 0.98, 1).mul((u.key as unknown as Vec3).mul(0.5).add((u.sky as unknown as Vec3).mul(0.95)));
  m.colorNode = vec4(throughAirNode(lit.add(bow), world, cameraPosition), puff.mul(0.8));
  m.vertexNode = project(world);
  m.name = 'spray';
  return m;
}

// landOver.ts: the law of the valley above (world/law.ts): where the sky would be another land hangs, upside down, over this one: its hills and its lakes are
// this land's own, read from the far land's maps (world/farLandMaps.ts) along each line of sight. One mesh, drawn over the sky and behind all else, in no other land.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Break, cameraPosition, dot, exp, float, Fn, If, int, length, Loop, max, mix, modelViewProjection, normalize, positionLocal, pow, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3 } from '../types/nodes.ts';
import { cloths, FAR_LEVELS_IN, heightAtTexel, holding, levelFor, readLand, TOPS } from '../world/farLandMaps.ts';
import { FAR_SEA_Y } from '../world/farLevels.ts';
import { ROOF_SPAN } from '../world/farTextures.ts';
import { cloudMap } from './cloudMapNode.ts';
import type { SkyFrame } from './mood.ts';
import { windTime } from './windNode.ts';

/** How high its sea's face hangs over ours, metres, how much steeper its hills are, and as far down as the highest of them comes; and how far off it has come down
 *  to us: it is bent like the inside of a bowl, so one sees its face along the horizon too. */
const HIGH = 470, STEEPER = 1.7, REACHES = 250, ROUND_M = 2700;
const STEPS = 12;

export function landOver() {
  const u = { sun: uniform(new THREE.Vector3(0, 1, 0)), key: uniform(new THREE.Color()), sky: uniform(new THREE.Color()), night: uniform(0) };
  const from = varying(normalize(positionLocal), 'vOver');
  const seen = Fn(() => {
    const dir = normalize(from).toVar(), out = vec4(0).toVar(), eye = cameraPosition;
    If(dir.y.greaterThan(0.03).and(FAR_LEVELS_IN), () => {
      const bent = dot(dir.xz, dir.xz).mul(HIGH / (ROUND_M * ROUND_M)).toVar(), at = (y: number) => { const c = max(float(FAR_SEA_Y + y).sub(eye.y), 1); return c.mul(2).div(dir.y.add(dir.y.mul(dir.y).add(bent.mul(c).mul(4)).sqrt())); };
      const first = at(HIGH - REACHES).toVar(), last = at(HIGH + 14), step = last.sub(first).div(STEPS);
      const level = holding(eye.xz.add(dir.xz.mul(last)), levelFor(last as unknown as Node<'float'>)).toVar();
      // How far over it the ray still is: over nought in the open, under it in the hill.
      const clear = (t: Float) => { const p = eye.add(dir.mul(t)); return float(FAR_SEA_Y + HIGH).sub(bent.mul(t).mul(t)).sub(max(heightAtTexel(p.xz as Node<'vec2'>, level, int(-1)).sub(FAR_SEA_Y), -0.5).mul(STEEPER)).sub(p.y); };
      const t = first.toVar(), was = clear(first as unknown as Float).toVar();
      Loop(STEPS, () => {
        const next = clear(t.add(step) as unknown as Float).toVar();
        If(next.lessThanEqual(0), () => { t.addAssign(step.mul(was.div(max(was.sub(next), 1e-3)))); Break(); });
        t.addAssign(step); was.assign(next);
      });
      const p = eye.add(dir.mul(t)).toVar(), xz = p.xz as Node<'vec2'>, land = readLand(xz, level, float(0)), nxz = land.a.xy;
      const n = vec3(nxz.x, float(1).sub(dot(nxz, nxz)).max(0.02).sqrt(), nxz.y), high = heightAtTexel(xz, level, int(-1)).sub(FAR_SEA_Y).toVar();
      // Its light is its own noon: it falls on it as ours does on us.
      const falls = pow(max(dot(n, u.sun).div(max(u.sun.y, 0.25)), 0), 1.7).min(1.8).mul(0.62), crowns = texture(cloths.tops, xz.div(ROOF_SPAN)).depth(int(TOPS.crowns)).level(float(1));
      const wood = land.c.z.mul(smoothstep(0.02, 0.3, crowns.b.add(land.c.z).sub(0.35))), rock = smoothstep(0.16, 0.36, n.y.oneMinus());
      const ground = mix(mix(mix(land.b.rgb, vec3(0.27, 0.25, 0.23), rock), vec3(0.035, 0.1, 0.03).mul(crowns.b.mul(1.3).add(0.5)), wood), vec3(0.8, 0.86, 0.94), land.c.x.mul(rock.mul(0.6).oneMinus()));
      const sand = mix(ground, vec3(0.72, 0.58, 0.36), smoothstep(2.4, 1.2, high));
      // A lake up there is lit as ours are, darker over its deeps, with the wind in bands on it.
      const wet = smoothstep(0.35, -0.1, high), broad = texture(cloths.cloth, xz.div(610)), wind = texture(cloths.cloth, xz.div(vec2(420, 170)).add(vec2(windTime.mul(0.004), 0))).r, close = texture(cloths.cloth, xz.div(97)).r;
      const lit = u.key.mul(falls).add(u.sky.mul(land.c.y.mul(0.6).add(0.4)));
      const colour = mix(sand.mul(lit).mul(broad.g.mul(0.5).add(close.mul(0.9)).add(0.3)), mix(vec3(0.05, 0.22, 0.34), vec3(0.16, 0.5, 0.5), smoothstep(-6, 0, high)).mul(lit).mul(smoothstep(0.35, 0.7, wind).mul(0.5).add(0.85)), wet).toVar();
      // By night a fire burns there where ours does, and what stands about it has its windows lit.
      const home = length(xz);
      colour.addAssign(vec3(1, 0.42, 0.1).mul(exp(home.mul(home).div(-620)).mul(1.5).add(exp(home.div(-70)).mul(0.12))).mul(u.night));
      const cloud = cloudMap.node(dir).w, sun = smoothstep(0.985, 0.9985, dot(dir, u.sun)); // our own clouds go before it, and the sun has a gap to shine through
      out.assign(vec4(colour, exp(t.mul(-0.00052)).mul(smoothstep(0.03, 0.13, dir.y)).mul(cloud.mul(0.9).oneMinus()).mul(sun.oneMinus())));
    });
    return out;
  })().toVar();
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, fog: false });
  m.colorNode = seen.rgb as unknown as Vec3; m.opacityNode = seen.a as unknown as Float;
  const at = vec4(modelViewProjection as never);
  m.vertexNode = vec4(at.xy, at.w, at.w);
  m.name = 'valley above';
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m);
  mesh.name = 'valley-above'; mesh.frustumCulled = false; mesh.renderOrder = -1000;
  return {
    mesh,
    update(eye: Readonly<THREE.Vector3>, f: Readonly<SkyFrame>) {
      mesh.position.copy(eye);
      u.sun.value.set(...(f.keyDir as [number, number, number])).normalize();
      u.key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); u.sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity * 0.32);
      u.night.value = 1 - f.daylight;
    },
    dispose() { mesh.geometry.dispose(); m.dispose(); },
  };
}

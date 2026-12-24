// plates.ts — the stone of the island's top. The golden cracks break it into plates, and each is a stone of its own: its photograph
// lies its own way, it is a little paler or darker than the next, and it leans. One photograph laid in rows over fifty metres showed its rows.
import * as THREE from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { clamp, cos, dFdx, dFdy, float, fract, materialColor, mix, normalize, positionGeometry, sin, texture, transformNormalToView, uv, varying, vec2, vec3, vertexColor } from 'three/tsl';
import { photograph } from '../../render/surface.ts';
import numbersUrl from './pictures/plates.png?url';

/** Metres of stone to a photograph. */
const TILE = 4.2;
let numbers: THREE.Texture | null = null;
/** Which plate a place is on, 1 to 74, by the same dice as the cracks' picture (scripts/art/bake-rift.py). */
function plateNumbers() {
  if (!numbers) {
    numbers = new THREE.TextureLoader().load(numbersUrl);
    numbers.minFilter = numbers.magFilter = THREE.NearestFilter;
    numbers.generateMipmaps = false;
  }
  return numbers;
}

export function plates() {
  const m = new MeshStandardNodeMaterial({ color: '#C6C1B6', metalness: 0 });
  m.name = 'rift plates';
  const id = texture(plateNumbers(), uv()).r.mul(255).add(0.5).floor().toVar(), dice = (k: number) => fract(sin(id.mul(k)).mul(43758.5));
  const a = dice(12.9898).mul(Math.PI * 2), c = cos(a).toVar(), s = sin(a).toVar();
  const turn = (v: Node<'vec2'>) => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
  const p = varying(positionGeometry.xz.div(TILE)), at = turn(p).add(vec2(dice(78.233), dice(37.719)).mul(9)).toVar();
  // How fast it runs is taken before it jumps from one plate to the next.
  const dx = turn(dFdx(p)).toVar(), dy = turn(dFdy(p)).toVar();
  const map = photograph('rock.color', true), relief = photograph('rock.normal', false);
  const photo = texture(map, at).grad(dx, dy).rgb, broad = texture(map, at.mul(0.21)).grad(dx.mul(0.21), dy.mul(0.21)).g;
  const r = texture(relief, at).grad(dx, dy).xyz.toVar(), lean = r.xy.mul(2).sub(1).mul(1.3).toVar();
  const slope = vec2(lean.x.mul(c).add(lean.y.mul(s)), lean.y.mul(c).sub(lean.x.mul(s))).add(vec2(dice(93.1), dice(51.7)).sub(0.5).mul(0.3));
  m.colorNode = materialColor.mul(vertexColor().rgb).mul(photo).mul(2).mul(dice(17.3).mul(0.34).add(0.8)).mul(mix(float(0.62), 1.38, broad.mul(1.0)));
  m.normalNode = transformNormalToView(normalize(vec3(slope.x, 1, slope.y)));
  m.roughnessNode = clamp(mix(float(1), r.z.mul(2), 0.6).mul(0.85), 0.06, 1);
  return m;
}

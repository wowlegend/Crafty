// surfaceNode.ts — surface.ts's material for three's WebGPURenderer: the same photographs, laid the same way, as nodes. Only
// render/webgpuRenderer.js imports it.
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, clamp, dot, float, materialColor, materialReference, materialRoughness, mix, modelScale, normalLocal, normalize, positionGeometry, pow, select, texture, transformNormalToView, varying, vec3 } from 'three/tsl';
import type { SurfaceRecipe } from './surface.ts';
import { wearGold } from './mendedGoldNode.ts';

// three makes a program for each node graph it has not met, so the looks of one photograph share one graph and differ only
// in what it reads off the material: a mission's twenty materials are a handful of programs.
const graphs = new Map<string, ReturnType<typeof graph>>();
function graph({ map, relief, bump, square }: SurfaceRecipe) {
  const at = varying(vec3(positionGeometry.mul(modelScale))), tile = float(materialReference('userData.tile', 'float') as never);
  const p = at.div(tile), n = normalize(varying(normalLocal)), way = abs(n);
  const uv = [p.zy, p.xz.add(0.37), p.xy.add(0.71)];
  const slope = (t: Node<'vec3'>) => t.xy.mul(2).sub(1).mul(bump);
  const bend = [
    (s: Node<'vec2'>) => vec3(n.x, s.y.add(n.y), s.x.add(n.z)),
    (s: Node<'vec2'>) => vec3(s.x.add(n.x), n.y, s.y.add(n.z)),
    (s: Node<'vec2'>) => vec3(s.x.add(n.x), s.y.add(n.y), n.z),
  ];
  let photo: Node<'vec3'>, bent: Node<'vec3'>, rough: Node<'float'>;
  if (square) {
    // Every face looks down one axis: one way in, two reads and not six.
    const x = way.x.greaterThan(0.5), y = way.y.greaterThan(0.5), u = select(x, uv[0], select(y, uv[1], uv[2])) as Node<'vec2'>;
    const r = texture(relief, u).xyz, s = slope(r);
    photo = texture(map, u).rgb;
    bent = select(x, bend[0](s), select(y, bend[1](s), bend[2](s))) as Node<'vec3'>;
    rough = r.z;
  } else {
    const sharp = pow(way, vec3(6)), w = sharp.div(dot(sharp, vec3(1)));
    const [ca, cb, cc] = uv.map((u) => texture(map, u).rgb), [ra, rb, rc] = uv.map((u) => texture(relief, u).xyz);
    photo = ca.mul(w.x).add(cb.mul(w.y)).add(cc.mul(w.z));
    bent = bend[0](slope(ra)).mul(w.x).add(bend[1](slope(rb)).mul(w.y)).add(bend[2](slope(rc)).mul(w.z));
    rough = ra.z.mul(w.x).add(rb.z.mul(w.y)).add(rc.z.mul(w.z));
  }
  return {
    colorNode: materialColor.mul(photo).mul(2),
    normalNode: transformNormalToView(normalize(bent)),
    roughnessNode: clamp(mix(float(1), rough.mul(2), 0.6).mul(materialRoughness), 0.06, 1),
  };
}

export function surfaceNodeMaterial(recipe: SurfaceRecipe) {
  const m = new MeshStandardNodeMaterial({ ...recipe.params, roughness: recipe.rough });
  m.userData.tile = recipe.tile;
  const key = `${recipe.map.uuid} ${recipe.square} ${recipe.gold}`;
  let g = graphs.get(key);
  if (!g) {
    g = graph(recipe);
    if (recipe.gold) {
      const { colorNode, emissiveNode, roughnessNode, metalnessNode } = wearGold(Object.assign(new MeshStandardNodeMaterial(), g));
      Object.assign(g, { colorNode, emissiveNode, roughnessNode, metalnessNode });
    }
    graphs.set(key, g);
  }
  return Object.assign(m, g);
}

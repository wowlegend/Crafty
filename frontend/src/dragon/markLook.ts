// markLook.ts: how the dragon's marks on the ground look.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, atan, clamp, exp, float, fract, fwidth, length, materialOpacity, max, min, mix, modelScale, positionGeometry, positionWorld, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clock } from '../render/molten.ts';
import { cracks, fbm } from '../render/grain.ts';
import { PREMULTIPLIED } from '../render/hazardMarkMaterial.ts';

/** What a mark on the ground is drawn as (marks.ts DECAL_GEOMETRY): the danger language of the monsters' own marks (render/hazardMarkMaterial.ts), a rim at the full reach
 *  from the first moment and a fill that meets it at the blow, with the ground cracking in it. `half` is how far a sector opens to either side, or half a lane's width.
 *  How far it has filled is read off the material's opacity, which climbs from a quarter to three quarters (marks.ts decalOpacity). */
export function markLook(shape: 'ring' | 'disc' | 'sector' | 'lane', half = 0) {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const at = varying(positionGeometry.xy, 'vMark'), r = modelScale.x, fill = clamp(materialOpacity.sub(0.25).div(0.5), 0, 1), out = length(at).mul(r).toVar();
    const on = varying(positionWorld.xz, 'vGround'), n = fbm(on.mul(1.5).add(vec2(clock.mul(0.22), clock.mul(-0.16)))).toVar(), split = cracks(fbm(on.mul(1.3)), 9).toVar();
    const along = shape === 'lane' ? at.x.mul(r) : out, px = fwidth(along).add(fwidth(at.y.mul(r)).mul(shape === 'lane' ? 1 : 0)).toVar();
    const off = shape === 'lane' ? min(float(half).sub(abs(at.y)).mul(r), min(at.x, float(1).sub(at.x)).mul(r))
      : shape === 'sector' ? min(r.sub(out), float(half).sub(abs(atan(at.y, at.x))).mul(out)) : shape === 'ring' ? min(r.sub(out), out.sub(r.mul(0.9))) : r.sub(out);
    const w = max(0.1, px.mul(1.6)), rim = float(1).sub(smoothstep(w.mul(0.6), w.mul(1.5), off)).toVar(), glow = exp(max(off, 0).mul(-2.6)).toVar();
    const behind = (shape === 'ring' ? float(1) : r.mul(fill).sub(along)).toVar(), inside = smoothstep(px.negate(), px, behind).toVar(), edge = inside.mul(exp(max(behind, 0).mul(shape === 'ring' ? -1 : -2))).toVar();
    const way = shape === 'lane' ? fract(at.x.mul(r).sub(abs(at.y).mul(r).mul(0.9)).div(2.4).sub(clock.mul(1.1))) : float(0);
    const arrows = shape === 'lane' ? smoothstep(0.5, 0.62, way).mul(float(1).sub(smoothstep(0.86, 0.98, way))).mul(inside.mul(0.3).add(0.2)) : float(0);
    const a = clamp(max(rim.mul(0.95), inside.mul(n.mul(0.28).add(0.1)).add(edge.mul(0.4)).add(glow.mul(n.mul(0.4).add(0.14))).add(split.mul(inside).mul(0.9)).add(arrows).add(0.07)), 0, 1).toVar();
    const hot = clamp(edge.mul(0.8).add(rim.mul(0.35)).add(split.mul(inside)), 0, 1);
    return vec4(mix(vec3(0.95, 0.03, 0.01), vec3(1.5, 0.36, 0.05), hot).mul(edge.mul(0.5).add(1)).mul(a), a.mul(rim.mul(0.4).add(0.5)));
  })();
  m.name = `dragon mark ${shape}`;
  return m;
}

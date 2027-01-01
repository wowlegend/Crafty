// markLook.ts: how the dragon's marks on the ground look.
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { Fn, abs, atan, clamp, float, fract, fwidth, length, materialOpacity, min, modelScale, positionGeometry, positionWorld, pow, varying, vec2, vec4 } from 'three/tsl';
import { clock } from '../render/molten.ts';
import { fbm } from '../render/grain.ts';
import { brokenGround, PREMULTIPLIED } from '../render/hazardMarkMaterial.ts';

/** What a mark on the ground is drawn as (marks.ts DECAL_GEOMETRY): the danger language of the monsters' own marks (render/hazardMarkMaterial.ts), a rim at the full reach
 *  from the first moment and a fill that meets it at the blow, with the ground cracking in it. `half` is how far a sector opens to either side, or half a lane's width.
 *  How far it has filled is read off the material's opacity, which climbs from a quarter to three quarters (marks.ts decalOpacity). */
export function markLook(shape: 'ring' | 'disc' | 'sector' | 'lane', half = 0) {
  const m = new MeshBasicNodeMaterial({ ...PREMULTIPLIED });
  m.colorNode = Fn(() => {
    const at = varying(positionGeometry.xy, 'vMark'), r = modelScale.x, fill = clamp(materialOpacity.sub(0.25).div(0.5), 0, 1), out = length(at).mul(r).toVar();
    const on = varying(positionWorld.xz, 'vGround'), along = shape === 'lane' ? at.x.mul(r) : out, step = fwidth(along).add(fwidth(at.y.mul(r)).mul(shape === 'lane' ? 1 : 0)).toVar();
    const off = shape === 'lane' ? min(float(half).sub(abs(at.y)).mul(r), min(at.x, float(1).sub(at.x)).mul(r))
      : shape === 'sector' ? min(r.sub(out), float(half).sub(abs(atan(at.y, at.x))).mul(out)) : shape === 'ring' ? min(r.sub(out), out.sub(r.mul(0.9))) : r.sub(out);
    const broken = brokenGround({
      at: on, off: off.toVar(), step, n: fbm(on.mul(1.5).add(vec2(clock.mul(0.22), clock.mul(-0.16)))).toVar(), run: pow(fract(clock.mul(1.1).sub(along.div(3.4))), 3),
      behind: shape === 'ring' ? float(1) : r.mul(fill).sub(along),
    });
    return vec4(broken.light, min(broken.cover.div(materialOpacity), 1)); // the opacity is the fill here, and not how much is seen
  })();
  m.name = `dragon mark ${shape}`;
  return m;
}

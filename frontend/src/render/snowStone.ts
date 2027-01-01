// snowStone.ts: a grey stone that stands in a snowstorm (missions/pup/scene.tsx): broken faces with cracks in them, rime in the cracks and on the side the
// wind comes from, and snow as thick as a hand on all that is level enough to hold it.
import { abs, clamp, dot, float, materialColor, mix, modelScale, mx_noise_float, normalLocal, normalWorldGeometry, normalize, positionGeometry, positionWorld, pow, smoothstep, texture, transformNormalToView, varying, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { photograph } from './surface.ts';

/** Metres to a repeat of the rock's photograph. */
const TILE = 3.1;
let made: MeshStandardNodeMaterial | null = null;
/** The one material of them all. */
export function snowStone(): MeshStandardNodeMaterial {
  if (made) return made;
  const m = made = new MeshStandardNodeMaterial({ color: '#8A97A8', metalness: 0 });
  m.name = 'snow stone';
  const at = varying(positionGeometry.mul(modelScale), 'vStone') as unknown as Node<'vec3'>, n = normalize(varying(normalLocal, 'vStoneWay')).toVar(), p = at.div(TILE);
  const sharp = pow(abs(n), vec3(6)), w = sharp.div(dot(sharp, vec3(1))).toVar(), uv = [p.zy, p.xz.add(0.37), p.xy.add(0.71)];
  const photo = uv.map((u, k) => texture(photograph('rock.color', true), u).rgb.mul([w.x, w.y, w.z][k]!)).reduce((a, b) => a.add(b) as never).mul(2).toVar();
  // The same relief once more, three times as large, for the breaks of its faces.
  const s = uv.map((u) => texture(photograph('rock.normal', false), u).xy.mul(2).sub(1).mul(1.2).add(texture(photograph('rock.normal', false), u.mul(0.31).add(0.2)).xy.mul(2).sub(1).mul(1.5)));
  const bent = vec3(n.x, s[0]!.y.add(n.y), s[0]!.x.add(n.z)).mul(w.x).add(vec3(s[1]!.x.add(n.x), n.y, s[1]!.y.add(n.z)).mul(w.y)).add(vec3(s[2]!.x.add(n.x), s[2]!.y.add(n.y), n.z).mul(w.z)).toVar();
  const broad = mx_noise_float(at.mul(0.9)), crack = smoothstep(0.045, 0.008, abs(mx_noise_float(at.mul(vec3(0.5, 0.33, 0.5)).add(broad.mul(0.16)).add(3)))).mul(smoothstep(-0.3, 0.1, broad));
  // It lies where the stone holds it, thick or not at all, and a ledge of the photograph holds it too.
  const up = varying(normalWorldGeometry.y, 'vStoneUp'), lies = smoothstep(0.5, 0.62, up.add(bent.y.sub(n.y).mul(0.28)).add(broad.mul(0.16))).toVar();
  const rime = clamp(crack.mul(0.55).add(smoothstep(0.15, 0.6, broad.add(up.mul(0.5))).mul(0.3)), 0, 1).mul(lies.oneMinus());
  const stone = (materialColor as unknown as Node<'vec3'>).mul(photo.mul(photo).mul(0.75).add(photo.mul(0.4))).mul(crack.mul(-0.6).add(1)).mul(smoothstep(1.1, 0, bent.sub(n).length()).mul(0.75).add(0.4)); // a storm's light has no side, and only what lies deep is darker
  m.colorNode = mix(mix(stone, vec3(0.62, 0.7, 0.8), rime), vec3(0.86, 0.9, 0.96), lies);
  m.normalNode = transformNormalToView(normalize(mix(bent, n.add(vec3(mx_noise_float(positionWorld.mul(2.1)), 0, mx_noise_float(positionWorld.zxy.mul(2.1))).mul(0.16)), lies)));
  m.roughnessNode = mix(float(0.82), 0.66, lies);
  // And it is as thick as a hand: the stone swells under it.
  m.positionNode = positionGeometry.add(vec3(0, smoothstep(0.42, 0.8, normalWorldGeometry.y).mul(0.13), 0).div(modelScale));
  return m;
}

// KeepersStone.tsx: a low wall by the village's fire with the name of who keeps it cut in it, and the last fire in gold on top: gold lies in the letters and burns low when it is dark. It comes
// with the founder's pack (data/shop.ts), and every friend who visits reads it (store `keeper`).
import { useEffect, useMemo } from 'react';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { bumpMap, mix, mx_noise_float, normalLocal, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { useT } from '../i18n/i18n.ts';
import { nameText } from '../net/names.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { dice } from '../utils/dice.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { UI } from '../theme/tokens.ts';
import { PaintedTexture } from './paintedTexture.ts';
import { darkNow } from './mood.ts';

/** The square's paving (HubModels.tsx PAD_TOP). */
const FOOT_Y = HEARTH_Y + 1;
/** Between the lantern and the banner at the left of the fire, and it looks at the square's middle. */
const AT = { x: -4.55, z: -6.05 } as const, YAW = Math.atan2(0.2 - AT.x, 3.5 - AT.z);
/** A low wall, metres: how wide, how high at its sides and under the flame, how thick, and how deep it stands in the ground. */
const WIDE = 2.3, SIDE = 0.86, TOP = 1.02, THICK = 0.34, DEEP = 0.3, BEVEL = 0.035;
/** What its picture covers, metres from its foot, and how fine it is. */
const COVERS = { w: 2.4, h: 1.2 } as const, M = 480, W = COVERS.w * M, H = COVERS.h * M;

/** Its outline, with a step cut out of each corner as everything of the village's has, and a step up in the middle for the flame; `by` metres in from its edge, in the units of `x` and `y`. */
function outline(g: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo'>, by: number, x: (m: number) => number, y: (m: number) => number, foot: number) {
  const w = WIDE / 2 - by, top = SIDE - by, c = 0.1, mid = 0.42 - by;
  const half: [number, number][] = [[w, foot], [w, top - c], [w - c, top - c], [w - c, top], [mid, top], [mid, TOP - by]];
  g.moveTo(x(-w), y(foot));
  for (const [px, py] of [...half, ...half.slice(1).reverse().map(([a, b]) => [-a, b] as [number, number]), [-w, foot] as [number, number]]) g.lineTo(x(px), y(py));
}

/** Red: how high the stone stands. Green: where there is gold. Blue: how light the stone is. */
function carve(g: CanvasRenderingContext2D, name: string, line: string) {
  const roll = dice(11), mid = W / 2, font = (px: number) => { g.font = `600 ${px}px ${UI.type.family.display}`; };
  // The stone: broad stains, then the small marks of the chisel.
  g.fillStyle = 'rgb(168 0 150)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 80; i++) { const x = roll() * W, y = roll() * H, r = 60 + roll() * 190, s = g.createRadialGradient(x, y, 0, x, y, r), b = roll() < 0.5 ? 116 : 188; s.addColorStop(0, `rgba(${b + 16},0,${b},0.18)`); s.addColorStop(1, `rgba(${b},0,${b},0)`); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 3600; i++) { const x = roll() * W, y = roll() * H, l = 3 + roll() * 12, a = -0.6 + roll() * 0.5, d = roll() < 0.6; g.strokeStyle = d ? 'rgba(90,0,112,0.24)' : 'rgba(215,0,186,0.2)'; g.lineWidth = 0.8 + roll() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  /** Cut in: a dark wall on the one side, the light on the other, and gold on the floor. */
  const cut = (draw: () => void) => { for (const [dx, dy, c] of [[-2.5, -3, 'rgb(60 0 64)'], [2, 2.5, 'rgb(232 0 206)'], [0, 0, 'rgb(52 255 120)']] as const) { g.save(); g.translate(dx, dy); g.fillStyle = g.strokeStyle = c; draw(); g.restore(); } };
  for (const [by, w] of [[0.065, 6], [0.092, 2.2]] as const) cut(() => { g.lineWidth = w; g.beginPath(); outline(g, by, (m) => mid + m * M, (m) => H - m * M, 0.03 + by); g.stroke(); });
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let px = 236;
  for (; px > 60; px -= 4) { font(px); if (g.measureText(name).width < 900) break; }
  cut(() => { font(px); g.fillText(name, mid, 292 + px * 0.26); });
  cut(() => { font(60); g.fillText(line, mid, 462); });
  cut(() => { const w = (font(60), g.measureText(line).width / 2 + 26); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(mid + s * w, 442); g.quadraticCurveTo(mid + s * (w + 60), 435, mid + s * (w + 120), 442); g.quadraticCurveTo(mid + s * (w + 60), 449, mid + s * w, 442); g.fill(); } });
}

/** Nobody walks through it. */
function Solid() {
  const { world, rapier } = useRapier();
  useEffect(() => {
    const solid = world.createCollider(rapier.ColliderDesc.cuboid(WIDE / 2, TOP / 2, THICK / 2).setTranslation(AT.x, FOOT_Y + TOP / 2, AT.z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, YAW, 0))));
    return () => { if (world.getCollider(solid.handle)) world.removeCollider(solid, false); };
  }, [world, rapier]);
  return null;
}
export default function KeepersStone() {
  const keeper = useGameStore((s) => s.keeper), locale = useGameStore((s) => s.locale), t = useT();
  return keeper && <><Carved name={nameText(keeper.name, locale)} line={t('wall.keeper')} /><Solid /></>;
}

/** What is seen of it. `name` and `line` are in the words of whoever reads it. */
export function Carved({ name, line }: { name: string; line: string }) {
  const made = useMemo(() => {
    const shape = new THREE.Shape(), cut = new PaintedTexture(W, H), m = new MeshStandardNodeMaterial({ name: 'keepers stone' });
    outline(shape as never, BEVEL, (v) => v, (v) => v, -DEEP);
    const stone = new THREE.ExtrudeGeometry(shape, { depth: THICK - BEVEL * 2, bevelEnabled: true, bevelSize: BEVEL, bevelThickness: BEVEL, bevelSegments: 2 });
    stone.translate(0, 0, -THICK / 2 + BEVEL);
    cut.colorSpace = THREE.NoColorSpace; cut.anisotropy = 8;
    const p = positionLocal, face = smoothstep(0.7, 0.95, normalLocal.z), at = texture(cut, vec2(p.x.div(COVERS.w).add(0.5), p.y.div(COVERS.h))), gold = at.g.mul(face), night = uniform(0).onRenderUpdate(darkNow);
    // Moss creeps up from the ground and lies on its bow.
    const rough = mx_noise_float(p.mul(7)).mul(0.5).add(mx_noise_float(p.mul(23)).mul(0.3)), moss = smoothstep(0.1, 0.5, smoothstep(0.34, 0, p.y).add(smoothstep(0.55, 0.95, normalLocal.y).mul(0.7)).add(rough.mul(0.9)).sub(0.28)).mul(gold.oneMinus());
    const grey = vec3(0.36, 0.335, 0.29).mul(mix(rough.mul(0.5).add(0.9), at.b.mul(1.9).add(0.12), face));
    m.colorNode = mix(mix(grey, vec3(0.085, 0.13, 0.03).mul(rough.add(1.25)), moss.mul(0.85)), vec3(1, 0.66, 0.22), gold);
    m.roughnessNode = mix(0.95, 0.34, gold);
    m.metalnessNode = gold.mul(0.8);
    m.normalNode = bumpMap(at, uniform(2.2));
    m.emissiveNode = vec3(1, 0.52, 0.15).mul(gold).mul(night.mul(1.08).add(0.26));
    // The last fire over it: three tongues of gold, which burn by night as the letters do.
    const tongue = (x: number, k: number, lean: number) => { const f = new THREE.Shape(), q = k * 0.0042; f.moveTo(-15 * q, 0); f.bezierCurveTo(-32 * q, 26 * q, (-14 + lean) * q, 44 * q, lean * q, 92 * q); f.bezierCurveTo((6 + lean) * q, 56 * q, 33 * q, 30 * q, 15 * q, 0); f.closePath(); const g = new THREE.ExtrudeGeometry(f, { depth: 0.035 * k, bevelEnabled: true, bevelSize: 0.014, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 9 }); g.translate(x, TOP - 0.01, -0.0175 * k); return g; };
    const flame = mergeGeometries([tongue(0, 1, 5), tongue(-0.15, 0.6, -9), tongue(0.155, 0.66, 10)])!, gold3 = new MeshStandardNodeMaterial({ name: 'keepers flame', metalness: 0.85, roughness: 0.3 });
    gold3.colorNode = vec3(1, 0.66, 0.22);
    gold3.emissiveNode = mix(vec3(1, 0.62, 0.2), vec3(1, 0.3, 0.06), smoothstep(TOP, TOP + 0.36, p.y)).mul(night.mul(1.3).add(0.25));
    return { cut, stone, m, flame, gold3 };
  }, []);
  useEffect(() => () => { made.cut.dispose(); made.stone.dispose(); made.m.dispose(); made.flame.dispose(); made.gold3.dispose(); }, [made]);
  useEffect(() => {
    let here = true;
    const draw = () => { const { ctx } = made.cut; if (here && ctx) { carve(ctx, name, line); made.cut.take(); } };
    draw();
    void document.fonts?.load?.(`600 60px ${UI.type.family.display}`, name + line).then(draw, () => { /* in the face that is there */ });
    return () => { here = false; };
  }, [made, name, line]);
  return (
    <group name="keepers-stone" position={[AT.x, FOOT_Y, AT.z]} rotation-y={YAW}>
      <mesh geometry={made.stone} material={made.m} castShadow receiveShadow />
      <mesh geometry={made.flame} material={made.gold3} castShadow />
    </group>
  );
}

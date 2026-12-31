// TraitLook.tsx: what a trait or a mark (game/traits.ts) looks like on whoever has it, read from across a fight: a gate of black iron before the one that
// spells break on, a mane of burning quills on the one that leaps, a great pale blade before the one in plate, its runes alight while it is closed,
// a green seed in a cage of roots over a mender, and round a marked one a ring of light in its own colour. The things are the forge's (rankGear.ts TRAIT).
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, color, float, fract, smoothstep, uniform, uv } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ally, Mob } from '../ecs/entity.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { AFFIX_TINT, plateOpen, type Affix, type Trait } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';
import { TRAIT, useGear, type Gear, type TraitThing } from './rankGear.ts';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
type Things = Gear<TraitThing>;

/** Its mane, from the neck to the tail: how far along its length, and how tall, metres. */
const QUILLS = [[0.34, 0.34], [0.24, 0.52], [0.13, 0.66], [0.02, 0.7], [-0.09, 0.62], [-0.2, 0.52], [-0.31, 0.4], [-0.41, 0.28]] as const;
const manes = new WeakMap<Things, Map<number, THREE.BufferGeometry>>();
/** Two rows of quills down a back `long` metres long, standing apart and leaning to the tail; made once a length. */
function maneOf(things: Things, long: number) {
  let of = manes.get(things);
  if (!of) manes.set(things, (of = new Map()));
  let g = of.get(long);
  if (!g) {
    of.set(long, (g = mergeGeometries(QUILLS.flatMap(([z, tall], i) => [-1, 1].map((side) => things.shapes.quill.clone().applyMatrix4(
      _m.compose(_p.set(side * 0.055, 0, (z + side * 0.025) * long), _q.setFromEuler(_e.set(-0.55 - i * 0.05, side > 0 ? 0.2 : Math.PI - 0.2, -side * 0.24, 'ZXY')), _s.setScalar(tall / 0.3)),
    ))))));
  }
  return g;
}

const dull = new WeakMap<Things, THREE.Material>();
/** The blade once it has struck: its light is out until it is up again. */
function spent(things: Things) {
  let m = dull.get(things);
  if (!m) { const it = things.material.clone(); it.emissiveIntensity = 0; it.color.set('#6E747E'); dull.set(things, (m = it)); }
  return m;
}

const turned = uniform(0).onRenderUpdate(() => (worldNow() / 1000) % 1000) as unknown as Node<'float'>;
const rings = new Map<Affix, MeshBasicNodeMaterial>();
/** A curtain of light that stands up out of the grass in strokes, bright at its foot and gone at its top. */
function ringOf(affix: Affix) {
  let m = rings.get(affix);
  if (!m) {
    m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const round = uv().x, up = uv().y, stroke = (n: number, speed: number, wide: number) => smoothstep(wide, wide * 0.35, abs(fract(round.mul(n).add(turned.mul(speed))).sub(0.5)));
    const high = stroke(9, 0.35, 0.34).mul(0.75).add(stroke(23, -0.6, 0.3).mul(0.4)), foot = smoothstep(0.09, 0.0, up);
    m.colorNode = color(AFFIX_TINT[affix]).mul(1.7);
    m.opacityNode = high.mul(float(1).sub(up).pow(2.2)).mul(0.75).add(foot);
    m.name = 'marked-ring';
    rings.set(affix, m);
  }
  return m;
}
let _ring: THREE.BufferGeometry | null = null;
const ringShape = () => { if (!_ring) { _ring = new THREE.CylinderGeometry(0.98, 0.9, 1, 48, 1, true); _ring.translate(0, 0.5, 0); } return _ring; };
const TURN: Readonly<Record<Affix, number>> = { quick: 5.5, thorns: 0.6, split: 1.6, storm: 3 };

function Worn({ entity, trait, things, h, d }: { entity: Mob | Ally; trait: Trait; things: Things; h: number; d: number }) {
  const { shapes, material } = things, mane = useMemo(() => (trait === 'pounce' ? maneOf(things, d) : null), [things, trait, d]);
  const move = useRef<THREE.Group>(null), white = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const g = move.current, now = worldNow();
    if (!g) return;
    g.visible = entity.trait === trait; // a shield that broke is gone, and nothing draws the body anew for it
    if (trait === 'plate' && white.current) {
      const open = plateOpen(entity, now), up = (entity.windupUntil ?? 0) > now;
      white.current.material = open ? spent(things) : material;
      // Before its chest while it is closed, over its head as it draws back, its point in the ground once it has struck.
      const turn = open ? 2.35 : up ? -0.7 : 0.05;
      g.rotation.x += (turn - g.rotation.x) * 0.22;
    } else if (trait === 'mend') { g.position.y = h + 0.5 + Math.sin(now * 0.003) * 0.08; g.rotation.y = now * 0.001; } else if (trait === 'ward') {
      // It draws the gate aside to strike, so that its own blow is seen as it comes.
      const aside = (entity.windupUntil ?? 0) > now ? 1 : 0;
      g.rotation.y += (aside * -0.95 - g.rotation.y) * 0.2;
      g.position.set(g.rotation.y * 0.55, h * 0.56 + Math.sin(now * 0.002) * 0.03, g.position.z); g.rotation.z = Math.sin(now * 0.0013) * 0.035;
    } else if (trait === 'pounce') {
      // Its mane stands up as it gathers to leap.
      const up = (entity.windupUntil ?? 0) > now ? 1.7 : 1 + Math.sin(now * 0.011) * 0.12;
      g.scale.y += (up - g.scale.y) * 0.3;
    }
  });
  switch (trait) {
    case 'ward': return <group ref={move} position={[0, h * 0.56, d + 0.22]}><mesh geometry={shapes.ward} material={material} scale={h * 1.95} rotation={[-0.06, 0, 0]} castShadow receiveShadow /></group>;
    case 'pounce': return <group ref={move} position={[0, entity.type === 'spider' ? 0.66 : 0.9, 0]}><mesh geometry={mane!} material={material} /></group>;
    // Held across its body, from the hip to over its shoulder.
    case 'plate': return <group ref={move} position={[-0.12, h * 0.5, d + 0.16]}><mesh ref={white} geometry={shapes.sword} material={material} scale={h * 1.35} rotation={[0, 0, -0.42]} castShadow receiveShadow /></group>;
    case 'mend': return <group ref={move} position={[0, h + 0.5, 0]}><mesh geometry={shapes.seed} material={material} scale={2} /></group>;
  }
}

/** What `entity` wears of its trait and its mark, drawn at its feet's own height. */
export function TraitLook({ entity }: { entity: Mob | Ally }) {
  const ring = useRef<THREE.Mesh>(null), all = useRef<THREE.Group>(null);
  const [w, h, d] = entity.bodySize || MOB_TYPES[entity.type]?.bodySize || [0.8, 1.6, 0.5];
  const { trait, affix } = entity, things = useGear(TRAIT, !!trait);
  useFrame(() => {
    if (all.current) all.current.visible = !entity.dyingUntil;
    if (!ring.current || !affix) return;
    const now = worldNow();
    ring.current.rotation.y = now * 0.001 * TURN[affix];
    const wide = 0.9 + Math.max(w, d) * 0.55;
    ring.current.scale.set(wide, 0.62 + Math.sin(now * 0.006) * 0.08, wide);
  });
  const up = h > 1.2 ? h * 0.92 : h;
  return (
    <group ref={all} name="trait">
      {affix && <mesh ref={ring} geometry={ringShape()} material={ringOf(affix)} position={[0, -0.42, 0]} />}
      {trait && things && <group position={[0, -0.45, 0]}><Worn entity={entity} trait={trait} things={things} h={up} d={d} /></group>}
    </group>
  );
}

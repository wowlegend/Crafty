// TraitLook.tsx: what a trait or a mark (game/traits.ts) looks like on whoever has it, read from across a fight: a pale shield before the one that spells
// break on, two coals and a raised crest on the one that leaps, a great white blade over the one in plate while it is closed, a green light over a mender,
// and round a marked one a ring in its own colour. Every shape and stuff is made once and shared.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { AFFIX_TINT, plateOpen, type Affix, type Trait } from '../game/traits.ts';
import { worldNow } from '../game/worldClock.ts';

const once = <T,>(make: () => T) => { let made: T | null = null; return () => (made ??= make()); };
const glow = (color: string, opacity: number, solid = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending });
/** A piece of a drum, bowed toward whoever it faces. */
const shieldShape = once(() => new THREE.CylinderGeometry(0.98, 0.86, 1.62, 14, 1, true, -0.92, 1.84));
const rimShape = once(() => { const g = new THREE.TorusGeometry(0.94, 0.035, 6, 22, 1.84); g.rotateX(-Math.PI / 2); g.rotateY(-Math.PI / 2 + 0.92); return g; });
const ringShape = once(() => { const g = new THREE.RingGeometry(0.74, 0.98, 40); g.rotateX(-Math.PI / 2); return g; });
const coal = once(() => new THREE.OctahedronGeometry(0.085));
const spine = once(() => new THREE.ConeGeometry(0.07, 0.5, 5));
const blade = once(() => { const g = new THREE.BoxGeometry(0.05, 1.7, 0.3); g.translate(0, 0.85, 0); return g; });
const orb = once(() => new THREE.IcosahedronGeometry(0.17, 1));
const halo = once(() => new THREE.TorusGeometry(0.34, 0.025, 6, 26));
const stuff = {
  shield: once(() => glow('#7FE8FF', 0.34)), rim: once(() => glow('#D8FBFF', 0.95)),
  coal: once(() => glow('#FF7A2E', 1, true)), spine: once(() => glow('#FF9A4A', 0.85, true)),
  blade: once(() => glow('#FFF4DC', 0.95, true)), spent: once(() => glow('#5A5F68', 0.6, true)),
  mend: once(() => glow('#6CFFB4', 0.95)),
  ring: { quick: once(() => glow(AFFIX_TINT.quick, 0.8)), thorns: once(() => glow(AFFIX_TINT.thorns, 0.8)), split: once(() => glow(AFFIX_TINT.split, 0.8)), storm: once(() => glow(AFFIX_TINT.storm, 0.8)) } satisfies Record<Affix, () => THREE.Material>,
};
const TURN: Readonly<Record<Affix, number>> = { quick: 5.5, thorns: 0.6, split: 1.6, storm: 3 };

const SPINES = [[-0.16, 0.9], [0, 1.05], [0.16, 0.9]] as const;

function Worn({ entity, trait, w, h, d }: { entity: Mob | Ally; trait: Trait; w: number; h: number; d: number }) {
  const move = useRef<THREE.Group>(null), white = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const g = move.current, now = worldNow();
    if (!g) return;
    if (trait === 'plate' && white.current) {
      const open = plateOpen(entity, now), up = (entity.windupUntil ?? 0) > now;
      white.current.material = open ? stuff.spent() : stuff.blade();
      // Over its head as it draws back, before its feet once it has struck.
      const want = open ? 1.9 : up ? -0.5 : 0.18;
      g.rotation.x += (want - g.rotation.x) * 0.22;
    } else if (trait === 'mend') { g.position.y = h + 0.95 + Math.sin(now * 0.003) * 0.08; g.rotation.y = now * 0.002; } else if (trait === 'ward') g.scale.setScalar(1 + Math.sin(now * 0.004) * 0.018);
  });
  switch (trait) {
    case 'ward': return (
      <group ref={move} position={[0, h * 0.5, 0.12]}>
        <mesh geometry={shieldShape()} material={stuff.shield()} />
        <mesh geometry={rimShape()} material={stuff.rim()} position={[0, 0.81, 0]} />
        <mesh geometry={rimShape()} material={stuff.rim()} position={[0, -0.81, 0]} scale={[0.88, 1, 0.88]} />
      </group>
    );
    case 'pounce': return (
      <group ref={move} position={[0, 0, 0]}>
        {SPINES.map(([x, tall], i) => <mesh key={i} geometry={spine()} material={stuff.spine()} position={[x * w, h * 0.95 + 0.1, -d * 0.1 - Math.abs(x)]} rotation={[-0.55, 0, -x * 1.4]} scale={[1, tall, 1]} />)}
        {[-1, 1].map((s) => <mesh key={s} geometry={coal()} material={stuff.coal()} position={[s * 0.15, h * 0.72 + 0.12, d * 0.58]} />)}
      </group>
    );
    case 'plate': return (
      <group ref={move} position={[w * 0.62, h * 0.55, 0.15]}>
        <mesh ref={white} geometry={blade()} material={stuff.blade()} />
      </group>
    );
    case 'mend': return (
      <group ref={move} position={[0, h + 0.95, 0]}>
        <mesh geometry={orb()} material={stuff.mend()} />
        <mesh geometry={halo()} material={stuff.mend()} rotation={[1.2, 0, 0]} />
      </group>
    );
  }
}

/** What `entity` wears of its trait and its mark, drawn at its feet's own height. */
export function TraitLook({ entity }: { entity: Mob | Ally }) {
  const ring = useRef<THREE.Mesh>(null), all = useRef<THREE.Group>(null);
  const [w, h, d] = entity.bodySize || MOB_TYPES[entity.type]?.bodySize || [0.8, 1.6, 0.5];
  const { trait, affix } = entity;
  useFrame(() => {
    if (all.current) all.current.visible = !entity.dyingUntil;
    if (!ring.current || !affix) return;
    const now = worldNow();
    ring.current.rotation.y = now * 0.001 * TURN[affix];
    ring.current.scale.setScalar((0.9 + Math.max(w, d) * 0.55) * (1 + Math.sin(now * 0.006) * 0.06));
  });
  const up = h > 1.2 ? h * 0.92 : h;
  return (
    <group ref={all} name="trait">
      {affix && <mesh ref={ring} geometry={ringShape()} material={stuff.ring[affix]()} position={[0, -0.42, 0]} />}
      {trait && <group position={[0, -0.45, 0]}><Worn entity={entity} trait={trait} w={w} h={up} d={d} /></group>}
    </group>
  );
}

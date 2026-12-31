// TraitLook.tsx: what a trait or a mark (game/traits.ts) looks like on whoever has it, read from across a fight: a pale round shield before the one that
// spells break on, a mane of fire on the one that leaps, a great white blade before the one in plate while it is closed, a green light over a mender,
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
const steel = (color: string, emissive: string) => new THREE.MeshStandardMaterial({ color, emissive, metalness: 0.35, roughness: 0.32 });
/** A piece of a ball before whoever carries it, and the net it is woven of: round from every side, where a wall would be a pane. */
const ward = (across: number, up: number) => new THREE.SphereGeometry(1, across, up, Math.PI * 0.5 - 0.95, 1.9, 0.62, 1.75);
const shieldShape = once(() => ward(16, 12));
const netShape = once(() => { const net = ward(6, 5), g = new THREE.EdgesGeometry(net, 1); net.dispose(); return g; });
const ringShape = once(() => { const g = new THREE.RingGeometry(0.74, 0.98, 40); g.rotateX(-Math.PI / 2); return g; });
const spine = once(() => { const g = new THREE.ConeGeometry(0.11, 0.55, 4); g.translate(0, 0.2, 0); return g; });
/** A blade as tall as whoever holds it, its point up, with its guard and its grip in one piece. */
const blade = once(() => {
  const s = new THREE.Shape(([[-0.05, -0.42], [0.05, -0.42], [0.05, -0.06], [0.26, -0.06], [0.26, 0.04], [0.11, 0.05], [0.15, 1.02], [0, 1.36], [-0.15, 1.02], [-0.11, 0.05], [-0.26, 0.04], [-0.26, -0.06], [-0.05, -0.06]] as const).map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.035, bevelSegments: 1 });
});
const orb = once(() => new THREE.IcosahedronGeometry(0.17, 1));
const halo = once(() => new THREE.TorusGeometry(0.34, 0.025, 6, 26));
const stuff = {
  shield: once(() => glow('#4FC9FF', 0.3, true)), net: once(() => new THREE.LineBasicMaterial({ color: '#E4FCFF', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })),
  spine: once(() => glow('#FF6A1E', 0.95, true)),
  blade: once(() => steel('#F2F4F6', '#4A4F58')), spent: once(() => steel('#5D626B', '#000000')),
  mend: once(() => glow('#6CFFB4', 0.95)),
  ring: { quick: once(() => glow(AFFIX_TINT.quick, 0.8)), thorns: once(() => glow(AFFIX_TINT.thorns, 0.8)), split: once(() => glow(AFFIX_TINT.split, 0.8)), storm: once(() => glow(AFFIX_TINT.storm, 0.8)) } satisfies Record<Affix, () => THREE.Material>,
};
const TURN: Readonly<Record<Affix, number>> = { quick: 5.5, thorns: 0.6, split: 1.6, storm: 3 };

/** Its mane, from the neck to the tail: how far along its length, and how tall. */
const SPINES = [[0.3, 1.1], [0.12, 1.3], [-0.06, 1.15], [-0.24, 0.9], [-0.4, 0.65]] as const;

function Worn({ entity, trait, h, d }: { entity: Mob | Ally; trait: Trait; h: number; d: number }) {
  const move = useRef<THREE.Group>(null), white = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const g = move.current, now = worldNow();
    if (!g) return;
    g.visible = entity.trait === trait; // a shield that broke is gone, and nothing draws the body anew for it
    if (trait === 'plate' && white.current) {
      const open = plateOpen(entity, now), up = (entity.windupUntil ?? 0) > now;
      white.current.material = open ? stuff.spent() : stuff.blade();
      // Before its chest while it is closed, over its head as it draws back, its point in the ground once it has struck.
      const turn = open ? 2.35 : up ? -0.7 : 0.05;
      g.rotation.x += (turn - g.rotation.x) * 0.22;
    } else if (trait === 'mend') { g.position.y = h + 0.35 + Math.sin(now * 0.003) * 0.08; g.rotation.y = now * 0.002; } else if (trait === 'ward') g.scale.setScalar(1 + Math.sin(now * 0.004) * 0.018); else if (trait === 'pounce') {
      // Its mane stands up as it gathers to leap.
      const up = (entity.windupUntil ?? 0) > now ? 1.7 : 1 + Math.sin(now * 0.011) * 0.12;
      g.scale.y += (up - g.scale.y) * 0.3;
    }
  });
  switch (trait) {
    case 'ward': return (
      <group ref={move} position={[0, h * 0.62, 0.1]}>
        <mesh geometry={shieldShape()} material={stuff.shield()} />
        <lineSegments geometry={netShape()} material={stuff.net()} />
      </group>
    );
    case 'pounce': return (
      <group ref={move} position={[0, entity.type === 'spider' ? 0.72 : 0.98, 0]}>
        {SPINES.map(([z, tall], i) => <mesh key={i} geometry={spine()} material={stuff.spine()} position={[0, 0, z * d]} rotation={[-0.6, 0, 0]} scale={tall} />)}
      </group>
    );
    case 'plate': return (
      <group ref={move} position={[0, h * 0.6, d + 0.12]}>
        <mesh ref={white} geometry={blade()} material={stuff.blade()} />
      </group>
    );
    case 'mend': return (
      <group ref={move} position={[0, h + 0.35, 0]}>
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
      {trait && <group position={[0, -0.45, 0]}><Worn entity={entity} trait={trait} h={up} d={d} /></group>}
    </group>
  );
}

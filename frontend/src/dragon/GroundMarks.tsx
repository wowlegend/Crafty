// GroundMarks.tsx: the ground a windup will land on, marked (marks.ts): one mesh a shape, always mounted and shown one at a time, as the dragon
// does one thing at a time. In world space, so a mark lies where the move lands and not where the dragon turns.
import type { BufferGeometry, Group, Mesh } from 'three';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { bossCombat } from '../game/bossCombat.ts';
import { dashUnderWay } from '../game/dragonMoves.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { UI } from '../theme/tokens.ts';
import { LANDED_Y } from './flight.ts';
import { lavaLook, rockLook, rockShape, trailLook, trailShape } from '../render/molten.ts';
import { markLook } from './markLook.ts';
import { makeWarmUp } from '../render/warmUp.ts';
import { DECAL_GEOMETRY, DECAL_LIFT, LANE, decalOpacity, placeDecal, type Decal } from './marks.ts';
import { finite, type Frame, type Glow, type Self } from './self.ts';

/** The tells' red: the HUD's danger token, so a mark on the ground and the boss bar speak one colour. */
export const MARK_COLOR = UI.color.danger;

/** Shows `mark` until world ms `until`, or nothing. */
export function showMark(d: Self, mark: Decal | null, until = 0, windupMs = 0) {
  const cur = d.shown;
  if (cur.mesh) cur.mesh.visible = false;
  cur.pose = null;
  const mesh = (mark && d.marks[mark.shape]) || null;
  cur.mesh = mesh; cur.shape = mark?.shape ?? null; cur.until = until; cur.windupMs = windupMs;
  if (!mesh || !mark) return;
  const groundAt = useGameStore.getState().getMobGroundLevel, ground = groundAt?.(mark.x, mark.z);
  placeDecal(mesh, mark, (finite(ground) ? ground : (d.at.current?.[1] ?? 0) - LANDED_Y) + DECAL_LIFT, groundAt);
  mesh.visible = true;
}

/** It brightens as its windup closes, and goes when the move resolves or a perfect dodge cancels it. */
export function stepMark(d: Self, { now }: Frame) {
  const { mesh, until, windupMs } = d.shown;
  if (!mesh) return;
  if (!bossCombat.move || now >= until) showMark(d, null);
  else if (dashUnderWay(bossCombat, now)) mesh.material.opacity = 0.3;
  else mesh.material.opacity = decalOpacity(now, until, windupMs);
}

/** A plane drawn from its near end rather than its middle, once. */
function fromItsEnd(g: BufferGeometry) {
  if (g.userData.fromEnd) return;
  g.userData.fromEnd = true;
  g.translate(0.5, 0, 0);
}

const SHAPES = Object.keys(DECAL_GEOMETRY) as Decal['shape'][];
const lookOf = (shape: Decal['shape']) => shape === 'ring' || shape === 'disc' ? markLook(shape) : shape === 'lane' ? markLook('lane', LANE / 2) : markLook('sector', DECAL_GEOMETRY[shape][5] / 2);

export function GroundMarks({ d }: { d: Self }) {
  const looks = useMemo(() => SHAPES.map((shape) => { const m = lookOf(shape); m.color.set(MARK_COLOR); m.opacity = 0; return m; }), []);
  useEffect(() => () => { for (const m of looks) m.dispose(); }, [looks]);
  const first = useRef<Group>(null), warm = useMemo(() => makeWarmUp(), []);
  useFrame(() => { if (first.current) first.current.visible = warm(); });
  return <>
    {/* Too small to see, until their programs are built: a first mark, and a first rock, that is not drawn is a blow out of nowhere. */}
    <group ref={first} position={d.at.current ?? undefined} scale={1e-4}>
      {[...looks, lavaLook(), rockLook(), trailLook()].map((m, i) => <mesh key={i} args={[m === rockLook() ? rockShape() : m === trailLook() ? trailShape() : undefined, m]} frustumCulled={false}>{m !== rockLook() && m !== trailLook() && <ringGeometry args={DECAL_GEOMETRY.disc} />}</mesh>)}
    </group>
    {SHAPES.map((shape, i) => (
      <mesh key={shape} ref={(el: Mesh | null) => { d.marks[shape] = el as Glow | null; }} material={looks[i]} visible={false} renderOrder={2}>
        {shape === 'lane' ? <planeGeometry args={DECAL_GEOMETRY.lane} onUpdate={fromItsEnd} /> : <ringGeometry args={DECAL_GEOMETRY[shape]} />}
      </mesh>
    ))}
  </>;
}

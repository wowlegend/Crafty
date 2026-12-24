// GroundMarks.tsx: the ground a windup will land on, marked (marks.ts): one mesh a shape, always mounted and shown one at a time, as the dragon
// does one thing at a time. In world space, so a mark lies where the move lands and not where the dragon turns.
import type { BufferGeometry } from 'three';
import { DoubleSide } from 'three';
import { bossCombat } from '../game/bossCombat.ts';
import { dashUnderWay } from '../game/dragonMoves.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { UI } from '../theme/tokens.ts';
import { LANDED_Y } from './flight.ts';
import { DECAL_GEOMETRY, DECAL_LIFT, decalOpacity, placeDecal, type Decal } from './marks.ts';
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

export const GroundMarks = ({ d }: { d: Self }) => (Object.keys(DECAL_GEOMETRY) as Decal['shape'][]).map((shape) => (
  <mesh key={shape} ref={(el: Glow | null) => { d.marks[shape] = el; }} visible={false} renderOrder={2}>
    {shape === 'lane' ? <planeGeometry args={DECAL_GEOMETRY.lane} onUpdate={fromItsEnd} /> : <ringGeometry args={DECAL_GEOMETRY[shape]} />}
    <meshBasicMaterial color={MARK_COLOR} transparent opacity={0} depthWrite={false} toneMapped={false} side={DoubleSide} />
  </mesh>
));

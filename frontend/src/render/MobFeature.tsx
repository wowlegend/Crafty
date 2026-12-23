// MobFeature.tsx: one feature box of a box mob (game/mobFeatures.js), or a crystal in its place where its rank's look says
// so (night/eliteLook.js). An authored body wears its rank by render/RankWear.tsx.
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial.jsx';
import { OUTLINE } from './characterStyle.js';
import { featureColor } from '../game/mobFeatures.js';
import { crestGlow } from '../night/eliteLook.js';
import type { Triple } from '../types/place.ts';

export interface Feature { pos: Triple; box: Triple; rot?: Triple; tone?: string; elite?: boolean; shard?: boolean; on?: string }

/** `coat` is the body's colour. What a rank adds casts no shadow: each piece is small, and would add a draw to the map. */
export function MobFeature({ f, coat, outline }: { f: Feature; coat: string; outline: boolean }) {
  return (
    <mesh castShadow={!f.elite} receiveShadow position={f.pos} rotation={f.rot ?? [0, 0, 0]} scale={f.shard ? f.box : 1}>
      {f.shard ? <octahedronGeometry args={[0.5, 0]} /> : <boxGeometry args={[...f.box]} />}
      <MobToonMaterial color={featureColor(f.tone, coat)} emissive={crestGlow(f.tone)} emissiveIntensity={f.shard ? 0.35 : 0.6} />
      {outline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
    </mesh>
  );
}

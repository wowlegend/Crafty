// spoilsViews.tsx: how a lord's crate looks (spoils.ts): tumbling out, squashing as it lands, then rattling in a red-gold beam until it is
// walked over. Every pose is read off its own age, which runs on the world's clock.
import { memo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { LootDrop } from '../ecs/entity.ts';
import { CrateModel } from '../render/CrateModel.tsx';

const CRATE_SCALE = 1.2; // the crate stands clear of the tall grass
const MIDDLE = 0.35 * CRATE_SCALE;
const POP_S = 1.05; // about how long it is in the air: it lands as it comes upright
const LAND_S = 0.32;
const RATTLE_EVERY_S = 2.4, RATTLE_S = 0.4;

export const CrateDropRender = memo(({ entity }: { entity: LootDrop }) => {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null);
  useFrame(() => {
    const b = body.current;
    if (!root.current || !b) return;
    root.current.position.copy(entity.position);
    root.current.scale.setScalar(entity.age > 0 ? Math.min(1, 0.3 + entity.age * 3) : 0.001); // it comes out of something smaller
    const since = entity.landedAt === undefined ? -1 : entity.age - entity.landedAt;
    b.position.set(0, 0, 0);
    b.scale.setScalar(CRATE_SCALE);
    if (since < 0) {
      const k = Math.min(1, entity.age / POP_S), turn = (1 - (1 - k) ** 1.7) * Math.PI * 2;
      // It turns about its middle, not its foot.
      b.rotation.set(turn, 0, 0);
      b.position.set(0, MIDDLE - Math.cos(turn) * MIDDLE, -Math.sin(turn) * MIDDLE);
    } else {
      const squash = since < LAND_S ? Math.sin((since / LAND_S) * Math.PI) * 0.26 * (1 - since / LAND_S) : 0;
      b.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6).multiplyScalar(CRATE_SCALE);
      const into = since % RATTLE_EVERY_S - (RATTLE_EVERY_S - RATTLE_S);
      const shake = into > 0 ? Math.sin((into / RATTLE_S) * Math.PI) : 0;
      b.rotation.set(0, 0, Math.sin(since * 46) * 0.055 * shake);
      b.position.y = Math.abs(Math.sin(since * 23)) * 0.045 * shake;
    }
  });
  return (
    <group ref={root}>
      <group rotation={[0, (entity.spin ?? 0) + Math.PI, 0]}><group ref={body} scale={CRATE_SCALE}><CrateModel made={entity.made} /></group></group>
    </group>
  );
});

// MobStrikes.tsx: what the monsters send at the player from where they stand, arrows and hazards, in a chunk of their own:
// the first of either is minutes from the title, so the page does not wait for it (SimplifiedNPCSystem.jsx mounts it).
import { EnemyProjectileSystemInWorld } from './EnemyProjectileSystem.tsx';
import { MobHazardSystemInWorld } from './MobHazardSystem.tsx';

export default function MobStrikes() {
  return (
    <>
      <EnemyProjectileSystemInWorld />
      <MobHazardSystemInWorld />
    </>
  );
}

import { useFrame, useThree } from '@react-three/fiber';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { playerPoint } from '../game/playerPoint.ts';
import { ecs, xpOrbsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { PICKUP_LIFETIME_S, cutXPOrbs, stepCoin, stepXPOrb } from '../game/xpOrbStepper.ts';
import { worldDelta } from '../game/worldClock.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';

/** Moves the wisps and the coins (game/xpOrbStepper.ts) and pays the player for each that comes in. */
export const XPOrbSystem = () => {
  const { camera } = useThree();
  const { playWisp, playCoin } = useGameSounds();

  useFrame((_state, frameDelta) => {
    const delta = worldDelta(frameDelta); // they hang through a hitstop
    if (!camera || xpOrbsQuery.entities.length === 0) return;
    const store = useGameStore.getState();
    const playerPos = playerPoint(camera.position); // the body's eye: a form's camera is behind it
    // What one kill left came out of it over half a second: the first of it to be given up on takes the rest along, and is told in one line.
    const life = xpOrbsQuery.entities.some((o) => o.age + delta >= PICKUP_LIFETIME_S) ? PICKUP_LIFETIME_S - 2 : PICKUP_LIFETIME_S;
    const ctx = { playerPos, life, groundYAt: (x: number, z: number, y: number) => floorUnderPoint(store.getMobFloor, store.getMobGroundLevel, x, z, y) };

    const cut = cutXPOrbs(xpOrbsQuery.entities, playerPos);
    // What was banked where the player is not is granted once and told once, so a return trip past a pile is one line, not one for each.
    let bankedXP = 0, bankedCoins = 0;
    for (const o of [...xpOrbsQuery.entities]) {
      const over = cut?.get(o), step = over || (o.coin ? stepCoin : stepXPOrb)(o, delta, ctx);
      if (step.landed) store.playSpatialSound?.('coin', [o.position.x, o.position.y, o.position.z], 0.86, 12);
      if (!step.collected) continue;
      if (step.expired) { if (o.coin) bankedCoins += o.amount; else bankedXP += o.amount; } else if (o.coin) { store.addCoins(o.amount); playCoin(); } else {
        GameMethods.grantXP?.(o.amount);
        if (!over) GameMethods.spawnWispPop?.(o.position);
        playWisp();
      }
      ecs.remove(o);
    }
    if (bankedCoins > 0) {
      store.addCoins(bankedCoins);
      store.addNotification?.('notice.coins', 'loot', { vars: { n: bankedCoins }, each: true });
    }
    if (bankedXP > 0) {
      GameMethods.grantXP?.(bankedXP);
      store.addNotification?.('notice.xp', 'loot', { vars: { n: bankedXP }, each: true });
    }
  });

  return null;
};

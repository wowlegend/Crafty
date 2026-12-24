import { useFrame, useThree } from '@react-three/fiber';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { playerPoint } from '../game/playerPoint.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { stepLootDrop, cutLootDrops } from '../game/xpOrbStepper.ts';
import type { ItemName } from '../data/items.ts';
import { relicByName } from '../game/relics.ts';
import { lookOfItem } from '../drops/look.ts';
import { landVoice } from '../drops/strikes.ts';
import { lootDropsQuery } from '../ecs/world.ts';
import { worldDelta } from '../game/worldClock.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';

/** Moves the drops (game/xpOrbStepper.ts) and puts each in the bag as it comes in, or as it is left behind. */
export const LootSystem = () => {
  const { camera } = useThree();
  const { playPickup } = useGameSounds();

  useFrame((_state, frameDelta) => {
    const delta = worldDelta(frameDelta); // loot hangs through a hitstop
    if (!camera) return;
    if (lootDropsQuery.entities.length === 0) return;
    const store = useGameStore.getState();
    const playerPos = playerPoint(camera.position); // the body's eye: a form's camera is behind it
    const groundYAt = (x: number, z: number, y: number) => floorUnderPoint(store.getMobFloor, store.getMobGroundLevel, x, z, y);
    // The lodge's hall is open to monsters and shut to a player (render/villageGeometry.ts HALL_M): the houses' own shapes are asked too.
    const wallAt = (x: number, z: number, y: number) => store.getMobFloor?.(x, z, y, 0, 0) === Infinity || (GameMethods.wallBetween?.({ x, y, z }, { x, y: y + 0.1, z }) ?? null) !== null;

    // The pool's bound: past it the drops out of reach are banked at once and any the player is standing in are collected in
    // hand (see the stepper's cutLootDrops).
    const cut = cutLootDrops(lootDropsQuery.entities, playerPos);
    let banked = 0, bankedXP = 0, bankedItem: ItemName | null = null;
    for (const entity of [...lootDropsQuery.entities]) {
      const step = (cut && cut.get(entity)) || (entity.step ?? stepLootDrop)(entity, delta, {
        playerPos,
        groundYAt, // the floor of the air gap the drop is in, not the column top (R7.9)
        wallAt,
      });
      if (step.landed) { if (entity.landed) entity.landed(entity, playerPos); else landVoice(entity); }
      if (step.collected) {
        // A drop with its own welcome (a lord's crate, night/spoils.ts) puts itself in the bag.
        if (entity.taken) {
          entity.taken(entity, !step.expired);
          if (!step.expired) playPickup();
          ecs.remove(entity);
          continue;
        }
        // A relic goes where it does the most: on, into its own next tier, or in the bag (arms/relicPowers.ts).
        if (relicByName(entity.item) && GameMethods.takeRelic?.(entity.item)) {
          playPickup();
          GameMethods.spawnLootPop?.(entity.position, lookOfItem(entity.item).colour);
          ecs.remove(entity);
          continue;
        }
        if (store.addToInventory) store.addToInventory(entity.item, 1);
        if (step.expired) {
          // Banked where the player is not (its lifetime ran out, or it is far behind, or the bound cut it): the item and
          // the XP reach them, and the pop, the text and the chime, which belong to a pickup in their hands at a spot they
          // are looking at, do not. What a frame banks is told once, below.
          banked += 1;
          bankedItem = entity.item;
          if (entity.xp > 0) bankedXP += entity.xp;
        } else {
          if (entity.xp > 0 && GameMethods.grantXP) GameMethods.grantXP(entity.xp, entity.item);
          if (store.riftPowers) GameMethods.riftLoot?.(entity.item);
          else if (store.addNotification) store.addNotification('notice.looted', 'loot', { vars: { items: [entity.item] }, each: true });
          playPickup();
          GameMethods.spawnLootPop?.(entity.position, lookOfItem(entity.item).colour);
        }
        ecs.remove(entity);
      }
    }
    if (banked > 0) {
      if (bankedXP > 0 && GameMethods.grantXP) GameMethods.grantXP(bankedXP, 'Looted');
      if (store.addNotification) {
        if (banked === 1 && bankedItem) store.addNotification('notice.looted', 'loot', { vars: { items: [bankedItem] }, each: true });
        else store.addNotification('notice.lootedMany', 'loot', { vars: { n: banked }, each: true });
      }
    }
  });

  return null;
};

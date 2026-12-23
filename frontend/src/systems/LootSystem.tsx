import { useFrame, useThree } from '@react-three/fiber';
import { useGameSounds } from '../SoundManager.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { playerPoint } from '../game/playerPoint.ts';
import { ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { stepLootDrop, cutLootDrops } from '../game/xpOrbStepper.ts';
import { getItemRarity, type ItemName } from '../data/items.ts';
import { relicByName } from '../game/relics.ts';
import { rarityBeam } from '../game/lootJuice.ts';
import { lootDropsQuery } from '../ecs/world.ts';
import { worldDelta } from '../game/worldClock.ts';
import { floorUnderPoint } from '../game/mobFloor.ts';

// LootSystem -- loot-drop magnet/pull + collect side-effects (physics is the pure game/xpOrbStepper.js
// stepLootDrop). Extracted VERBATIM from SimplifiedNPCSystem.jsx (v6 de-monolith A1.7); behavior
// unchanged. The shared lootDropsQuery comes from ecs/world.ts.
export const LootSystem = () => {
  const { camera } = useThree();
  const { playPickup } = useGameSounds();

  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // loot hangs through a hitstop (R2.6)
    if (!camera) return;
    // Capture-determinism: SETTLE the loot to its declared resting state rather than stopping the loop.
    //
    // The early return froze each drop wherever its parabola had got to, and capture is entered after a
    // boot of run-dependent length -- so "hold their exact spawn position" was only true if the flag
    // flipped on the spawn frame. Any later and the frame recorded a mid-arc pose that varied with
    // machine load, which is the exact class this repo documents: a guard must RESET TO A DECLARED VALUE,
    // never early-return, because stopping an animation leaves it wherever it happened to be.
    if (isCaptureMode()) {
      for (const entity of lootDropsQuery.entities) {
        if (!entity || !entity.position) continue;
        if (entity.velocity && entity.velocity.set) entity.velocity.set(0, 0, 0); // no arc
        entity.magnetized = false;   // no camera pull
        if (Number.isFinite(entity.spawnY)) entity.position.y = entity.spawnY; // the declared rest height
      }
      return;
    }
    if (lootDropsQuery.entities.length === 0) return;
    const store = useGameStore.getState();
    const playerPos = playerPoint(camera.position); // the body's eye: a form's camera is behind it
    const groundYAt = (x: number, z: number, y: number) => floorUnderPoint(store.getMobFloor, store.getMobGroundLevel, x, z, y);

    // The pool's bound: past it the drops out of reach are banked at once and any the player is standing in are collected in
    // hand (see the stepper's cutLootDrops).
    const cut = cutLootDrops(lootDropsQuery.entities, playerPos);
    let banked = 0, bankedXP = 0, bankedItem: ItemName | null = null;
    for (const entity of [...lootDropsQuery.entities]) {
      // physics extracted to the pure game/xpOrbStepper.js stepLootDrop (S3-M6, byte-equivalent;
      // magnet range 7 / base 40 / floor 3); the component keeps the loot collect side-effects.
      const step = (cut && cut.get(entity)) || (entity.step ?? stepLootDrop)(entity, delta, {
        playerPos,
        groundYAt, // the floor of the air gap the drop is in, not the column top (R7.9)
      });
      if (step.landed) entity.landed?.(entity, playerPos);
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
          GameMethods.spawnLootPop?.(entity.position, rarityBeam(getItemRarity(entity.item)).color);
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
          if (entity.xp > 0 && GameMethods.spawnXPText) GameMethods.spawnXPText(entity.xp, entity.position);
          if (store.riftPowers) GameMethods.riftLoot?.(entity.item);
          else if (store.addNotification) store.addNotification('notice.looted', 'loot', { vars: { items: [entity.item] }, each: true });
          playPickup();
          // M3c-T2: rarity-tinted pickup pop at the collect point (same color as the drop's beam).
          if (GameMethods.spawnLootPop) GameMethods.spawnLootPop(entity.position, rarityBeam(getItemRarity(entity.item)).color);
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

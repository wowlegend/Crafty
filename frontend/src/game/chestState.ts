import type { Chest } from '../store/gameState.ts';

/** Whether a chest still holds anything: what was all taken stays in it with a count of 0. */
export const chestHasItems = (chest: Chest | null | undefined): boolean => !!chest?.inventory && Object.values(chest.inventory).some((qty) => qty > 0);

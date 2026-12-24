// look.ts: how the land's material wears a cave's light (world/caves/light.ts packLight).
import type { Triple } from '../../types/place.ts';

/** What the eye still makes out where no light comes, times the rock's own colour. */
export const CAVE_DARK: Triple = [0.062, 0.08, 0.112];
/** How strong a glow of 1 lights the rock. */
export const CAVE_GLOW = 2.4;
/** The sun itself is let in where the sky's light is between these. */
export const CAVE_SUN = [0.45, 0.95] as const;

// How much of its own colour far land keeps by daylight, after the aerial haze (render/aerialPerspective.js
// aerialGlsl) and then the exp2 fog with its height term (render/Atmosphere.jsx installHeightFog), both transcribed
// from the shader they generate. The world is seen to FAR_REACH, where the great landmarks still stand; land the
// haze and fog have taken past recognition is land the player cannot read, however far the field draws it.
import { describe, it, expect } from 'vitest';
import {
  AERIAL_NEAR, AERIAL_FAR, AERIAL_HAZE, AERIAL_HORIZON, AERIAL_HORIZON_HAZE,
} from '../../src/render/aerialPerspective.js';
import { FOG_SEA_LEVEL, FOG_HEIGHT_FALLOFF, FOG_RESIDUAL } from '../../src/render/Atmosphere.jsx';
import { SCRIPT_KEYS } from '../../src/render/colourScript.js';
import { FAR_REACH } from '../../src/world/landmarkField.js';

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The share of a surface's own colour left at `d` metres, standing at world height `y`, under fog `density`. */
function ownColour(d, y, density) {
  const haze = smoothstep(AERIAL_NEAR, AERIAL_FAR, d) * AERIAL_HAZE
    + smoothstep(AERIAL_FAR, AERIAL_HORIZON, d) * (AERIAL_HORIZON_HAZE - AERIAL_HAZE);
  const heightT = Math.min(1, Math.max(0, (y - FOG_SEA_LEVEL) / FOG_HEIGHT_FALLOFF));
  const fog = (1 - Math.exp(-density * density * d * d)) * (1 + (FOG_RESIDUAL - 1) * heightT);
  return (1 - haze) * (1 - fog);
}

// The daylight keys: a vista is looked at by day. Night and the twilights are meant to close the world in.
const DAYLIGHT = ['sunrise', 'day', 'sunset'];
// A hillside a range away and a great landmark's flank both stand above the valley mist.
const HIGH = FOG_SEA_LEVEL + FOG_HEIGHT_FALLOFF;

describe('far land keeps its own colour by daylight', () => {
  it.each(DAYLIGHT)('%s: near land is barely hazed, a range shows its biome, a landmark at the far reach its shape', (key) => {
    const density = SCRIPT_KEYS[key].fog.density;
    // 165 m: the next valley over, which should read as near.
    expect(ownColour(165, HIGH, density)).toBeGreaterThanOrEqual(0.8);
    // 1.65 km: the vista from a peak across the wild lands.
    expect(ownColour(1650, HIGH, density)).toBeGreaterThanOrEqual(0.25);
    // The far reach itself, where the great landmarks still stand.
    expect(ownColour(FAR_REACH, HIGH, density)).toBeGreaterThanOrEqual(0.15);
  });

  it('the haze still deepens with distance, so distance reads', () => {
    const density = SCRIPT_KEYS.day.fog.density;
    const at = [165, 600, 1650, FAR_REACH].map((d) => ownColour(d, HIGH, density));
    for (let i = 1; i < at.length; i += 1) expect(at[i]).toBeLessThan(at[i - 1] - 0.05);
    expect(at[at.length - 1]).toBeLessThanOrEqual(0.3);
  });
});

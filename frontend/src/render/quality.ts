// The quality tiers: what each draws, and the tier a device opens on.
//
// `charOutline`: the inverted hull that says a blow is coming or has landed. True at every tier: a step down under load must not take what a fight
// is read by (tests/gates/character-render-gates.test.js).
// `budgetPx` and `dprCap`: how many pixels the canvas may have, and its highest pixel ratio (render/pixelBudget.ts). The cost of a frame goes by its
// pixels, so an M3 Max window at ratio 2 (7.7 Mpx) is held to 4.2 at high. The caps fall so that a small screen pays less at each tier too.
// `ambient`: the shade where things meet and one bounce of light (render/ambientLight.ts).
// `godRaySamples`: the shafts' cost goes by their samples; 60 hold their look.
// `grass` (render/grassPatch.ts): blades a square metre near the eye, the distance that holds to, and where the last one has sunk into the ground's
// colour. `cover` is everything else on the land: `scale` shortens every kind's reach (world/coverKinds.ts) and `share` thins the small and many.
export type Tier = 'low' | 'med' | 'high';
/** What the browser says of the device, and the tier this tab lost its graphics at. */
interface Signals { coarsePointer?: boolean; deviceMemory?: number; cores?: number; lostAt?: Tier | null }
export const TIERS: Readonly<Record<Tier, {
  godRays: boolean; godRaySamples: number; shadowMapSize: number; renderDistance: number; dprCap: number; budgetPx: number;
  charOutline: boolean; moteCount: number; ambient: boolean; grass: { blades: number; near: number; end: number };
  cover: { scale: number; share: number };
}>> = {
  low:  { godRays: false, godRaySamples: 0,   shadowMapSize: 512,  renderDistance: 2, dprCap: 1.25, budgetPx: 1.8e6, charOutline: true,  moteCount: 36,  ambient: false, grass: { blades: 40, near: 3.5, end: 30 }, cover: { scale: 0.45, share: 0.4 } },
  med:  { godRays: true,  godRaySamples: 60,  shadowMapSize: 1536, renderDistance: 3, dprCap: 1.5,  budgetPx: 2.8e6, charOutline: true,  moteCount: 80,  ambient: false, grass: { blades: 105, near: 4, end: 46 }, cover: { scale: 0.65, share: 0.6 } },
  high: { godRays: true,  godRaySamples: 60,  shadowMapSize: 2048, renderDistance: 4, dprCap: 1.75, budgetPx: 4.2e6, charOutline: true,  moteCount: 140, ambient: true,  grass: { blades: 185, near: 5.5, end: 70 }, cover: { scale: 1, share: 1 } },
};

/**
 * The guess a device opens on before its card has been measured (render/deviceTier.ts), and for good where there is no
 * WebGPU to measure it with. Nothing a phone says tells a new one from an old one, so a touch screen starts at low.
 */
export function selectTier({ coarsePointer = false, deviceMemory = 0, cores = 0, lostAt = null }: Signals = {}): Tier {
  if (coarsePointer) return 'low';
  if (deviceMemory >= 12 && cores >= 8 && !lostAt) return 'high';
  if (deviceMemory >= 6 && cores >= 4 && (!lostAt || lostAt === 'high')) return 'med';
  // Safari and Firefox give no memory: eight cores is a Mac or a decent PC.
  if (!deviceMemory && cores >= 8 && (!lostAt || lostAt === 'high')) return 'med';
  return 'low';
}

const LOST_AT = 'crafty_graphics_lost_at';
/** The tier this tab lost its graphics at, or null. The tab comes back a step below it and does not climb to it again. */
export function graphicsLostAt(): Tier | null {
  try { const t = sessionStorage.getItem(LOST_AT); return t && t in TIERS ? t as Tier : null; } catch { return null; }
}
export function noteGraphicsLost(tier: Tier) {
  try { sessionStorage.setItem(LOST_AT, tier); } catch { /* no storage: it comes back as it was */ }
}

/** Read device signals from the browser (call in the app; not in unit tests). */
export function readDeviceSignals(): Signals {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return {};
  return {
    coarsePointer: window.matchMedia?.('(pointer: coarse)')?.matches ?? false,
    deviceMemory: navigator.deviceMemory ?? 0,
    cores: navigator.hardwareConcurrency ?? 0,
    lostAt: graphicsLostAt(),
  };
}

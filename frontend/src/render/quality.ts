// Device-gated quality tiers (spec §8). S1-B wires these switches into the
// render pipeline; S1-A only defines the config + the pure selection logic.

// S1-D-M3: `godRays` now ON at med (was high-only) for the always-on atmosphere signature,
// with a reduced `godRaySamples` (60 vs high's 100) to keep med within its perf envelope —
// GodRays cost scales ~linearly with samples. low stays off (mobile/coarse-pointer floor).
// `moteCount` = the per-tier warm-mote count consumed by <LightMotes> (motes are cheap
// additive quads; low gets a sparse layer, high the full signature cloud).
//
// `charOutline` is TIER-INDEPENDENT (true at every tier) — the inverted-hull ink contour is
// the LOCKED character render language (S1-B-M2b) and is CHEAP (one backface mesh per object,
// a handful of mobs/props). It must NOT be a perf-downgrade casualty: the in-game
// PerformanceMonitor.onDecline ratchets the tier one-way toward `low`, so gating the outline
// off at low made the signature contour vanish mid-session (Kevin caught 2026-06-02). The
// perf budget at low is recovered from the genuinely-expensive toggles below
// (godRays/shadowMapSize/dprCap/renderDistance), not from the outline.
// The fresnel rim (render/characterStyle.js installRim) runs at every tier: the feedback grammar colours it toward
// danger in a windup (render/feedbackGrammar.js), and its term already executed at low and med, multiplied by 0.
// Guarded by tests/gates/character-render-gates.test.js ("charOutline ON at every tier").
//
// `budgetPx` + `dprCap` (2026-10-27, plan 2026-10-27-crafty-steady-cool item a): the canvas dpr is
// render/pixelBudget.js pixelBudgetDpr — clamp(min(dprCap, devicePixelRatio, sqrt(budgetPx / cssPx)), 1, dprCap).
// DERIVATION. high 4.2 Mpx is ~55% of the 7.72 Mpx an M3 Max window drew at dpr 2 (1728x1117 CSS), the case Kevin
// heard as fans at full speed: the per-pixel chain is the cost, so the budget is set where that machine sits at
// dpr ~1.48. med and low each keep about two thirds of the tier above (2.8, 1.8 Mpx). The caps
// fall 1.75 / 1.5 / 1.25 so a small screen, where the budget alone would allow dpr 2+, still pays less per tier:
// an iPad Pro 11 (1194x834) gets exactly the cap at each tier, a 1080p monitor stays at 1, a 5K display at high
// drops to ~1.07. Sharpness at ~1.5 on Retina is the taste call; the lookbook's side-by-side crops decide it.
// `ambient` (2026-12-17): screen-space AO and one bounce of light (three r187's SSGI) on the WebGPU temporal chain only
// (render/nodePostFx.jsx). High only until real-GPU timings set where it fits; item 29 dropped N8AO for its cost on
// WebGL, and SSGI here runs at half resolution with TAAU resolving its noise.
// `meadow` (2026-12-18): the grass clumps a square metre each tier draws at full density (`layers`, of world/meadow.js
// MEADOW_LAYERS), the distance that density holds to (`near`) and where the last clump has shrunk away (`end`): the
// nearest edge of the loaded chunks (renderDistance chunks of 16 m), so the meadow is gone where the chunks stop. A clump
// is three blades of seven vertices, so high draws 36 blades a square metre near the camera. Low stays under 60k vertices a
// frame and med under 160k (meadow-gates): a chunk draws the layers its nearest point earns, so its far corners cost as
// much as its near ones, and med is the boot tier of nearly every desktop (Chrome reports at most 8 GB), CI's software
// renderer among them, which shades every vertex on the CPU; a GPU that keeps up climbs to high (render/tierGovernor.ts).
// `grass` (2026-12-23, render/grassPatch.ts): blades a square metre near the eye, the distance that holds to, and where the
// last one has sunk into the ground's colour. `cover` is everything else on the land: `scale` shortens every kind's reach
// (world/coverKinds.ts) and `share` thins the small and many. `meadow` is the WebGL fallback's clumps.
export type Tier = 'low' | 'med' | 'high';
/** What the browser says of the device, and the tier this tab lost its graphics at. */
interface Signals { coarsePointer?: boolean; deviceMemory?: number; cores?: number; lostAt?: Tier | null }
export const TIERS: Readonly<Record<Tier, {
  godRays: boolean; godRaySamples: number; bloomMipmap: boolean; shadowMapSize: number; renderDistance: number; weather: number; dprCap: number; budgetPx: number;
  charOutline: boolean; moteCount: number; ambient: boolean; meadow: { layers: number; near: number; end: number }; grass: { blades: number; near: number; end: number };
  cover: { scale: number; share: number };
}>> = {
  low:  { godRays: false, godRaySamples: 0,   bloomMipmap: false, shadowMapSize: 512,  renderDistance: 2, weather: 0.25, dprCap: 1.25, budgetPx: 1.8e6, charOutline: true,  moteCount: 36,  ambient: false, meadow: { layers: 2, near: 4, end: 12 }, grass: { blades: 40, near: 3.5, end: 30 }, cover: { scale: 0.45, share: 0.4 } },
  med:  { godRays: true,  godRaySamples: 60,  bloomMipmap: true,  shadowMapSize: 1536, renderDistance: 3, weather: 0.6,  dprCap: 1.5,  budgetPx: 2.8e6, charOutline: true,  moteCount: 80,  ambient: false, meadow: { layers: 4, near: 6, end: 20 }, grass: { blades: 105, near: 4, end: 46 }, cover: { scale: 0.65, share: 0.6 } },
  // godRaySamples high 100 -> 60 (2026-09-22). This file's own header states the governing fact —
  // "GodRays cost scales ~linearly with samples" — which makes 100 the single most expensive knob in the
  // post chain, and it was never cost-budgeted: `selectTier` puts any machine with >=12 GB and >=8 cores
  // on `high`, so a 36 GB / 14-core laptop runs 100-sample god rays across 7.7 Mpx at dpr 2. Measured
  // live: navigator.deviceMemory reports 32 on a secure context (NOT clamped to 8 — I assumed it was and
  // was wrong), cores 14, so selectTier returns 'high' on exactly that machine.
  // 60 is not a guess: `med` has shipped 60 since S1-D-M3 as the value judged to hold the atmosphere
  // signature, so this takes ~40% off the most expensive pass at a quality point already accepted.
  // dprCap was held at 2 here "for a measured before/after and Kevin's eye"; the masterpiece programme (Kevin,
  // 2026-10-27, Phase 0g) moved it into the pixel budget above, and the lookbook crops are that eye.
  high: { godRays: true,  godRaySamples: 60,  bloomMipmap: true,  shadowMapSize: 2048, renderDistance: 4, weather: 1.0,  dprCap: 1.75, budgetPx: 4.2e6, charOutline: true,  moteCount: 140, ambient: true,  meadow: { layers: 12, near: 16, end: 64 }, grass: { blades: 185, near: 5.5, end: 70 }, cover: { scale: 1, share: 1 } },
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

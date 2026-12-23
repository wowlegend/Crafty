// Pure ambient-routine math for hub NPCs + the occasional wandering traveler. NO state/Three. A small
// looping patrol around a home anchor by day; retreat-to-home at night (ties to the siege day/night
// loop). Deterministic from (home, time) so it is unit-testable + the render layer just reads it in a
// throttled tick (Game-Loop-Isolation). PATROL_R stays small so NPCs hover near their post (the ambient
// tick re-raycasts ground Y each frame so they remain flush even at the patrol extremes). Cheap "max"-tier life.
const PATROL_R = 2.0;
const EMOTES = ['…', '*hums*', '*sweeps*', '*nods*', '*stretches*'];

// The night retreat is the `!isDay` branch below and has no helper of its own: a second expression of the one rule
// is one that can drift.
/** @internal No game code calls it; only its tests do (registry REVIEW:w2g:test-only-exports). */
export function routinePosition(home, t, isDay) {
  if (!isDay) return { x: home.x, z: home.z }; // retreat home at night
  const a = (t * 0.25) % (Math.PI * 2);        // slow loop
  return { x: home.x + Math.cos(a) * PATROL_R, z: home.z + Math.sin(a) * PATROL_R };
}

/**
 * ALLOCATION-FREE variant, for the per-frame ambient loop.
 *
 * routinePosition returns a fresh object and takes a fresh one for `home`, and the hub-NPC routine called
 * it once per NPC per RENDER frame -- two literals per NPC per frame for a value that never outlives the
 * lerp two lines later. The object-returning form stays for the callers that run once.
 *
 * @param {{x:number,z:number}} out
 * @param {number} [roam] how far from home the loop runs, metres: a post between walls has less room (world/hubLayout.js)
 */
export function routinePositionInto(out, homeX, homeZ, t, isDay, roam = PATROL_R) {
  if (!isDay) { out.x = homeX; out.z = homeZ; return out; }
  const a = (t * 0.25) % (Math.PI * 2);
  out.x = homeX + Math.cos(a) * roam;
  out.z = homeZ + Math.sin(a) * roam;
  return out;
}

/** @internal No game code calls it; only its tests do (registry REVIEW:w2g:test-only-exports). */
export function nextEmote(seq) { return EMOTES[Math.floor(Math.abs(seq)) % EMOTES.length]; }

/**
 * How far a hub NPC closes on its routine target this frame, 0..1. It used to be a fixed 0.04 PER FRAME — twice
 * as fast at 120 Hz as at 60, and still walking through every hitstop freeze (review #3, R4.6). Now a rate per
 * second, exponential so it is frame-rate independent; NPC_FOLLOW_RATE is the old 0.04 at 60 fps, so the pace is
 * unchanged there. `delta` is the WORLD delta, so a freeze holds them.
 */
export const NPC_FOLLOW_RATE = -60 * Math.log(1 - 0.04);
export function npcFollowT(delta) {
  return 1 - Math.exp(-NPC_FOLLOW_RATE * delta);
}

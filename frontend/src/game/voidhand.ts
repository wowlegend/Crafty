/**
 * voidhand.ts — S2-B2-M1: the VOIDHAND grab state machine (pure reducer). Twin of beastTransform.js.
 *
 * The grab verb's logic: tap GRAB -> ANTICIPATION (charge) -> commit (spawn a phantom block, orbiting) ->
 * HELD -> release via HURL (attack intent) / SLAM (cast intent) / auto-DROP (max-hold) -> cooldown.
 * Kept pure (no React/store/Rapier/worker) so the charge/commit/hold/release logic is unit-testable AND
 * so the NO-RE-MESH static gate (this file references zero voxel/worker seams) holds by construction.
 * Components.jsx holds this state in a ref, reads the abstract `grab`/`attack`/`cast` intents transiently,
 * and APPLIES the returned action. "Am I holding a block" is the store's single truth (`voidhandHeld` in
 * ctx.held), not duplicated here — this SM owns only the charge + hold/cooldown timers (mirrors how
 * beastTransform.js owns charge+duration while the store owns beastFormActive).
 *
 * THE element + the phantom spawn + the impact all live at the Components apply-site / render layer; a
 * COMBAT grab there spawns a pooled PHANTOM (never a voxel edit) — this pure SM cannot touch terrain.
 */
export const GRAB_CHARGE_SEC = 0.35; // anticipation before the grab commits (Kevin-tunable)
export const MAX_HOLD_SEC = 8;       // auto-drop the held block after this (no infinite carry)
export const GRAB_COOLDOWN_SEC = 0.6; // after a release, before grab can charge again

/** M3/M8: worker-numeric block type -> phantom tint. M8 covers the FULL worker type space
 *  (1-9, enumerated from the terrain worker's generation: grass/dirt/stone/sand/snow/wood/leaves/
 *  trunk/water) so every type reads distinct ("8+ types" — spec §12 M8). HONEST REACH NOTE:
 *  the v1 grab tint resolves only worldBlocks-KNOWN (player-edited) voxels, whose placeable
 *  space is {1,2,3,4,6,7}; 5/8/9 tints are data-ready for the deferred pristine-voxel query.
 *  Pure data, gate-safe. */
export const PHANTOM_BLOCK_COLORS: Readonly<Record<number, string>> = {
  1: '#6FA34D', // grass
  2: '#8B6A42', // dirt
  3: '#8A8E94', // stone-family
  4: '#D8C98E', // sand
  5: '#E8F0F5', // snow
  6: '#9A7B4F', // wood/chest
  7: '#5F8F4E', // leaves/flowers
  8: '#7A5A38', // tree trunk
  9: '#4A9BD8', // water (unreachable by grab today; data-complete)
  10: '#3A3A42', // coal
  11: '#C9A27E', // iron
  12: '#F2C84B', // gold
  13: '#7FE3E8', // diamond
  14: '#777A80', // cobblestone
  15: '#CFE9F2', // glass
  16: '#FFC46B', // lantern
};

/** The SM's own state (charge + timers, the clock's seconds). The held/active truth lives in the store, not here. */
export interface VoidhandState { charging: boolean; chargeStart: number; heldSince: number; cooldownUntil: number; thrown: number }
export type VoidhandAction = 'none' | 'startGrab' | 'short' | 'cancel' | 'unpaid' | 'grab' | 'hurl' | 'slam' | 'drop';
/** `grabEdge`, `attack` and `cast` were pressed this frame; `active`: the input is live. */
export interface VoidhandCtx {
  held: boolean; grabEdge: boolean; attack: boolean; cast: boolean; active: boolean; alive: boolean; now: number; canGrab: boolean; canPay: boolean;
  throws?: number; holdSec?: number;
}
export function makeVoidhandState(): VoidhandState {
  return { charging: false, chargeStart: 0, heldSince: 0, cooldownUntil: 0, thrown: 0 };
}

const throwsOf = ({ throws = 1 }: VoidhandCtx) => (Number.isFinite(throws) && throws >= 1 ? Math.floor(throws) : 1);
const holdOf = ({ holdSec = MAX_HOLD_SEC }: VoidhandCtx) => (Number.isFinite(holdSec) ? holdSec : MAX_HOLD_SEC);

/**
 * One frame of the grab. `throws` (default 1) and `holdSec` (default MAX_HOLD_SEC) are the grab's verb numbers
 * (game/verbMods.ts grabThrows, holdSec) as the build stands this tick, read every tick, so a relic taken off
 * mid-hold takes its block with it and one slot never lends one relic's throw to the next relic's verb.
 * The action:
 *   - 'grab'  -> Components spawns the phantom + setVoidhandHeld(true) + spends GRAB_COST from the ember bar
 *   - 'hurl'/'slam' -> launch the phantom (the 2 attack intents re-skinned); with `keep` the grab held another block,
 *     which stays in hand, else setVoidhandHeld(false)
 *   - 'drop'/'cancel'/'unpaid' -> despawn the phantom + setVoidhandHeld(false)
 * `canGrab` is every gate but the price (the voidhand_grasp talent); `canPay` is the ember bar holding GRAB_COST on the
 * frame it is read. A press that would start the charge but for the price is 'short'; a charge whose price another verb
 * spent before it committed is 'unpaid'. Neither starts anything nor arms a cooldown.
 */
export function decideVoidhand(sm: VoidhandState, ctx: VoidhandCtx): { sm: VoidhandState; action: VoidhandAction; keep?: boolean } {
  const out = { ...sm };

  // HELD (the store says we're holding a phantom): release via a verb, death, or the max-hold timer.
  if (ctx.held) {
    out.charging = false;
    if (!ctx.alive) { out.cooldownUntil = ctx.now + GRAB_COOLDOWN_SEC; return { sm: out, action: 'drop' }; }
    // A block kept after a throw lasts only while the build still gives that many throws: once the relic or rank that
    // gave it leaves, it drops before any verb can launch it.
    if ((sm.thrown || 0) >= throwsOf(ctx)) {
      out.thrown = 0;
      out.cooldownUntil = ctx.now + GRAB_COOLDOWN_SEC;
      return { sm: out, action: 'drop' };
    }
    if (ctx.attack || ctx.cast) {
      const action = ctx.attack ? 'hurl' : 'slam';
      // A grab that holds more than one block keeps the next in hand: no cooldown, the same hold timer.
      const thrown = (sm.thrown || 0) + 1;
      if (thrown < throwsOf(ctx)) {
        out.thrown = thrown;
        return { sm: out, action, keep: true };
      }
      out.thrown = 0;
      out.cooldownUntil = ctx.now + GRAB_COOLDOWN_SEC;
      return { sm: out, action };
    }
    if (ctx.grabEdge) { out.cooldownUntil = ctx.now + GRAB_COOLDOWN_SEC; return { sm: out, action: 'drop' }; } // re-press grab = release the held block
    if (ctx.now - sm.heldSince >= holdOf(ctx)) { out.cooldownUntil = ctx.now + GRAB_COOLDOWN_SEC; return { sm: out, action: 'drop' }; }
    return { sm: out, action: 'none' };
  }

  // CHARGING: the anticipation window (a tap-to-grab; menu-open / death cancels).
  if (sm.charging) {
    if (!ctx.alive || !ctx.active) { out.charging = false; return { sm: out, action: 'cancel' }; }
    if (ctx.now - sm.chargeStart >= GRAB_CHARGE_SEC) {
      out.charging = false;
      if (!ctx.canGrab) return { sm: out, action: 'cancel' };
      if (!ctx.canPay) return { sm: out, action: 'unpaid' };
      out.heldSince = ctx.now;
      out.thrown = 0;
      return { sm: out, action: 'grab' };
    }
    return { sm: out, action: 'none' };
  }

  // IDLE: a fresh grab press (off cooldown, all conditions, the bar holding GRAB_COST) starts the charge.
  if (ctx.grabEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canGrab) {
    if (!ctx.canPay) return { sm: out, action: 'short' };
    out.charging = true;
    out.chargeStart = ctx.now;
    return { sm: out, action: 'startGrab' };
  }

  return { sm: out, action: 'none' };
}

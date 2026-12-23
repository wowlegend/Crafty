/**
 * soulbind.ts — S2-B3-M2: the SOULBIND snare-channel SM (pure reducer). Twin of voidhand.js, but
 * CHANNEL-shaped: instead of charge-then-hold, snare is a 1.1s aim-gated channel — ctx.targetId is
 * the per-frame VALIDITY verdict computed at the apply-site (nearest snareable in cone+range+alive;
 * the mob keeps moving, so holding aim IS the skill — design §2). Validity loss breaks the channel
 * FREE (no cooldown — cooldown only arms on bind/completion); menu/death cancels. The squad/roster
 * truth lives in the store (M3+); this SM owns only the channel timer + cooldown.
 */
import type { EntityId } from '../ecs/entity.ts';

export const SNARE_CHANNEL_SEC = 1.1;  // hold-to-bind window (Kevin-tunable)
export const SNARE_COOLDOWN_SEC = 1.5; // after a completed bind (anti-spam; breaks are free)

/**
 * Bound creatures you may hold with no talent or relic: the base of the verb. The live cap is game/verbMods.js
 * `squadCap` (Pack Warden and Warden Bulwark add to it), read by both the snare gate (Components) and the cap
 * ENFORCEMENT (SquadAISystem), so a respec that takes a slot away also releases the creature that held it.
 */
export const BASE_SQUAD_CAP = 2;

/** The snare's aim cone with no talent or relic, full arc. Wide Snare and Snare Knot each add one more, so each doubles it. */
export const SNARE_ARC = Math.PI / 8;
/** A hostile binds at or below this share of its health with no talent (Communion raises it; the nametag's jade tell). */
export const SNARE_HP_FRAC = 0.3;

/** The channels' clocks are in seconds. */
export interface SoulbindState { channeling: boolean; channelStart: number; targetId: EntityId | null; cooldownUntil: number }
/** What every channel's tick reads: the input live, the player alive, and the bar holding the price now. */
interface ChannelTick { active: boolean; alive: boolean; now: number; canPay: boolean }
export interface SnareTick extends ChannelTick { snareEdge: boolean; canSnare: boolean; targetId: EntityId | null }
/** How long the snare still rests, for the button's sweep. */
export const snareRest = ({ cooldownUntil }: SoulbindState, now: number) => ({ ready: cooldownUntil <= now, remaining: Math.max(0, cooldownUntil - now), duration: SNARE_COOLDOWN_SEC });

export type SnareAction = 'none' | 'startChannel' | 'short' | 'channelBreak' | 'bind' | 'unpaid' | 'cancel';

export function makeSoulbindState(): SoulbindState {
  return { channeling: false, channelStart: 0, targetId: null, cooldownUntil: 0 };
}

/** targetId = the CURRENT valid snareable target id or null (apply-site computes it; a different id than locked =
 *  validity loss). canSnare: every gate but the price (the soulbind_snare talent, room in the squad). canPay: the bar holds SNARE_COST now. A press that would start
 *  the channel but for the price is 'short'. One bar pays every verb, so a channel vetted at its start can end with the
 *  bar spent by another; that bind is 'unpaid'. Neither does anything, so neither arms a cooldown. */
export function decideSoulbind(sm: SoulbindState, ctx: SnareTick): { sm: SoulbindState; action: SnareAction } {
  const out = { ...sm };

  if (sm.channeling) {
    if (!ctx.alive || !ctx.active) { out.channeling = false; out.targetId = null; return { sm: out, action: 'cancel' }; }
    if (ctx.targetId !== sm.targetId || ctx.targetId == null) {
      out.channeling = false; out.targetId = null;
      return { sm: out, action: 'channelBreak' }; // free — no cooldown (design §2)
    }
    // 1e-9 epsilon: the channel window is boundary-INCLUSIVE — (10 + 1.1) - 10 is 1.0999999999999996
    // in floats, and a frame landing exactly on the boundary must bind, not slip to the next frame.
    if (ctx.now - sm.channelStart >= SNARE_CHANNEL_SEC - 1e-9) {
      out.channeling = false;
      if (!ctx.canPay) { out.targetId = null; return { sm: out, action: 'unpaid' }; }
      out.cooldownUntil = ctx.now + SNARE_COOLDOWN_SEC;
      return { sm: out, action: 'bind' }; // apply-site spends SNARE_COST + converts the entity (M3/M4)
    }
    return { sm: out, action: 'none' };
  }

  if (ctx.snareEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canSnare && ctx.targetId != null) {
    if (!ctx.canPay) return { sm: out, action: 'short' };
    out.channeling = true;
    out.channelStart = ctx.now;
    out.targetId = ctx.targetId;
    return { sm: out, action: 'startChannel' };
  }

  return { sm: out, action: 'none' };
}

// ===== S2-B3-M6: the FUSE channel (the snare reducer's twin) =====
export const FUSE_CHANNEL_SEC = 1.4; // heavier than snare — two souls braid (Kevin-tunable)

export interface FuseState { channeling: boolean; channelStart: number; pairKey: string | null; cooldownUntil: number }
export interface FuseTick extends ChannelTick { fuseEdge: boolean; canStart: boolean; pairKey: string | null }
export type FuseAction = 'none' | 'startFuse' | 'short' | 'fuseBreak' | 'fuse' | 'unpaid' | 'cancel';

export function makeFuseState(): FuseState {
  return { channeling: false, channelStart: 0, pairKey: null, cooldownUntil: 0 };
}

/** pairKey: the key of the two allies nearest the
 *  player within FUSE_RADIUS this frame, or null. canStart: that pair's fusion has a recipe, so the channel starts only
 *  when fusion can complete. canPay: the bar holds FUSE_COST now. The channel holds the pair it started on: the nearest
 *  pair is re-picked every frame and allies move, so a frame whose pair is another one breaks it, free, as a snare
 *  target leaving the aim does. A press that would start the channel but for the price is 'short', so the press can
 *  say why it did nothing; a pair with no recipe is not, since no bar would start that fuse. A channel whose price is
 *  gone when it ends is 'unpaid', as the bind's is. */
export function decideFuse(sm: FuseState, ctx: FuseTick): { sm: FuseState; action: FuseAction } {
  const out = { ...sm };

  if (sm.channeling) {
    if (!ctx.alive || !ctx.active) { out.channeling = false; out.pairKey = null; return { sm: out, action: 'cancel' }; }
    if (ctx.pairKey == null || ctx.pairKey !== sm.pairKey) {
      out.channeling = false; out.pairKey = null;
      return { sm: out, action: 'fuseBreak' }; // free
    }
    if (ctx.now - sm.channelStart >= FUSE_CHANNEL_SEC - 1e-9) { // boundary-inclusive (the snare epsilon)
      out.channeling = false; out.pairKey = null;
      if (!ctx.canPay) return { sm: out, action: 'unpaid' };
      out.cooldownUntil = ctx.now + SNARE_COOLDOWN_SEC;
      return { sm: out, action: 'fuse' };
    }
    return { sm: out, action: 'none' };
  }

  if (ctx.fuseEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canStart && ctx.pairKey != null) {
    if (!ctx.canPay) return { sm: out, action: 'short' };
    out.channeling = true;
    out.channelStart = ctx.now;
    out.pairKey = ctx.pairKey;
    return { sm: out, action: 'startFuse' };
  }

  return { sm: out, action: 'none' };
}

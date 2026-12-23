/**
 * soulbind.ts — S2-B3-M2: the SOULBIND snare-channel SM (pure reducer). Snare is a 1.1s aim-gated channel — ctx.targetId is
 * the per-frame VALIDITY verdict computed at the apply-site (nearest snareable in cone+range+alive;
 * the mob keeps moving, so holding aim IS the skill — design §2). Validity loss breaks the channel
 * FREE (no cooldown — cooldown only arms on bind/completion); menu/death cancels. The squad/roster
 * truth lives in the store (M3+); this SM owns only the channel timer + cooldown.
 */
import type { EntityId } from '../ecs/entity.ts';

export const SNARE_CHANNEL_SEC = 1.1;  // hold-to-bind window (Kevin-tunable)
export const SNARE_COOLDOWN_SEC = 1.5; // after a completed bind (anti-spam; breaks are free)

/** The levels at which one more creature can follow: with the first of them comes the binding itself, and two places. */
export const PLACES_AT = [4, 8, 12] as const;
export const BIND_LEVEL = PLACES_AT[0];
/** Bound creatures a player of `level` may hold; none is no binding yet. */
export const placesAt = (level: number) => (level < BIND_LEVEL ? 0 : 1 + PLACES_AT.filter((at) => level >= at).length);
/** How many a squad may be before the weakest is let go: whoever already follows somebody who has yet to learn the binding stays. */
export const squadCap = (binds: number) => Math.max(2, binds);
/** What the talents of a save from before the powers held: the binding, and two that gave a place each. */
export const placesOf = (talents: Readonly<Record<string, number>>) => (talents.soulbind_snare > 0 ? 2 + +(talents.soulbind_pack > 0) + +(talents.soulbind_bulwark > 0) : 0);
/** And as those talents, for the version before to read. */
export const asTalents = (places: number) => ({ ...(places > 0 && { soulbind_snare: 1 }), ...(places > 2 && { soulbind_pack: 1 }), ...(places > 3 && { soulbind_bulwark: 1 }) });

/** The snare's aim cone with no relic, full arc. Snare Knot adds one more a tier. */
export const SNARE_ARC = Math.PI / 8;
/** A hostile binds at or below this share of its health (the nametag's jade tell). */
export const SNARE_HP_FRAC = 0.3;

/** The channels' clocks are in seconds. */
export interface SoulbindState { channeling: boolean; channelStart: number; targetId: EntityId | null; cooldownUntil: number }
/** What every channel's tick reads: the input live and the player alive. */
interface ChannelTick { active: boolean; alive: boolean; now: number }
export interface SnareTick extends ChannelTick { snareEdge: boolean; canSnare: boolean; targetId: EntityId | null }
/** How long the snare still rests, for the button's sweep. */
export const snareRest = ({ cooldownUntil }: SoulbindState, now: number) => ({ ready: cooldownUntil <= now, remaining: Math.max(0, cooldownUntil - now), duration: SNARE_COOLDOWN_SEC });

export type SnareAction = 'none' | 'startChannel' | 'channelBreak' | 'bind' | 'cancel';

export function makeSoulbindState(): SoulbindState {
  return { channeling: false, channelStart: 0, targetId: null, cooldownUntil: 0 };
}

/** targetId = the CURRENT valid snareable target id or null (apply-site computes it; a different id than locked =
 *  validity loss). canSnare: the binding is had, and there is room in the squad. */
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
      out.cooldownUntil = ctx.now + SNARE_COOLDOWN_SEC;
      return { sm: out, action: 'bind' }; // apply-site converts the entity
    }
    return { sm: out, action: 'none' };
  }

  if (ctx.snareEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canSnare && ctx.targetId != null) {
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
export type FuseAction = 'none' | 'startFuse' | 'fuseBreak' | 'fuse' | 'cancel';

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
      out.cooldownUntil = ctx.now + SNARE_COOLDOWN_SEC;
      return { sm: out, action: 'fuse' };
    }
    return { sm: out, action: 'none' };
  }

  if (ctx.fuseEdge && ctx.now >= sm.cooldownUntil && ctx.alive && ctx.active && ctx.canStart && ctx.pairKey != null) {
    out.channeling = true;
    out.channelStart = ctx.now;
    out.pairKey = ctx.pairKey;
    return { sm: out, action: 'startFuse' };
  }

  return { sm: out, action: 'none' };
}

/**
 * expressVerbs.ts — the key -> combat-verb router for the "express" bindings.
 *
 * F casts the selected spell, T melees (Kevin, 2026-06-28: magic is the marquee feature, so the prime
 * key gets it). Both are express shortcuts layered on the contextual mouse router in verbRouter.ts —
 * LMB mine/melee, RMB cast/place — and both gate on the one input-live predicate every live verb in
 * this game gates on (input/inputLive.js).
 *
 * WHY IT IS A MODULE. The binding lived as two inline `if (e.code === ...)` blocks inside a 1380-line
 * component's keydown closure, so the only thing that could reach it was a WINDOWED SOURCE REGEX:
 *
 *     /code === 'KeyF'\)\s*\{[\s\S]{0,120}triggerSpellCast\(\)/
 *
 * That asserts two tokens appear within 120 characters of each other. It is satisfied by a commented-out
 * call, and it breaks on a reformat, a longer guard, or an added comment — so it reports on the shape of
 * the file rather than on which verb a key fires, and its own comment admits the window is tuned to stop
 * one block bleeding into the next. Meanwhile the thing worth protecting is a mapping with exactly one
 * dangerous confusion in it (F firing melee instead of cast), and a mapping is a function.
 *
 * Deliberately NOT merged with verbRouter.ts: that router answers "what does a click mean HERE", which
 * depends on aim, targets and distance. This is a fixed key->verb table with a liveness precondition.
 * Two different questions; one file each.
 */
import type { GameState } from '../store/gameState.ts';
import { isInputLive } from './inputLive.ts';

type ExpressVerb = 'cast' | 'melee';

/** The express bindings, by KeyboardEvent.code. Adding a row here is the whole cost of a new express verb. */
export const EXPRESS_VERBS: Readonly<Partial<Record<string, ExpressVerb>>> = {
  KeyF: 'cast',
  KeyT: 'melee',
};

/** What each express verb becomes while a voidhand block is held: the attack click's HURL and the cast click's SLAM. */
export const HELD_RESKIN = { melee: 'hurl', cast: 'slam' } as const satisfies Record<ExpressVerb, string>;

/** PURE. Which express verb, if any, this key fires right now. `ctx` is the store's state; `active` is getInput().active. */
export function routeExpressVerb(code: string, ctx: (Partial<GameState> & { active?: boolean }) | null | undefined, active = ctx?.active): ExpressVerb | 'hurl' | 'slam' | null {
  const verb = EXPRESS_VERBS[code];
  if (!verb) return null;
  // Input not live (inactive, dead, or a surface over the game) means no verb at all — NOT a verb the caller is
  // trusted to discard. Returning the verb here and gating at the call site is how a second call site ends up
  // forgetting to gate.
  if (!ctx || !isInputLive(ctx, active)) return null;
  // A held voidhand block re-skins the express keys as it does the clicks (verbRouter's `held`): the melee key hurls
  // it and the cast key slams it, so neither swings a sword or casts through a full hand.
  if (ctx.voidhandHeld) return HELD_RESKIN[verb];
  return verb;
}

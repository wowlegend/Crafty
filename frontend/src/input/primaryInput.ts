/**
 * primaryInput.ts — the primary attack's press and release, as the game publishes them to every input that has a
 * release (touch-hold lane, review round 3; plan docs/superpowers/plans/2026-10-27-crafty-touch-hold.md).
 *
 * WHY THIS IS ITS OWN MODULE. The input-time hold (heavyAttack.inputTime) is only as good as the wiring that hands it
 * the event's time, and that wiring lived inline in Components.jsx's input effect, where no unit gate reaches: a store
 * wrapper that dropped the time (`releasePrimary: (source) => releaseHeavySwing(source)`) or a call with its arguments
 * swapped stayed green across the whole suite (review round 3, K12 / K13). So the press, the release and the store
 * publication live here, with their dependencies injected, and tests/gates/primary-input-gates.test.js drives the
 * PUBLISHED seams the touch overlay calls against the real heavyAttack module — the same move round 2 made with
 * compatMouse.installPrimaryMouse.
 *
 * WHAT IT DOES.
 *  - pressPrimary(button, source, at): the press runs the verb (the light swing, a mine, a cast — performVerb), and a
 *    left press that ATTACKED starts the heavy's charge for `source`, counted from `at` (the press event's own time)
 *    when the caller has it. Not in a beast form (R9.2: the form drops `heavy`, so a charge there only slowed the walk
 *    and threw a free light swing) and not with the voidhand full (R9.3).
 *  - releasePrimary(source, at): the input `source` came up. With input dead (paused, a panel, death) the charge is
 *    CANCELLED, never thrown; otherwise a release that finds the charge ready throws the heavy, the hold read on `at`
 *    (the lift event's own time) when the caller has it, so a tap whose lift is handled late is still a tap.
 *  - the store gets { performVerb, pressPrimary, releasePrimary } — the overlay's touch action button dispatches
 *    through those (Phase 0c) — and remove() clears them, so no stale closure survives a remount.
 *
 * `now` is the handler's clock (performance.now in the game); `at` is used only when it is a reading on that clock
 * (heavyAttack.inputTime). Pure wiring: no React, no DOM, no Three.
 */
import type { GameMethods } from '../GameMethods.ts';
import type { GameState, PressSource, Pressed } from '../store/gameState.ts';
import { pressHeavy, releaseHeavy, cancelHeavy } from '../game/heavyAttack.ts';

interface Deps {
  /** What a click of the mouse's `button` does here (Components.jsx). With no `source` it is a tap that nobody will let go of. */
  performVerb(button: number, source?: PressSource): Pressed | undefined;
  setState(patch: Partial<GameState>): void;
  getState(): Partial<Pick<GameState, 'voidhandHeld' | 'beastFormActive'>>;
  isInputLive(): boolean;
  throwHeavy(): void;
  /** The hold ended before the great blow was ready. */
  letGo?(): void;
  now(): number;
  /** Fishing's door, once its chunk is in. */
  rod?(): Pick<NonNullable<typeof GameMethods.fishing>, 'press' | 'release'> | null | undefined;
}
export interface PrimaryInput {
  pressPrimary(button: number, source: PressSource, at?: number): Pressed | undefined;
  releasePrimary(source: PressSource, at?: number): void;
  pressKey(at?: number): void;
  presses(): Partial<Record<PressSource, number>>;
  verbs(): Partial<Record<PressSource, Pressed | null>>;
  remove(): void;
}

export function installPrimaryInput({ performVerb, setState, getState, isInputLive, throwHeavy, letGo, now, rod = () => null }: Deps): PrimaryInput {
  // Presses per source, for the dev test bridge: the e2e F2 case asserts a real tap presses once as 'touch' and never
  // as 'mouse'. One integer per press, not per frame. `verbs` is the verb each source's last press was routed to, null
  // when the router refused it (input dead, no body): a failed click then names the verb it became.
  const presses: Partial<Record<PressSource, number>> = { mouse: 0, touch: 0 };
  const verbs: Partial<Record<PressSource, Pressed | null>> = { mouse: null, touch: null };
  const pressPrimary: PrimaryInput['pressPrimary'] = (button, source, at) => {
    presses[source] = (presses[source] || 0) + 1;
    // A line in the water has the hands: the press strikes and reels (fishing/fishing.js).
    if (button === 0 && isInputLive() && rod()?.press()) { verbs[source] = 'fish'; return 'fish'; }
    const verb = performVerb(button, source);
    verbs[source] = verb ?? null;
    const st = getState();
    // A beast's power (arms/beastPower.ts) is worth letting go at what claws cannot reach yet.
    if (button === 0 && (verb === 'attack' || st.beastFormActive) && !st.voidhandHeld) pressHeavy(now(), source, at);
    return verb;
  };
  // `source` is the input coming up: only the one holding the charge can release it (R9.3 — T's keyup used to end a
  // charge the mouse held).
  const releasePrimary: PrimaryInput['releasePrimary'] = (source, at) => {
    const t = now();
    rod()?.release();
    // A grab made mid-charge fills the hand the heavy would swing with: the charge ends unthrown, as the press refuses one.
    if (!isInputLive() || getState().voidhandHeld) { cancelHeavy(); return; }
    if (releaseHeavy(t, source, at)) throwHeavy(); else letGo?.();
  };
  // T, the melee key (Kevin 2026-06-28), has no verb router: Components swings at its keydown, and the charge is the
  // primary's rule for the 'key' source, counted from the keydown's own time. Its keyup is releasePrimary('key', at).
  const pressKey: PrimaryInput['pressKey'] = (at) => {
    const st = getState();
    if (!st.voidhandHeld) pressHeavy(now(), 'key', at);
  };
  setState({ performVerb, pressPrimary, releasePrimary });
  return {
    pressPrimary,
    releasePrimary,
    pressKey,
    presses: () => ({ ...presses }),
    verbs: () => ({ ...verbs }),
    remove: () => setState({ performVerb: null, pressPrimary: null, releasePrimary: null }),
  };
}

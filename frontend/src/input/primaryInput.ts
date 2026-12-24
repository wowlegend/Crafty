// primaryInput.ts: the primary's press and release, as the game lends them to whatever can let go of a button: the mouse, the T key, the touch layer
// and a controller. A press does what a click does here; one that strikes also begins the great blow, and the release throws it.
import type { GameMethods } from '../GameMethods.ts';
import type { GameState, PressSource, Pressed } from '../store/gameState.ts';
import { pressHeavy, releaseHeavy, cancelHeavy } from '../game/heavyAttack.ts';

interface Deps {
  /** What a click of the mouse's `button` does here (player/keys.ts). With no `by` it is a tap that nobody will let go of. */
  performVerb(button: number, by?: PressSource | 'use'): Pressed | undefined;
  setState(patch: Partial<GameState>): void;
  getState(): Partial<Pick<GameState, 'beastFormActive'>>;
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
  // For the tests' bridge: how often each input pressed, and what its last press came to, null where it was refused.
  const presses: Partial<Record<PressSource, number>> = { mouse: 0, touch: 0 };
  const verbs: Partial<Record<PressSource, Pressed | null>> = { mouse: null, touch: null };
  const pressPrimary: PrimaryInput['pressPrimary'] = (button, source, at) => {
    presses[source] = (presses[source] || 0) + 1;
    // A line in the water has the hands: the press strikes and reels (fishing/fishing.ts).
    if (button === 0 && isInputLive() && rod()?.press()) { verbs[source] = 'fish'; return 'fish'; }
    const verb = performVerb(button, source);
    verbs[source] = verb ?? null;
    const st = getState();
    // A beast's power (arms/beastPower.ts) is worth letting go at what claws cannot reach yet.
    if (button === 0 && (verb === 'attack' || st.beastFormActive)) pressHeavy(now(), source, at);
    return verb;
  };
  // Only the input that holds the charge can release it, and nothing is thrown once a panel or a death has come between.
  const releasePrimary: PrimaryInput['releasePrimary'] = (source, at) => {
    const t = now();
    rod()?.release();
    if (!isInputLive()) { cancelHeavy(); return; }
    if (releaseHeavy(t, source, at)) throwHeavy(); else letGo?.();
  };
  // T swings by itself at its keydown (player/keys.ts): only the charge is begun here.
  const pressKey: PrimaryInput['pressKey'] = (at) => { pressHeavy(now(), 'key', at); };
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

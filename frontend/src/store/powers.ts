// powers.ts: what the player can do beyond a blade: the elements and the runes, the ember that pays for turning into a beast, the beast
// itself, and binding.
import { shallow } from 'zustand/shallow';
import { getBeastForm } from '../game/beasts.ts';
import { accrueBuild, canAfford, clampEmber } from '../game/ember.ts';
import type { SpellId } from '../game/spells.ts';
import { choose, gain, layDown, newBook, offered, swap, type Book as RuneBook, type Choice, wearHeart, wearRune } from '../powers/book.ts';
import type { Curse } from '../powers/curses.ts';
import type { Heart, Place as RunePlace, Rune } from '../powers/runes.ts';
import type { IconName } from '../ui/primitives/Icon.tsx';
import type { AbilityCooldown, Element, GetState, SetState, Slice } from './gameState.ts';

export interface PowersFields {
  /** Whether they can bind monsters (arms/verbGifts.ts). */
  /** Creatures that may be bound at once; 0 before the binding is learned. */
  binds: number;
  runeBook: RuneBook;
  wearRune?: (place: RunePlace, rune: Rune | null) => void;
  wearHeart?: (heart: Heart) => void;
  offerRunes?: () => void;
  takeRune?: (rune: Choice) => void;
  /** What is worn and what is laid aside change places. */
  swapRunes?: () => void;
  /** One with a price is laid down again. */
  layCurse?: (curse: Curse) => void;
  gainRune?: (rune: Rune, tiers?: number) => void;
  activeBeastForm: Element | null;
  abilityCooldowns: { snare: AbilityCooldown | null };
  /** How much of the awakened Heart's time is left, 1 to 0, or null while none is awake (player/mirror.ts). */
  heartLeft: number | null;
  /** Rounds beside the vitals (ui/hud/Vitals.tsx). */
  powers: { id: string; icon: IconName; label: string }[];
  activeSpell: SpellId;
}
export interface PowersTakes {
  gainEmber: [ember: number];
  spendEmber: [ember: number];
  setBeastFormActive: [on: boolean, form?: Element | null];
  setBeastCharging: [on: boolean];
  enterBeastForm: [element: Element];
  setAbilityCooldowns: [cooldowns: PowersFields['abilityCooldowns']];
  setActiveSpell: [spell: SpellId];
}

export const powers = (set: SetState, get: GetState) => ({
  // The book (powers/book.ts): the elements, the runes found and worn, the Heart, and the choices still to make.
  runeBook: newBook(),
  wearRune: (place, rune) => set((s) => ({ runeBook: wearRune(s.runeBook, place, rune) })),
  wearHeart: (heart) => set((s) => ({ runeBook: wearHeart(s.runeBook, heart) })),
  // The first choice that is owed shows its three runes, the same three until one is taken.
  offerRunes: () => set((s) => ({ runeBook: offered(s.runeBook, s.level) })),
  takeRune: (rune) => set((s) => ({ runeBook: offered(choose(s.runeBook, rune, s.level), s.level) })),
  swapRunes: () => set((s) => ({ runeBook: swap(s.runeBook, s.level) })),
  layCurse: (curse) => set((s) => ({ runeBook: layDown(s.runeBook, curse, s.level) })),
  gainRune: (rune, tiers = 1) => set((s) => ({ runeBook: gain(s.runeBook, rune, s.level, tiers) })),
  // The rounds beside the vitals for what is earned (ui/hud/Vitals.tsx).
  powers: [],
  activeSpell: 'fireball',
  setActiveSpell: (spell) => set({ activeSpell: spell }),
  // How many creatures may be bound at once: a gift of level 4 (arms/verbGifts.ts), 0 before it.
  binds: 0,
  // The snare's rest, written a few times a second (player/mirror.ts), for the touch button's sweep.
  abilityCooldowns: { snare: null },
  setAbilityCooldowns: (m) => set((s) => (shallow(s.abilityCooldowns.snare, m.snare) ? s : { abilityCooldowns: m })),

  // Ember (game/ember.ts), the one meter: a day's kills fill it, and its building up to the day's allowance; the roar spends it; dawn
  // empties it, on the clock's own crossing (night.ts setGameTime). A gain that changes nothing returns the same state, so nobody is told.
  ember: 0,
  heartLeft: null,
  emberBuildDay: { night: 0, built: 0 },
  gainEmber: (n) => set((s) => {
    const ember = clampEmber(s.ember + n);
    return ember === s.ember ? s : { ember };
  }),
  // A price that was met when a verb began may no longer be when it lands: this asks again, and takes nothing rather than sell for less.
  spendEmber: (cost) => {
    if (!canAfford(get().ember, cost)) return false;
    set((s) => ({ ember: clampEmber(s.ember - cost) }));
    return true;
  },
  accrueBuildEmber: () => set((s) => {
    const r = accrueBuild(s.ember, s.emberBuildDay, s.nightCount, s.isDay);
    return r.ember === s.ember && r.record === s.emberBuildDay ? s : { ember: r.ember, emberBuildDay: r.record };
  }),

  // The beast. Never saved, so a load and a rise are always as a person. player/roar.ts hears `activeBeastForm` change and gives the body its
  // shape; every way out goes through exitBeastForm.
  beastFormActive: false,
  activeBeastForm: null,
  setBeastFormActive: (active, form = null) => set({ beastFormActive: !!active, activeBeastForm: active ? (form ?? null) : null }),
  isBeastFormActive: () => get().beastFormActive,
  // The roar is held and the change is on its way.
  beastCharging: false,
  setBeastCharging: (v) => set({ beastCharging: !!v }),
  enterBeastForm: (element) => {
    if (!getBeastForm(element) || !get().isAlive || get().beastFormActive) return false;
    get().setBeastFormActive(true, element);
    return true; // the caller spends the roar's ember only on a real transform, never on a rejected enter
  },
  exitBeastForm: () => {
    if (!get().beastFormActive && get().activeBeastForm == null) return;
    get().setBeastFormActive(false, null);
  },
}) satisfies Slice;

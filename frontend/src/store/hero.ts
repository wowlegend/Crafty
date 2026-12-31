// hero.ts: the player's level, their health and their mana, and what a blow does to them.
import { safeMs, spares } from '../game/newcomer.ts';
import { GameMethods } from '../GameMethods.ts';
import { fightHurts } from '../fight/hurts.ts';
import { formHide } from '../game/beasts.ts';
import { hitDirection } from '../game/damageDirection.ts';
import { FRESH_CAPS, statsWith } from '../game/equipment.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { ownChild } from '../game/heroes.ts';
import { hurtStopMs } from '../game/hurtFeel.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { deriveMaxStats, xpForLevel } from '../game/progression.ts';
import { FLASK } from '../game/flasks.ts';
import { glassTaken } from '../game/relics.ts';
import { worldNow } from '../game/clock.ts';
import { atLevel } from '../powers/book.ts';
import type { Place } from '../types/place.ts';
import { mitigateDamage } from '../combat/damage.ts';
import type { Amount, GetState, Published, SetState, Slice } from './gameState.ts';

/** How long one attacker waits before it can hurt the player again. */
const DAMAGE_LOCKOUT_MS = 500;
/** A monster's own arm times its blows itself, and the second swipe of a double comes a third of a second after the first
 *  (game/mobMoves.ts `then`): only one told twice is refused. */
const SWIPE_LOCKOUT_MS = 250;

/** What of their health a friend's hand gives back to one who fell. */
const LIFTED_HEALTH = 0.4;

export interface HeroFields {
  isPlayerInvincible: Published<() => boolean>;
  /** The last hit taken: where it came from, as an angle to the view, and when. */
  lastHitDir: { angle: number | null; t: number } | null;
  lastHurtAt: number | null;
  damageLockouts: Record<string, number>;
  /** The flasks still full (game/flasks.ts), and until when one is being drunk, world; how often each great one has beaten them since they last won. */
  flasks: number;
  drinkingUntil: number;
  fellTo: Readonly<Record<string, number>>;
  /** Whether they last rose by a friend's hand, where they lay (net/lift.ts), and not at a fire. */
  liftedUp: boolean;
}
export interface HeroTakes {
  grantXP: [xp: number, reason?: string];
  setMana: Amount;
  /** `source` is told to the player; `from` turns the hurt mark toward it; hits with one `key` are held to its lockout. */
  damagePlayer: [amount: number, source?: string, from?: Place | null, key?: string | null];
  healPlayer: [amount: number];
  restoreMana: [amount: number];
  useMana: [amount: number];
  respawn: [lifted?: boolean];
}

export const hero = (set: SetState, get: GetState) => ({
  level: 1,
  currentXP: 0,
  totalXP: 0,
  grantXP: (amount, _reason = 'Action') => set((state) => {
    let level = state.level;
    let currentXP = state.currentXP + (amount || 0);
    const totalXP = state.totalXP + (amount || 0);
    let leveledUp = false;
    while (currentXP >= xpForLevel(level)) {
      currentXP -= xpForLevel(level);
      level += 1;
      leveledUp = true;
    }
    const effective = statsWith(level, state.equipment);
    const { maxHealth, maxMana } = deriveMaxStats(level, effective);
    return {
      level, currentXP, totalXP, maxHealth, maxMana,
      // The dead rise to the new caps (respawn), and their bar stays empty behind the screen that says they fell.
      ...(leveledUp && state.isAlive ? { playerHealth: maxHealth, mana: maxMana } : null),
      ...(leveledUp ? { runeBook: atLevel(state.runeBook, state.level, level) } : null),
    };
  }),
  getEffectiveAttributes: () => {
    const state = get();
    return statsWith(state.level, state.equipment);
  },

  playerHealth: FRESH_CAPS.maxHealth,
  maxHealth: FRESH_CAPS.maxHealth,
  mana: FRESH_CAPS.maxMana,
  maxMana: FRESH_CAPS.maxMana,
  isAlive: true,
  setMana: (manaArg) => set((state) => ({ mana: typeof manaArg === 'function' ? manaArg(state.mana) : manaArg })),
  healPlayer: (amount) => {
    const state = get();
    if (!state.isAlive) return;
    set({ playerHealth: Math.min(state.playerHealth + amount, state.maxHealth) });
  },
  restoreMana: (amount) => {
    const state = get();
    if (!state.isAlive) return;
    set({ mana: Math.min(state.mana + amount, state.maxMana) });
  },
  useMana: (cost) => {
    const state = get();
    if (state.riftPowers?.free) return true; // a law of the Lantern Road
    if (state.mana >= cost) {
      set({ mana: Math.max(0, state.mana - cost) });
      return true;
    }
    return false;
  },

  flasks: FLASK.most,
  drinkingUntil: 0,
  fellTo: {},

  // When they last rose, or came in from the title: nothing hurts them for a while after (game/newcomer.ts).
  _spawnTime: Date.now(),
  liftedUp: false,
  respawn: (lifted = false) => {
    const state = get();
    // They rise at a fire, whole and with their flasks full; or where they lay, with a friend's hand and what strength that gives.
    set(lifted ? { playerHealth: Math.max(1, Math.round(state.maxHealth * LIFTED_HEALTH)), isAlive: true, liftedUp: true }
      : { playerHealth: state.maxHealth, mana: state.maxMana, isAlive: true, liftedUp: false, flasks: FLASK.most });
    set({ _spawnTime: Date.now() });
  },
  // Lent by a roll for as long as nothing hurts them in it (player/dodge.ts).
  isPlayerInvincible: () => false,
  // The last blow each attacker landed. By attacker and not one for the world: six monsters on their own rests would land the blows of one.
  damageLockouts: {},
  // The last hit: the way it came from, null for one with no source, and when, which is what tells the camera and the HUD of a new one. And
  // when it was on the world's clock: calm is counted from there, so a frozen world holds it.
  lastHitDir: null,
  lastHurtAt: null,
  damageFlash: false,
  screenShake: 0,
  // `sourceKey` is who struck, for the lockout; `source` is what is said of it, and stands in where there is no key.
  damagePlayer: (amount, source = 'unknown', sourcePos = null, sourceKey = null) => {
    const state = get();
    // A filmed moment costs nobody a heart, nor does a journey, the world runs on behind the title, and friends' behind the ending. A friendly
    // battle keeps nobody from a real blow: the first one breaks it off (net/duelRun.ts).
    if (!state.isAlive || state.atTitle || state.missionShot || state.journey || state.endingPending) return;
    // Nothing hurts a child: it breaks on the light she carries, seen and heard no oftener than one striker's blows are.
    if (ownChild()) {
      const at = Date.now(), by = sourceKey || source;
      if (at - (state.damageLockouts[by] || 0) < DAMAGE_LOCKOUT_MS) return;
      set({ damageLockouts: { ...state.damageLockouts, [by]: at } });
      const p = playerPoint(state.gameCamera?.position ?? state.playerPosition);
      state.triggerGPUSparks?.({ x: p.x, y: p.y - 0.6, z: p.z }, '#FFD98A', 22, 'arcane');
      state.playSpatialSound?.('rune', [p.x, p.y - 0.6, p.z], 1.5, 20);
      return;
    }
    if (state.isPlayerInvincible?.()) {
      if (import.meta.env.DEV) console.log(`[i-frames] Damage ignored (source: ${source})`);
      return;
    }

    const now = Date.now();
    if (now - get()._spawnTime < safeMs()) return;
    const key = sourceKey || source;
    const lockouts = state.damageLockouts || {};
    if (now - (lockouts[key] || 0) < (source === 'melee' ? SWIPE_LOCKOUT_MS : DAMAGE_LOCKOUT_MS)) return;

    // The new fight (fight/playerFight.ts): a guard, a parry, or a blow that lands, which holds the two who meet and not the world.
    const through = fightHurts.receive?.(amount, source, sourcePos, key, state.maxHealth) ?? null;
    if (through !== null) amount *= through;
    if (through === 0) { set({ damageLockouts: { ...lockouts, [key]: now } }); return; }

    const effective = state.getEffectiveAttributes();
    const wound = mitigateDamage(effective, amount * spares(state.level) * glassTaken(state) * formHide(state.beastFormActive ? state.activeBeastForm : null));
    const borne = wound > 0 ? GameMethods.powers?.bears(wound) ?? wound : wound;
    const finalDamage = borne > 0 ? GameMethods.gifts?.bears(borne, source, sourcePos) ?? borne : borne; // a lord's gift, worn (arms/lordGifts.ts)
    // All of it met the shield (powers/ward.ts).
    if (wound > 0 && finalDamage <= 0) { set({ damageLockouts: { ...lockouts, [key]: now } }); return; }

    if (import.meta.env.DEV) {
      const armor = effective.armor || 0;
      const dr = armor / (armor + 100);
      console.log(`[hit] Player hit by ${source}: raw damage ${amount} -> mitigated to ${finalDamage} (Armor: ${armor}, DR: ${Math.round(dr * 100)}%)`);
    }

    // From where the player is now: `playerPosition` is five times a second and in whole metres, which beside a monster is a hit from the
    // wrong side.
    const dir = sourcePos ? hitDirection(playerPoint(state.gameCamera?.position ?? state.playerPosition), sourcePos, state.gameCamera?.rotation?.y) : null;
    // A blow taken stops the world for as long as it cost (game/hurtFeel.ts): nothing for one the armour took whole.
    const stopMs = through === null ? hurtStopMs(finalDamage, state.maxHealth) : 0;
    set({
      damageLockouts: { ...lockouts, [key]: now },
      damageFlash: true,
      screenShake: through === null ? finalDamage / 10 : 0,
      lastHitDir: { angle: dir ?? null, t: now },
      lastHurtAt: worldNow(),
    });
    if (stopMs > 0) get().triggerHitstop(stopMs);
    setTimeout(() => { set({ damageFlash: false, screenShake: 0 }); }, 200);

    const newHealth = Math.max(0, state.playerHealth - finalDamage);
    // A fall in the Ember Rift ends the run and not the player (missions/rift/run.ts).
    if (newHealth <= 0 && (GameMethods.mission?.catches?.(key) || GameMethods.gifts?.catches())) return;
    set({ playerHealth: newHealth });
    emit(EVENTS.playerHurt, key, amount);

    if (newHealth <= 0) {
      // A roar on its way ends with the death, in the same write, or its glow shows for a frame over the dead.
      set({ isAlive: false, beastCharging: false });
      get().exitBeastForm();
      get().playDefeatSound?.();
    }
    get().playHitSound?.();
  },
}) satisfies Slice;

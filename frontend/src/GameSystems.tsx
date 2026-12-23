import { useShallow } from 'zustand/react/shallow';
import React, { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import type { SpellId } from './game/spells.ts';
import type { GameState } from './store/gameState.ts';
import { useGameStore } from './store/useGameStore.jsx';
import { MAGIC } from './theme/tokens.js';
import { isWorldFrozenNow, worldNow } from './game/worldClock.ts';
import { getStance } from './game/combatStance.ts';
import { regenTick, REGEN_PERIOD_MS } from './game/vitality.ts';


type Vitals = Pick<GameState, 'playerHealth' | 'maxHealth' | 'mana' | 'maxMana' | 'isAlive' | 'damagePlayer' | 'healPlayer' | 'useMana' | 'respawn'> & Partial<Pick<GameState, 'damageFlash' | 'screenShake'>>;
const GameSystemsContext = createContext<Vitals | undefined>(undefined);

export const useGameSystems = (): Vitals => {
    const context = useContext(GameSystemsContext);
    if (!context) {
        return {
            playerHealth: 100,
            maxHealth: 100,
            mana: 100,
            maxMana: 100,
            isAlive: true,
            damagePlayer: () => { },
            healPlayer: () => { },
            useMana: () => true,
            respawn: () => { },
        };
    }
    return context;
};

export const GameSystemsProvider = ({ children }: { children?: ReactNode }) => {
    const gameState = useGameStore(useShallow(state => ({
        playerHealth: state.playerHealth,
        maxHealth: state.maxHealth,
        isAlive: state.isAlive,
        damageFlash: state.damageFlash,
        screenShake: state.screenShake,
        mana: state.mana,
        maxMana: state.maxMana,
        setPlayerHealth: state.setPlayerHealth,
        setMaxHealth: state.setMaxHealth,
        setIsAlive: state.setIsAlive,
        setDamageFlash: state.setDamageFlash,
        setScreenShake: state.setScreenShake,
        setMana: state.setMana,
        setMaxMana: state.setMaxMana,
        damagePlayer: state.damagePlayer,
        healPlayer: state.healPlayer,
        useMana: state.useMana,
        respawn: state.respawn
    })));
    const { playerHealth, maxHealth, isAlive, damageFlash, screenShake, mana, maxMana } = gameState;

    const manaRegenTimer = useRef<ReturnType<typeof setInterval>>(undefined);

    // getMaxHealthBonus, getSpellDamageMultiplier, attributes, equipment and getEffectiveAttributes are not on this
    // context: nothing reads them (its only consumer forwards the whole object to useInputManager and to <HUD>, and
    // neither names those keys). Level still scales spell damage through the intellect each level adds
    // (game/progression.js levelAttributes), and progression.js carries the (lv-1)*10 health term. eslint and knip cannot
    // see an unread value placed in an object literal, so a key added back needs a reader. Selecting `equipment` or
    // `attributes` here would also re-render the provider on every equip, unequip, attribute spend and level-up (they are
    // replaced immutably, so useShallow's reference compare fails), refresh `value` and re-render <HUD> and the input
    // manager for a value none of them read.
    //
    // The names do appear in src/ui/menu/GearPage.jsx, which builds its own useGameStore(useShallow(...)) with the same keys
    // and never references GameSystemsContext.

    // Initialize spawn time to prevent instant fall damage when chunks generate
    useEffect(() => {
        useGameStore.setState({ _spawnTime: Date.now() });
    }, []);

    // Mana regeneration - FAST REGEN for action combat. Held with the world, so a pause is not a free refill.
    useEffect(() => {
        let last: number | null = null;
        manaRegenTimer.current = setInterval(() => {
            if (isWorldFrozenNow()) { last = null; return; }
            // Ten a second of play, whatever the machine's ticks come at.
            const now = performance.now(), s = last === null ? 1 : Math.min((now - last) / 1000, 5);
            last = now;
            const state = useGameStore.getState();
            if (state.isAlive) {
                state.setMana(prev => Math.min(prev + 10 * s, state.maxMana));
            }
        }, 1000);
        return () => clearInterval(manaRegenTimer.current);
    }, []);

    // Health comes back on calm (game/vitality.js, W3-A V2): 6 HP a second of world time once no threat is near and no
    // hit has landed for 4 s of world time, credited by the world time each tick covers. Held with the world, like the
    // mana above: a held tick credits nothing and the next one counts from the release.
    useEffect(() => {
        let last: number | null = null;
        let carry = 0;
        const id = setInterval(() => {
            if (isWorldFrozenNow()) { last = null; return; }
            const now = worldNow();
            const state = useGameStore.getState();
            const r = regenTick(carry, { now, last, lastHurtAt: state.lastHurtAt, stance: getStance(),
                isAlive: state.isAlive, playerHealth: state.playerHealth, maxHealth: state.maxHealth });
            last = now;
            carry = r.carry;
            if (r.hp > 0) state.healPlayer(r.hp);
        }, REGEN_PERIOD_MS);
        return () => clearInterval(id);
    }, []);

    const value = {
        playerHealth,
        maxHealth,
        mana,
        maxMana,
        isAlive,
        damageFlash,
        screenShake,
        damagePlayer: gameState.damagePlayer,
        healPlayer: gameState.healPlayer,
        useMana: gameState.useMana,
        respawn: gameState.respawn,
    };

    return (
        <GameSystemsContext.Provider value={value}>
            {children}
        </GameSystemsContext.Provider>
    );
};
// B2 spell-color unify: the wand/spell indicator hue derives from the canonical MAGIC
// palette (theme/tokens), the one element-color SoT. Was legacy-drifted (#FF4500 etc.).
export const SPELL_COLORS: Readonly<Record<SpellId, string>> = {
    fireball: MAGIC.fire,
    iceball: MAGIC.ice,
    lightning: MAGIC.lightning,
    arcane: MAGIC.arcane,
};

export const SPELL_MANA_COSTS: Readonly<Record<SpellId, number>> = {
    fireball: 15,
    iceball: 12,
    lightning: 25,
    arcane: 18,
};

// (A dead re-export of solveMeleeDamage / solveSpellDamage / mitigateDamage from utils/combat lived
// here. Components.jsx and EnhancedMagicSystem.jsx both import them from utils/combat directly, so
// this barrel offered a second path to the same three functions that nothing used.)

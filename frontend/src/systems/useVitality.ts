// useVitality.ts: mana and health coming back by themselves. Nothing here is drawn, and nothing that is drawn hangs from it: the bars read
// the store (ui/hud/Vitals.tsx), so a second's mana redraws them and not the whole screen.
import { useEffect } from 'react';
import { getStance } from '../game/combatStance.ts';
import { REGEN_PERIOD_MS, regenTick } from '../game/vitality.ts';
import { isWorldFrozenNow, worldNow } from '../game/worldClock.ts';
import { bonds } from '../powers/on.ts';
import { useGameStore } from '../store/useGameStore.tsx';

export function useVitality() {
    // A fall before the land is there does no harm.
    useEffect(() => { useGameStore.setState({ _spawnTime: Date.now() }); }, []);

    // Mana regeneration - FAST REGEN for action combat. Held with the world, so a pause is not a free refill.
    useEffect(() => {
        let last: number | null = null;
        const id = setInterval(() => {
            if (isWorldFrozenNow()) { last = null; return; }
            // Ten a second of play, whatever the machine's ticks come at.
            const now = performance.now(), s = last === null ? 1 : Math.min((now - last) / 1000, 5);
            last = now;
            const state = useGameStore.getState();
            if (state.isAlive && state.mana < state.maxMana) state.setMana(prev => Math.min(prev + 10 * s, state.maxMana));
        }, 1000);
        return () => clearInterval(id);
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
            // Cold Ash (powers/curses.ts): rest mends nothing.
            if (r.hp > 0 && !(bonds.on && state.runeBook.curses?.includes('ash'))) state.healPlayer(r.hp);
        }, REGEN_PERIOD_MS);
        return () => clearInterval(id);
    }, []);
}

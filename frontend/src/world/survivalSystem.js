// survivalSystem.js — the day/night survival hook (extracted from AdvancedGameFeatures S3-M4 p2:
// same nightCount-single-SoT + dawn-reward behavior; mounted once in App). It deliberately
// does NOT write dangerLevel (the boss bridge is the sole dangerLevel writer — siege-gates locks this).
import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { siegeWarning } from '../game/dayNight.js';
import { EVENTS, on } from '../game/eventBus.js';
import { isBloodNight } from '../game/bloodMoon.js';
import { tallyOf } from '../game/bloodTally.ts';
import { resolveDawn } from './dawnSurvival.js';

// The nightfall and dawn notices go to the one notification channel (ui/notifications.js) as dictionary keys.
const notify = (notice, type) => useGameStore.getState().addNotification?.(notice.key, type, { vars: notice.vars });

const isBloodMoon = (night) => isBloodNight(useGameStore.getState().worldSeed ?? 0, night);

export const useSurvivalMode = (isDay) => {
    // nightCount is the STORE's single source of truth (lifted out of local useState in M3b) so the spawn system
    // (SimplifiedNPCSystem -> siegeParams) reads the same value; this hook reads it at the edge only (getState).
    const prevIsDay = useRef(true);

    // Night falls: a NUMBERED, tiered warning, so the siege has a readable ladder. On the clock's nightfall event, never
    // the isDay edge, which a load into night also flips (W3-A N5): the night it names is the one the crossing counted.
    useEffect(() => on(EVENTS.nightfall, (night) => notify(isBloodMoon(night) ? { key: 'notice.blood.night', vars: { n: night } } : siegeWarning(night), 'danger')), []);

    useEffect(() => {
        if (!prevIsDay.current && isDay) {
            // This edge fires on a load as well as a dawn, so nothing that must happen only at a real dawn belongs here
            // (the ember bar empties in setGameTime, on the clock's crossing).
            // Dawn: reward surviving the night just passed. nightCount was bumped at
            // nightfall, so it equals the night survived. grantDawnReward guards
            // once-per-night INTERNALLY (via the persisted lastRewardedNight), so a
            // re-fired transition, a hook remount, or a reload mid-run cannot double-grant.
            // resolveDawn owns the DECISION (credit the survive_nights quest once per genuinely-survived
            // night, gated on the grant descriptor so a re-fired/duplicate dawn cannot double-count) + the
            // notice. grantDawnReward is injected — it carries the grant side effect AND the persisted
            // once-per-night guard (null on remount/reload). Behavioral seam: world/dawnSurvival.test.js.
            const state = useGameStore.getState();
            const { creditSurvivedNight, notices } = resolveDawn(
                state.nightCount,
                state.grantDawnReward,
                isBloodMoon(state.nightCount) ? tallyOf(state) : null,
            );
            if (creditSurvivedNight) useGameStore.getState().onNightSurvived?.();
            for (const notice of notices) notify(notice, notice.type ?? 'warn');
        }

        prevIsDay.current = isDay;
    }, [isDay]);

    // NOTE: night does NOT write dangerLevel. A night->dangerLevel(1) write could stomp an
    // active boss's dangerLevel=2 at a dusk/dawn transition (the boss bridge below is the
    // SOLE dangerLevel writer). Night's LOOK is the clock's: render/colourScript.js keys a
    // moonlit night on the sun's elevation, and the mood is only the danger overlay
    // (moodTarget does not floor night at 1). Night danger is delivered by the escalating siege spawn-ramp
    // (siegeParams); a siege-night overlay needs a siege signal the mood does not have yet
    // (roadmap move 10). The obsidian mood (level 2) stays the BOSS signature.

};

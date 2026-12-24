// survivalSystem.ts — the day/night survival hook (extracted from AdvancedGameFeatures S3-M4 p2:
// same nightCount-single-SoT + dawn-reward behavior; mounted once in App). It deliberately
// does NOT write dangerLevel (the boss bridge is the sole dangerLevel writer — siege-gates locks this).
import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import type { NoticeKind, NoticeVars } from '../store/gameState.ts';
import { siegeWarning } from '../game/dayNight.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { resolveDawn } from './dawnSurvival.ts';
import type { Line } from '../i18n/i18n.ts';

// The nightfall and dawn notices go to the one notification channel (ui/notifications.ts) as dictionary keys.
const notify = (notice: { key: Line; vars?: NoticeVars }, type: NoticeKind) => useGameStore.getState().addNotification?.(notice.key, type, { vars: notice.vars });

export const useSurvivalMode = (isDay: boolean) => {
    // nightCount is the STORE's single source of truth (lifted out of local useState in M3b) so the spawn system
    // (SimplifiedNPCSystem -> siegeParams) reads the same value; this hook reads it at the edge only (getState).
    const prevIsDay = useRef(true);

    // Night falls: a NUMBERED, tiered warning, so the siege has a readable ladder. On the clock's nightfall event, never
    // the isDay edge, which a load into night also flips (W3-A N5): the night it names is the one the crossing counted.
    // A blood moon's own line is the night chunk's (night/nightStrings.ts), like all it brings.
    useEffect(() => on(EVENTS.nightfall, (night) => {
        const { bloodViews, worldSeed } = useGameStore.getState();
        notify(bloodViews && isBloodNight(worldSeed ?? 0, night) ? { key: 'notice.blood.night', vars: { n: night } } : siegeWarning(night), 'danger');
    }), []);

    useEffect(() => {
        if (!prevIsDay.current && isDay) {
            // This runs on a load as well as at a dawn. grantDawnReward pays once a night by itself (the saved lastRewardedNight), and the quest is
            // credited on its answer (dawnSurvival.ts).
            const { creditSurvivedNight, notice } = resolveDawn(
                useGameStore.getState().nightCount,
                useGameStore.getState().grantDawnReward,
            );
            if (creditSurvivedNight) useGameStore.getState().onNightSurvived?.();
            notify(notice, 'warn');
        }

        prevIsDay.current = isDay;
    }, [isDay]);

    // Night does not write dangerLevel: the boss's bridge below is its one writer, and a dusk would stomp an active boss's 2.

};

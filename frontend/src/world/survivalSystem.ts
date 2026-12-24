// survivalSystem.ts: what a dusk and a dawn do for the player: the night's warning, and the reward for one survived. Mounted once in App.
// It does not write dangerLevel: the boss's bridge is its one writer, and a dusk would stomp an active boss's 2.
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
    const prevIsDay = useRef(true);

    // Night falls: a warning that counts the nights and grows with them. On the clock's nightfall event, never the isDay
    // edge, which a load into night also flips: the night it names is the one the crossing counted. A blood moon's own
    // line is the night chunk's (night/nightStrings.ts).
    useEffect(() => on(EVENTS.nightfall, (night) => {
        const { bloodViews, worldSeed } = useGameStore.getState();
        notify(bloodViews && isBloodNight(worldSeed ?? 0, night) ? { key: 'notice.blood.night', vars: { n: night } } : siegeWarning(night), 'danger');
    }), []);

    useEffect(() => {
        if (!prevIsDay.current && isDay) {
            // This runs on a load as well as at a dawn. grantDawnReward pays once a night by itself (the saved lastRewardedNight), and the quest is
            // credited on its answer (dawnSurvival.ts).
            const { nightCount, grantDawnReward } = useGameStore.getState(), { reward, notice } = resolveDawn(nightCount, grantDawnReward);
            if (reward) useGameStore.getState().onNightSurvived?.();
            notify(notice, 'warn');
        }

        prevIsDay.current = isDay;
    }, [isDay]);
};

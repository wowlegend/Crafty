// survivalSystem.ts — the day/night survival hook (extracted from AdvancedGameFeatures S3-M4 p2:
// same nightCount-single-SoT + dawn-reward behavior; mounted once in App). It deliberately
// does NOT write dangerLevel (the boss bridge is the sole dangerLevel writer — siege-gates locks this).
import { useEffect, useRef } from 'react';
import { amongStrangers } from '../net/company.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { NoticeKind, NoticeVars } from '../store/gameState.ts';
import { siegeWarning } from '../game/dayNight.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { isBloodNight } from '../game/bloodMoon.ts';
import { resolveDawn } from './dawnSurvival.ts';
import type { Line } from '../i18n/i18n.ts';

// The nightfall and dawn notices go to the one notification channel (ui/notifications.js) as dictionary keys.
const notify = (notice: { key: Line; vars?: NoticeVars }, type: NoticeKind) => useGameStore.getState().addNotification?.(notice.key, type, { vars: notice.vars });

export const useSurvivalMode = (isDay: boolean) => {
    // nightCount is the STORE's single source of truth (lifted out of local useState in M3b) so the spawn system
    // (SimplifiedNPCSystem -> siegeParams) reads the same value; this hook reads it at the edge only (getState).
    const prevIsDay = useRef(true);

    // Night falls: a NUMBERED, tiered warning, so the siege has a readable ladder. On the clock's nightfall event, never
    // the isDay edge, which a load into night also flips (W3-A N5): the night it names is the one the crossing counted.
    // A blood moon's own line is the night chunk's (night/nightStrings.js), like all it brings.
    useEffect(() => on(EVENTS.nightfall, (night) => {
        const { bloodViews, worldSeed } = useGameStore.getState();
        notify(bloodViews && isBloodNight(worldSeed ?? 0, night) ? { key: 'notice.blood.night', vars: { n: night } } : siegeWarning(night), 'danger');
    }), []);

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
            const { creditSurvivedNight, notice } = resolveDawn(
                useGameStore.getState().nightCount,
                (night) => useGameStore.getState().grantDawnReward(night, amongStrangers()),
            );
            if (creditSurvivedNight) useGameStore.getState().onNightSurvived?.();
            notify(notice, 'warn');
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

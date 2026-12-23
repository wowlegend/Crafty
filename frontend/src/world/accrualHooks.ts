// accrualHooks.ts — the ember kill-bus bridge, mounted once in App: a non-R3F useEffect subscription to the mob-kill
// bus. Only the player's own kills pay (an ally's or a hazard's would fill the bar while the player stood idle), and
// never under capture. What a kill pays by day and by night is emberForKill's, the one place it is written.
import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { isCaptureMode } from '../devtest/captureMode.js';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { emberForKill } from '../game/ember.ts';

export const useEmberAccrual = () => {
    useEffect(() => subscribeMobKill((mobType, _pos, source) => {
        const s = useGameStore.getState();
        if (source === 'player' && !isCaptureMode()) s.gainEmber(emberForKill(mobType, s.isDay));
    }), []);
};

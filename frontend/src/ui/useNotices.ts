// useNotices.ts: the lines at the side of the screen: which are said, which join one that is up, and which wait for play.
import { create } from 'zustand';
import { useCallback, useEffect, useRef } from 'react';
import { gameIsUp } from '../input/inputLive.ts';
import { useActiveInput } from '../input/useActiveInput.ts';
import type { AddNotification, NoticeKind, NoticeOptions } from '../store/gameState.ts';
import { settled } from '../game/road.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { hudModeNow, useHudMode } from './hudLayout.ts';
import { WAIT_MS, admits, hushed, joined, joins, lifeOf, toNotification, waits, type Notification } from './notifications.ts';

type Notice = ReturnType<typeof toNotification> & { id: number; timestamp: number };

/** The lines that are up, for whoever draws them (ui/hud/News.tsx). */
export const useShownNotices = create<{ notices: readonly Notice[] }>()(() => ({ notices: [] }));

/** On an upright phone what a villager says stands where the news does (theme/hud.css .says), and stays three times as long: the news
 *  waits for it. What answers a press or a pickup is for now or never. */
const spokenOver = (n: Notification, card: unknown) => !!card && !!n.key && n.type !== 'loot' && hudModeNow() === 'phone';

const tellLater = (n: Notification) => { const s = useGameStore.getState(); return waits(n, s.coach || s.missionCard, !settled(s)) || spokenOver(n, s.spineCard); };

/** One a page: the quest log mounts it and publishes `addNotification` to the store, which is how everything else speaks. */
export function useNotices() {
    const notifications = useShownNotices((s) => s.notices);
    const leaving = useRef(new Map<number, ReturnType<typeof setTimeout>>()); // id -> the timer that takes it down
    const notifId = useRef(0);
    // The one notification channel (ui/notifications.js): a dictionary key or a plain string; a key is dropped when the
    // same one showed inside one toast's life.
    const recentNotifications = useRef(new Map<string, number>());
    // What waits its turn. The stack is drawn in play alone (HUD.jsx), so a notice raised before play's first moment, at the
    // title or over the waking world, waits for it: it lived its four seconds unseen, and what a load owes is said once. So does
    // what a new player's first fight holds back.
    const waiting = useRef<Parameters<AddNotification>[]>([]);
    const begun = useRef(false);
    const addNotification: AddNotification = useCallback((message: string, type: NoticeKind = 'info', opts: NoticeOptions = {}) => {
        const n = toNotification(message, type, opts);
        const state = useGameStore.getState(), { coach, atTitle, gameStarted } = state;
        if (hushed(n, coach, !settled(state))) return;
        if (tellLater(n) || (!begun.current && (atTitle || gameStarted))) {
            // The same news twice in the wait is one line, in its latest words.
            if (n.dedupe != null) waiting.current = waiting.current.filter((w) => toNotification(...w).dedupe !== n.dedupe);
            waiting.current.push([message, type, opts]);
            return;
        }
        const now = Date.now();
        if (!admits(recentNotifications.current, n.dedupe, now)) return;
        if (n.dedupe != null) recentNotifications.current.set(n.dedupe, now);
        const shown = useShownNotices.getState().notices;
        const twin = joins(shown, n);
        const id = twin ? twin.id : notifId.current++;
        const next = twin ? shown.map((x) => (x === twin ? joined(x, n) : x)) : [...shown, { id, ...n, timestamp: now }];
        useShownNotices.setState({ notices: next });
        clearTimeout(leaving.current.get(id));
        leaving.current.set(id, setTimeout(() => {
            leaving.current.delete(id);
            useShownNotices.setState((s) => ({ notices: s.notices.filter((x) => x.id !== id) }));
        }, lifeOf(n)));
    }, []);
    useEffect(() => { const timers = leaving.current; return () => { timers.forEach(clearTimeout); useShownNotices.setState({ notices: [] }); }; }, []);
    const active = useActiveInput();
    const inPlay = useGameStore((s) => s.isSpawnChunkLoaded && gameIsUp(s, active)); // on touch `active` stays true behind a page
    const phone = useHudMode() === 'phone';
    const coached = useGameStore((s) => !!s.coach || !!s.missionCard || s.showCrates || (phone && !!s.spineCard));
    const calm = useGameStore(settled);
    useEffect(() => {
        if (inPlay) begun.current = true;
        // Only in play: a panel hides the lines, and one told behind it is gone.
        if (!inPlay || coached) return undefined;
        // One after another: together they would share the one four seconds.
        const next = () => {
            // A rune chosen in the meantime (the menu's page is open to anyone) is no longer one to choose.
            if (!useGameStore.getState().runeBook.owed.length) waiting.current = waiting.current.filter(([message]) => message !== 'notice.rune');
            const i = waiting.current.findIndex(([message, type, opts]) => !tellLater(toNotification(message, type, opts)));
            if (i < 0) return false;
            addNotification(...waiting.current.splice(i, 1)[0]!);
            return true;
        };
        if (!next()) return undefined;
        const id = setInterval(() => { if (!next()) clearInterval(id); }, WAIT_MS);
        return () => clearInterval(id);
    }, [inPlay, coached, calm, addNotification]);
    return { notifications, addNotification };
}

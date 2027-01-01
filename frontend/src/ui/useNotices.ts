// useNotices.ts: the lines at the side of the screen: which are said, which join one that is up, and which wait for play.
import { create } from 'zustand';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { gameIsUp } from '../input/inputLive.ts';
import { getInput } from '../input/inputState.ts';
import { useActiveInput } from '../input/useActiveInput.ts';
import type { AddNotification, GameState, NoticeKind, NoticeOptions } from '../store/gameState.ts';
import { CRATE } from '../game/crates.ts';
import { settled } from '../game/road.ts';
import { leadsWorld } from '../net/company.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { inTrouble } from '../store/words.ts';
import { inviteIn, invited, isInvite } from '../store/invites.ts';
import { hudModeNow, useHudMode } from './hudLayout.ts';
import { useWonGear } from './wonGear.ts';
import { useFriendNews } from './friendNews.ts';
import { useWonderNews } from './wonderNews.ts';
import { useCratesWon } from '../store/crateWon.ts';
import { WAIT_MS, admits, forNow, grave, hushed, joined, joins, lifeOf, stillNews, toNotification, waits, type Notification } from './notifications.ts';

type Notice = ReturnType<typeof toNotification> & { id: number; timestamp: number };

/** The lines that are up, for whoever draws them (ui/hud/News.tsx). */
export const useShownNotices = create<{ notices: readonly Notice[] }>()(() => ({ notices: [] }));

/** On an upright phone what a villager says stands where the news does (theme/hud.css .says), and stays three times as long: the news
 *  waits for it. What answers a press or a pickup is for now or never. */
const spokenOver = (n: Notification, card: unknown) => !!card && !!n.key && n.type !== 'loot' && hudModeNow() === 'phone';

const tabUp = () => document.visibilityState !== 'hidden';
const followTab = (changed: () => void) => { document.addEventListener('visibilitychange', changed); return () => document.removeEventListener('visibilitychange', changed); };
/** Whether the lines can be seen: they are drawn in play alone (ui/HUD.tsx), so not behind a page, a pause or the death screen, nor in a film
 *  (index.css, data-shot) or a tab that is put away. */
const inSight = (s: GameState, active: boolean) => s.isSpawnChunkLoaded && gameIsUp(s, active) && !s.missionShot;

/** What was just won is shown by itself (ui/hud/Prize.tsx), but in a fight it goes, and what is said of the fight does not wait for it. */
const prizeUp = () => (!!useWonGear.getState().up || !!useFriendNews.getState().up || !!useWonderNews.getState().up || !!useCratesWon.getState().all.length) && !inTrouble();
/** Two lines are read, and a third sends the eye away from all of them: what is good news waits for its turn. What answers a press, or warns, is for now. */
const MOST_SAID = 2, GOOD_NEWS: ReadonlySet<NoticeKind> = new Set(['quest', 'reward', 'achievement', 'success']);
const full = (notices: readonly Notification[]) => notices.reduce((k, x) => k + Number(x.type !== 'loot'), 0) >= MOST_SAID;
/** Whether their own first night is still before them: in a friend's world nobody waits for it. */
const early = (s: GameState) => !settled(s) && leadsWorld();
const tellLater = (n: Notification) => { const s = useGameStore.getState(); return waits(n, s.coach || s.missionCard || prizeUp(), early(s)) || spokenOver(n, s.spineCard) || (GOOD_NEWS.has(n.type) && !grave(n) && !forNow(n) && full(useShownNotices.getState().notices)); };

/** One a page: the quest log mounts it and publishes `addNotification` to the store, which is how everything else speaks. */
export function useNotices() {
    const notifications = useShownNotices((s) => s.notices);
    const leaving = useRef(new Map<number, ReturnType<typeof setTimeout>>()); // id -> the timer that takes it down
    const notifId = useRef(0);
    // The one notification channel (ui/notifications.js): a dictionary key or a plain string; a key is dropped when the
    // same one showed inside one toast's life.
    const recentNotifications = useRef(new Map<string, number>());
    // What waits its turn, and since when. A line raised where nobody can see it waits for play: at the title or over the waking world, where
    // what a load owes is said once; and behind a page or in a tab put away, where a friends' world runs on and says that dusk is near, that
    // the fire went out, that a bounty paid. So does what a new player's first fight holds back.
    const waiting = useRef<{ args: Parameters<AddNotification>; at: number }[]>([]);
    const begun = useRef(false);
    const addNotification: AddNotification = useCallback((message: string, type: NoticeKind = 'info', opts: NoticeOptions = {}) => {
        const n = toNotification(message, type, opts);
        const state = useGameStore.getState(), { coach, atTitle, gameStarted } = state;
        if (hushed(n, coach, early(state))) return;
        // One new thing to do at a time, for whoever is new; and by its turn it may be done, gone, or in another world.
        const wait = isInvite(n.key) ? inviteIn(state) : 0;
        if (wait) {
            setTimeout(() => { const s = useGameStore.getState(); if (s.worldLoadedAt === state.worldLoadedAt && opts.holds?.() !== false) s.addNotification?.(message, type, opts); }, wait);
            return;
        }
        const now = Date.now();
        if (tellLater(n) || ((atTitle || gameStarted) && !(begun.current && tabUp() && inSight(state, getInput().active)))) {
            // The same news twice in the wait is one line, in its latest words, and so is all that was picked up.
            const same = waiting.current.findIndex(({ args }) => { const w = toNotification(...args); return n.dedupe != null ? w.dedupe === n.dedupe : !!joins([w], n); });
            const [was] = same < 0 ? [] : waiting.current.splice(same, 1);
            const vars = was && n.dedupe == null ? joined(toNotification(...was.args), n).vars : opts.vars;
            waiting.current.push({ args: [message, type, { ...opts, vars }], at: begun.current ? now : Infinity });
            return;
        }
        if (!admits(recentNotifications.current, n.dedupe, now)) return;
        if (n.dedupe != null) recentNotifications.current.set(n.dedupe, now);
        if (isInvite(n.key)) invited();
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
    const active = useActiveInput(), up = useSyncExternalStore(followTab, tabUp, tabUp);
    const inPlay = useGameStore((s) => inSight(s, active)) && up;
    const phone = useHudMode() === 'phone';
    const coached = useGameStore((s) => !!s.coach || !!s.missionCard || s.showCrates || (phone && !!s.spineCard));
    const won = useWonGear((s) => !!s.up), friend = useFriendNews((s) => !!s.up), wonder = useWonderNews((s) => !!s.up), crate = useCratesWon((s) => s.all.length > 0), prize = won || friend || wonder || crate;
    const calm = useGameStore(settled), crowded = useShownNotices((s) => full(s.notices));
    useEffect(() => {
        GameMethods.telling = () => useShownNotices.getState().notices.some((n) => n.type !== 'loot') || !!useWonGear.getState().up || !!useFriendNews.getState().up || !!useWonderNews.getState().up || !!useCratesWon.getState().all.length;
        return () => { delete GameMethods.telling; };
    }, []);
    useEffect(() => {
        if (inPlay) begun.current = true;
        else {
            // Whoever opened a page over it may not have read it, and it is said once: it comes again, whole.
            const up = useShownNotices.getState().notices.find(grave);
            if (up) {
                clearTimeout(leaving.current.get(up.id));
                leaving.current.delete(up.id);
                recentNotifications.current.delete('save.failed');
                useShownNotices.setState((s) => ({ notices: s.notices.filter((x) => x !== up) }));
                waiting.current.push({ args: ['save.failed', up.type], at: Date.now() });
            }
        }
        // Nothing that was won is worth more than to know that it is not kept.
        if (!inPlay || ((coached || prize) && !waiting.current.some(({ args }) => grave(toNotification(...args))))) return undefined;
        // One after another: together they would share the one four seconds.
        const next = () => {
            const { runeBook, inventory, isDay } = useGameStore.getState(), now = Date.now();
            // A rune chosen in the meantime (the menu's page is open to anyone) is no longer one to choose, nor a crate one to open that was.
            waiting.current = waiting.current.filter(({ args, at }) => args[2]?.holds?.() !== false && (args[0] !== 'notice.rune' || runeBook.owed.length) && (args[0] !== 'notice.blood.crate' || (inventory.blocks[CRATE] ?? 0) > 0) && stillNews(toNotification(...args), now - at, isDay));
            const first = (which: (n: Notification) => boolean) => waiting.current.findIndex(({ args }) => { const n = toNotification(...args); return which(n) && !tellLater(n); });
            const worst = first(grave), soon = first(forNow), i = worst >= 0 || coached || prize ? worst : soon >= 0 ? soon : first(() => true); // before a tip, for whoever closes the page now loses all of it
            if (i < 0) return false;
            addNotification(...waiting.current.splice(i, 1)[0]!.args);
            return true;
        };
        if (!next()) return undefined;
        // Nor more than two of them at a time: what waited for a world to load came as a wall of words over the hero.
        const id = setInterval(() => { if (useShownNotices.getState().notices.length < 2 && !next()) clearInterval(id); }, WAIT_MS);
        return () => clearInterval(id);
    }, [inPlay, coached, prize, calm, crowded, addNotification]);
    return { notifications, addNotification };
}

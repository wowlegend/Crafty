// notifications.js — the one notification channel's rules (the HUD lane's task script, decision 5). Every toast the
// game raises goes through the store's addNotification (ui/useNotices.ts; the quest log publishes it): the quest and loot
// news, the dusk warning, the siege and dawn notices, the dragon's calls and an Aspect's first unlock. Two things are
// decided here, purely: what a notification says (a dictionary key renders through t() when it is SHOWN, so a toast reads
// in the language the player has now; a plain string shows as written), and whether it is shown at all (the same key
// inside one toast's life is the same news, and is dropped). A
// plain string is never dropped: the denial notices say why each press was refused, and a press the player repeats must
// answer each time.
import { STRINGS } from '../i18n/strings.ts';
import { t as translate, type Line, type Say, type Vars } from '../i18n/i18n.ts';
import type { NoticeKind, NoticeOptions, NoticeVar, NoticeVars } from '../store/gameState.ts';
import { keyName } from '../input/pad.ts';
import { itemName } from './menu/names.ts';

/** One notice as it is kept on screen: `key` and `vars`, or plain `text`. */
export type Notification = Readonly<{ type: NoticeKind; dedupe: string | null; boss?: true } & ({ key: Line; vars?: NoticeVars; text?: undefined } | { key?: undefined; vars?: undefined; text: string })>;

/** How long a toast is on screen, ms; a repeat inside it is dropped (the dedupe window is one toast's life). */
export const TOAST_MS = 4000;
/** A loot line's life: a glance. */
export const LOOT_MS = 2600;
/** That nothing is saved any more: two sentences, and all that is played from here on. */
const GRAVE_MS = 12_000;
export const grave = (n: Pick<Notification, 'key'>) => n.key === 'save.failed';
export const lifeOf = (n: Pick<Notification, 'type' | 'key'>) => (grave(n) ? GRAVE_MS : n.type === 'loot' ? LOOT_MS : TOAST_MS);

/** PURE. The notice on screen that `n` joins instead of standing under it, or null: a loot line joins the loot line of its
 *  own kind, so a fight's drops read as one line. */
export const joins = <N extends Notification>(shown: readonly N[], n: Notification): N | null => (n.type === 'loot' && Array.isArray(n.vars?.items) && shown.findLast((x) => x.key === n.key && x.type === 'loot')) || null;
/** PURE. `into` with `n`'s things added. */
export const joined = <N extends Notification>(into: N, n: Notification): N => ({ ...into, vars: { ...into.vars, items: [...thingsOf(into), ...thingsOf(n)] } });
const thingsOf = (n: Notification) => { const all = n.vars?.items; return all && isList(all) ? all : []; };

/** How many different things one line names; the rest are a number. */
const NAMED = 3;
/** PURE. A list of names as a line says it: each once with its count, the newest first, and the rest as a number. */
export function tally(names: readonly (string | number)[], t: Say) {
  const counts = new Map<string | number, number>();
  for (const name of names) { const n = (counts.get(name) ?? 0) + 1; counts.delete(name); counts.set(name, n); }
  const said = [...counts].reverse().map(([name, n]) => (n > 1 ? `${name} \u00d7${n}` : name));
  return [...said.slice(0, NAMED), ...(said.length > NAMED ? [`+${said.length - NAMED}`] : [])].join(t('notice.listSep'));
}

/** PURE. A notification from what a caller hands addNotification: a dictionary key (with `vars`) or a plain string. Its
 *  `dedupe` is `opts.key`, else the key; a plain string without `opts.key` has none, and neither has a key raised with
 *  `opts.each` (a loot line, a quest's completion: each raise is its own news, not a repeat). `opts.boss` marks one of
 *  the dragon's one-off calls (the arrival, the phase changes, the defeat: dragon/encounter.ts bossCall). */
export function toNotification(message: unknown, type: NoticeKind = 'info', opts: NoticeOptions = {}): Notification {
  const isKey = typeof message === 'string' && Object.prototype.hasOwnProperty.call(STRINGS.en, message);
  const base = isKey ? { key: message as Line, vars: opts.vars } : { text: String(message ?? '') };
  const mark = opts.boss ? { boss: true } as const : {};
  return { ...base, type, dedupe: opts.key ?? (isKey && !opts.each ? message : null), ...mark };
}

/** What the first fight says itself, under the compass (night/firstFight.ts). */
const COACHED = new Set<Line | undefined>(['notice.hearthLends', 'notice.emberSleeps']);
/** PURE. Whether a notification is not said at all: in a new player's first fight, `coach` its line, feats and loot; and until the first
 *  night is behind them (`early`), feats, bounties and what these pay, which nobody has told them of. */
export const hushed = (n: Pick<Notification, 'type' | 'key'>, coach: Line | null | undefined, early = false) => early && (n.type === 'achievement' || n.key === 'notice.questComplete' || n.key === 'notice.questReward') || !!coach && (n.type === 'achievement' || n.type === 'loot' || COACHED.has(n.key));
/** What a new player has no use for before their first night, and is told of after it. */
const AFTER_THE_NIGHT = new Set<Line | undefined>(['notice.rune', 'notice.bind', 'notice.bind.more', 'notice.element.storm', 'notice.element.void']);
/** PURE. Whether it is told later instead, one every WAIT_MS: once the story has no words of its own up (`busy`: the first fight's line, a
 *  mission's card, what was just won), an errand done, a new power, a place to go; and once the first night is over (`early`), the powers past the first two. */
export const waits = (n: Pick<Notification, 'type' | 'key'>, busy: unknown, early = false) => early && AFTER_THE_NIGHT.has(n.key) || !!busy && (n.type === 'quest' || n.type === 'reward' || /^(notice\.(element|bind|rune|emberSleeps)|mission\.)/.test(n.key ?? ''));
/** One is gone before the next comes: a new player had five at once, with a choice to make, and read none (29 Dec 2026). */
export const WAIT_MS = TOAST_MS + 500;

/** How long a line that nobody could see, behind a page or a tab put away, is still news. */
export const STALE_MS = 60_000;
/** PURE. Whether a line raised `ms` ago behind a page is still told: what was won, learnt or lost for good is, however late; that dusk is
 *  near only while it is day; anything else for a minute. */
export const stillNews = (n: Pick<Notification, 'type' | 'key'>, ms: number, isDay: boolean) =>
  n.key === 'notice.dusk' || n.key === 'notice.blood.dusk' ? isDay : ms < STALE_MS || n.type === 'achievement' || grave(n) || waits(n, true);

/** PURE. Whether a notification with `dedupe` may show at `now`, given `recent` (dedupe -> when one last showed). One
 *  with no dedupe key always shows. */
export const admits = (recent: ReadonlyMap<string, number>, dedupe: string | null | undefined, now: number, windowMs = TOAST_MS) => {
  if (dedupe == null) return true;
  const at = recent.get(dedupe);
  return at === undefined || now - at >= windowMs;
};

const isList = (v: NoticeVar): v is readonly NoticeVar[] => Array.isArray(v);
/** A var as shown: a `{ key, vars }` value (a name: a boss, a quest, a reward) translated by `t`, its own vars first, or
 *  its `or` where no table holds the key yet (the menu's lines come with its chunk); a list joined with the language's
 *  separator, things in it counted (tally); under `item` or `items`, what the bag calls a thing by its name; and a `key` as
 *  whatever is in the player's hands names it. */
const shownVar = (v: NoticeVar, t: Say, name: string): string | number => {
  if (isList(v)) { const all = v.map((x) => shownVar(x, t, name)); return name === 'items' ? tally(all, t) : all.join(t('notice.listSep')); }
  if (v && typeof v === 'object') { const said = t(v.key, shownVars(v.vars, t)); return said === v.key ? v.or ?? said : said; }
  if (typeof v !== 'string') return v;
  return name === 'item' || name === 'items' || name === 'worn' ? itemName(t, v) : name === 'key' ? keyName(v) : v;
};
/** A notification's vars, each as shown. */
const shownVars = (vars: NoticeVars | undefined, t: Say): Vars | undefined => (vars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, shownVar(v!, t, k)])) : vars);

/** The words a notification shows: its key in the current language, its names in it too, else its text. */
export const notificationText = (n: Pick<Notification, 'key' | 'vars' | 'text'>, t: Say = translate) => (n.key ? t(n.key, shownVars(n.vars, t)) : n.text);

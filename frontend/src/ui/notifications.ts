// notifications.ts: what a notice says and whether it is said at all; ui/useNotices.ts shows them. A key is put into words as it is drawn, in the
// language of that moment, and the same key again within a notice's life is the same news and is dropped. A plain string never is: it answers a press.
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

/** What a caller hands addNotification, a key or a plain string, as a notice. `dedupe` is what makes two of them the same news: `opts.key`, or the key
 *  unless each counts (`opts.each`). */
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
/** PURE. What is of use this moment or never stands beside two that are up, and comes before whatever waits: what is called out in a mission ("run!" stood in line behind a
 *  dance until the powder had blown up), a starlit creature that wanders on, what the crate just shut had in it, a step of the dark just held. */
export const forNow = (n: Pick<Notification, 'key'>) => /\.said\.|^dark\.opened/.test(n.key ?? '') || n.key === 'notice.starlit' || n.key === 'crate.left';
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
/** One as it is shown: a name by its key, or `or` until that key's table is here; a list, the things in it counted; what the bag calls an item; and a
 *  key as whatever is in the player's hands names it. */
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

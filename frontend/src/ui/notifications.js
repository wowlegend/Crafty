// notifications.js — the one notification channel's rules (the HUD lane's task script, decision 5). Every toast the
// game raises goes through the store's addNotification (QuestSystem's useQuestSystem publishes it): the quest and loot
// news, the dusk warning, the siege and dawn notices, the dragon's calls and an Aspect's first unlock. Two things are
// decided here, purely: what a notification says (a dictionary key renders through t() when it is SHOWN, so a toast reads
// in the language the player has now; a plain string shows as written), and whether it is shown at all (the same key
// inside one toast's life is the same news, and is dropped). A
// plain string is never dropped: the denial notices say why each press was refused, and a press the player repeats must
// answer each time.
import { STRINGS } from '../i18n/strings.js';
import { t as translate } from '../i18n/i18n.js';
import { itemName } from './menu/names.js';

/** How long a toast is on screen, ms; a repeat inside it is dropped (the dedupe window is one toast's life). */
export const TOAST_MS = 4000;
/** A loot line's life: a glance. */
export const LOOT_MS = 2600;
export const lifeOf = (n) => (n.type === 'loot' ? LOOT_MS : TOAST_MS);

/** PURE. The notice on screen that `n` joins instead of standing under it, or null: a loot line joins the loot line of its
 *  own kind, so a fight's drops read as one line. */
export const joins = (shown, n) => (n.type === 'loot' && Array.isArray(n.vars?.items) && shown.findLast((x) => x.key === n.key && x.type === 'loot')) || null;
/** PURE. `into` with `n`'s things added. */
export const joined = (into, n) => ({ ...into, vars: { ...into.vars, items: [...into.vars.items, ...n.vars.items] } });

/** How many different things one line names; the rest are a number. */
const NAMED = 3;
/** PURE. A list of names as a line says it: each once with its count, the newest first, and the rest as a number. */
export function tally(names, t) {
  const counts = new Map();
  for (const name of names) { const n = (counts.get(name) ?? 0) + 1; counts.delete(name); counts.set(name, n); }
  const said = [...counts].reverse().map(([name, n]) => (n > 1 ? `${name} \u00d7${n}` : name));
  return [...said.slice(0, NAMED), ...(said.length > NAMED ? [`+${said.length - NAMED}`] : [])].join(t('notice.listSep'));
}

/** PURE. A notification from what a caller hands addNotification: a dictionary key (with `vars`) or a plain string. Its
 *  `dedupe` is `opts.key`, else the key; a plain string without `opts.key` has none, and neither has a key raised with
 *  `opts.each` (a loot line, a quest's completion: each raise is its own news, not a repeat). `opts.boss` marks one of
 *  the dragon's one-off calls (the arrival, the phase changes, the defeat: world/bossSystem.js bossCall). */
export function toNotification(message, type = 'info', opts = {}) {
  const isKey = typeof message === 'string' && Object.prototype.hasOwnProperty.call(STRINGS.en, message);
  const base = isKey ? { key: message, vars: opts.vars } : { text: String(message ?? '') };
  const mark = opts.boss ? { boss: true } : {};
  return { ...base, type, dedupe: opts.key ?? (isKey && !opts.each ? message : null), ...mark };
}

/** What the first fight says itself, under the compass (night/firstFight.ts). */
const COACHED = new Set(['notice.hearthLends', 'notice.aspect.roar', 'notice.emberSleeps']);
/** PURE. Whether a notification waits its turn in a new player's first fight, `coach` its line: feats and loot can be read later. */
export const hushed = (n, coach) => !!coach && (n.type === 'achievement' || n.type === 'loot' || COACHED.has(n.key));
/** PURE. Whether it is told after that fight instead, one every WAIT_MS: an errand done, a new power, a place to go. */
export const waits = (n, coach) => !!coach && (n.type === 'quest' || n.type === 'reward' || /^(notice\.aspect|mission)\./.test(n.key ?? ''));
export const WAIT_MS = 3000;

/** PURE. Whether a notification with `dedupe` may show at `now`, given `recent` (dedupe -> when one last showed). One
 *  with no dedupe key always shows. */
export const admits = (recent, dedupe, now, windowMs = TOAST_MS) => {
  if (dedupe == null) return true;
  const at = recent.get(dedupe);
  return at === undefined || now - at >= windowMs;
};

/** A var as shown: a `{ key, vars }` value (a name: a boss, a quest, a reward) translated by `t`, its own vars first, or
 *  its `or` where no table holds the key yet (the menu's lines come with its chunk); a list joined with the language's
 *  separator, things in it counted (tally); and under `item` or `items`, what the bag calls a thing by its name. */
const shownVar = (v, t, name) => {
  if (Array.isArray(v)) { const all = v.map((x) => shownVar(x, t, name)); return name === 'items' ? tally(all, t) : all.join(t('notice.listSep')); }
  if (v && typeof v === 'object' && typeof v.key === 'string') { const said = t(v.key, shownVars(v.vars, t)); return said === v.key ? v.or ?? said : said; }
  return typeof v === 'string' && (name === 'item' || name === 'items') ? itemName(t, v) : v;
};
/** A notification's vars, each as shown. */
const shownVars = (vars, t) => (vars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, shownVar(v, t, k)])) : vars);

/** The words a notification shows: its key in the current language, its names in it too, else its text. */
export const notificationText = (n, t = translate) => (n.key ? t(n.key, shownVars(n.vars, t)) : n.text);

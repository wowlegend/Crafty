// notifications.js — the one notification channel's rules (the HUD lane's task script, decision 5). Every toast the
// game raises goes through the store's addNotification (QuestSystem's useQuestSystem publishes it): the quest and loot
// news, the dusk warning, the siege and dawn notices, the dragon's calls and an Aspect's first unlock. Three things are
// decided here, purely: what a notification says (a dictionary key renders through t() when it is SHOWN, so a toast reads
// in the language the player has now; a plain string shows as written), and whether it is shown at all (the same key
// inside one toast's life is the same news, and is dropped), and which one a single line shows where only one fits. A
// plain string is never dropped: the denial notices say why each press was refused, and a press the player repeats must
// answer each time.
//
// The dragon's one-off calls (the arrival, the return, the phase changes, the defeat: world/bossSystem.js bossCall,
// `opts.boss`) mark a turn in the fight and take a single line from any other notice. Its attacks raise no notice: they
// are read from the ground (render/BossEntity.jsx decals; DECISIONS 2026-10-30 item 124).
import { STRINGS } from '../i18n/strings.js';
import { t as translate } from '../i18n/i18n.js';
import { itemName, named } from '../i18n/names.js';

/** How long a toast is on screen, ms; a repeat inside it is dropped (the dedupe window is one toast's life). */
export const TOAST_MS = 4000;

/** PURE. A notification from what a caller hands addNotification: a dictionary key (with `vars`) or a plain string. Its
 *  `dedupe` is `opts.key`, else the key; a plain string without `opts.key` has none, and neither has a key raised with
 *  `opts.each` (a loot line, a quest's completion: each raise is its own news, not a repeat). `opts.boss` marks one of
 *  the dragon's one-off calls. */
export function toNotification(message, type = 'info', opts = {}) {
  const isKey = typeof message === 'string' && Object.prototype.hasOwnProperty.call(STRINGS.en, message);
  const base = isKey ? { key: message, vars: opts.vars } : { text: String(message ?? '') };
  const mark = opts.boss ? { boss: true } : {};
  return { ...base, type, dedupe: opts.key ?? (isKey && !opts.each ? message : null), ...mark };
}

/** A notice's place in a single line: the dragon's one-off calls first, then every plain notice. */
const lineRank = (n) => (n.boss ? 1 : 0);

/** PURE. The one notification a single line shows from the live list (oldest first): the newest of the dragon's one-off
 *  calls, else the newest plain notice; null when none is up. Each still leaves at the end of its own life, so a notice
 *  the line holds back is shown only if it outlives what stood in front of it, and none is shown after the moment it
 *  describes. */
export function lineNotification(live) {
  let shown = null;
  for (let i = (live?.length ?? 0) - 1; i >= 0; i--) {
    if (!shown || lineRank(live[i]) > lineRank(shown)) shown = live[i];
  }
  return shown;
}

/** PURE. Whether a notification with `dedupe` may show at `now`, given `recent` (dedupe -> when one last showed). One
 *  with no dedupe key always shows. */
export const admits = (recent, dedupe, now, windowMs = TOAST_MS) => {
  if (dedupe == null) return true;
  const at = recent.get(dedupe);
  return at === undefined || now - at >= windowMs;
};

/** A var as shown: a `{ key, vars }` value (a name: a boss, a quest, a reward) translated by `t`, its own vars first, or
 *  its `or` where no table holds the key; a list joined with the language's separator; and under `item` or `items`, what
 *  the bag calls a thing by its name. */
const shownVar = (v, t, name) => {
  if (Array.isArray(v)) return v.map((x) => shownVar(x, t, name)).join(t('notice.listSep'));
  if (v && typeof v === 'object' && typeof v.key === 'string') return named(t, v.key, v.or ?? v.key, shownVars(v.vars, t));
  return typeof v === 'string' && (name === 'item' || name === 'items') ? itemName(t, v) : v;
};
/** A notification's vars, each as shown. */
const shownVars = (vars, t) => (vars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, shownVar(v, t, k)])) : vars);

/** The words a notification shows: its key in the current language, its names in it too, else its text. */
export const notificationText = (n, t = translate) => (n.key ? t(n.key, shownVars(n.vars, t)) : n.text);

// tale.ts: a player's own journey as the pages of a storybook. PURE: from what the world's save knows (`Journey`) and from the moments that were kept as they happened, with a picture of
// most of them (moments.ts), to pages that page.ts draws. A player whose moments were not kept, for they came before there were any, has the same book with fewer pictures.
//
// Nobody is told what they did not do: a chapter stands for something that happened, and the last page says that the rest is still to come.
import { nameOf, titleOf } from '../night/lords/words.ts';
import type { Mark } from '../night/lords/rules.ts';
import type { Line, Say } from '../i18n/i18n.ts';
import { entityName } from '../game/creatureName.ts';

/** One moment, kept as it happened: what (`kindle`, `dawn.3`, `mission.bell`, `lord.7`, `joined.frostkit`), on which night or the day after it, and when by the real clock. */
export interface Moment { key: string; night: number; day: boolean; at: number; /** There is a picture of it. */ pic?: boolean; /** What the creature that joined is called. */ name?: string }
export interface Companion { type: string; givenName?: string | undefined; starlit?: boolean | undefined }
export interface Journey {
  hero: string;
  world: string | null;
  nights: number;
  felled: number;
  kindled: boolean;
  won: boolean;
  /** What of the story is done, in the order it was. */
  missions: readonly string[];
  /** The lords that fell. */
  marks: readonly Mark[];
  company: readonly Companion[];
}

/** `pic`: which moment's picture stands on it; `art`: a creature that stands there in its place, or beside the words. */
export interface Page { kind: 'cover' | 'verse' | 'chapter' | 'company' | 'end'; title: string; text: string; over?: string; pic?: string; /** A place to paint where there is no picture (scene.ts). */ scene?: string; art?: string; names?: readonly { type: string; name: string }[]; lines?: readonly string[] }

/** The order the story is told in where nobody wrote down when a thing was done. */
const STORY = ['bell', 'mirror', 'pup', 'tower', 'maps', 'dragon', 'giant'] as const;
/** Nights with a page of their own. */
export const NIGHTS: readonly number[] = [1, 3, 5, 10, 20, 30, 50, 100];
/** A book of more would be read by nobody: the lords that stood longest, and the first of the creatures. */
const LORDS = 6, FRIENDS = 4;
/** What the cover shows, the best first. */
const COVER = ['won', 'mission.dragon', 'mission.giant', 'fly', 'light', 'mission.', 'dawn.', 'kindle', 'lord.', 'joined.'];

export function tale(j: Journey, moments: readonly Moment[], t: Say): Page[] {
  const say = (key: string, vars: Record<string, string | number> = {}) => t(key as Line, { hero: j.hero, ...vars }), kept = new Map(moments.map((m) => [m.key, m]));
  /** Each with the night it belongs to, and with its place in the story where two fell on one. */
  const chapters: { night: number; rank: number; page: Page }[] = [];
  const add = (key: string, night: number, rank: number, title: string, text: string, more: Partial<Page> = {}) => {
    // Of what nobody saw done the night is a guess: it is good for its place, and is not said.
    const m = kept.get(key), n = m?.night ?? night, guess = !m && key.startsWith('mission.'), day = m?.day ?? (guess || key.startsWith('dawn.'));
    chapters.push({ night: n + (day ? 0.5 : 0), rank, page: { kind: 'chapter', title, text, over: key === 'kindle' ? say('book.first') : n > 0 && !guess ? say(day ? 'book.day' : 'book.night', { n }) : '', ...(m?.pic ? { pic: key } : !more.art && { scene: key }), ...more } });
  };

  if (j.kindled) add('kindle', 0, 0, say('book.kindle'), say('book.kindle.text'));
  // A book writes its numbers out.
  const words = say('book.counted').split(' '), counted = (n: number) => { const w = words[NIGHTS.indexOf(n) - 2]?.replace('_', ' ') ?? String(n); return { n: w, N: w[0]!.toUpperCase() + w.slice(1) }; };
  for (const n of NIGHTS) if (j.nights >= n) { const own = n === 1 || n === 3; add(`dawn.${n}`, n, 1, say(own ? `book.dawn.${n}` : 'book.dawn.n', counted(n)), say(own ? `book.dawn.${n}.text` : 'book.dawn.n.text', counted(n))); }
  // What was done stands where it was done; what nobody saw done, after what comes before it in the story.
  let last = 1;
  for (const [i, id] of STORY.filter((m) => j.missions.includes(m)).entries()) {
    last = Math.max(last, kept.get(`mission.${id}`)?.night ?? last);
    add(`mission.${id}`, last, 2 + i, id === 'dragon' ? say('book.dragon') : say(`mission.${id}.title`), say(`book.${id}.text`));
  }
  const great = [...j.marks].sort((a, b) => b.beat - a.beat || b.natures.length - a.natures.length || b.night - a.night).slice(0, LORDS);
  for (const [i, m] of great.sort((a, b) => a.night - b.night).entries()) add(`lord.${m.night}`, m.night, 0.5, say('book.lord', { name: nameOf(t, m.name) }), say(m.beat > 0 ? 'book.lord.back' : `book.lord.${i % 3}`, { n: m.night, lord: titleOf(t, m) }));
  const once: [string, Partial<Page>?][] = [['light'], ['blood'], ['fly'], ['cat'], ['friend']];
  for (const [key, more] of once) if (kept.has(key)) add(key, 0, 1.5, say(`book.${key}`), say(`book.${key}.text`), more);
  let friends = 0;
  for (const m of moments) {
    const type = m.key.startsWith('joined.') ? m.key.slice(7).replace('.star', '') : '';
    if (!type || friends >= FRIENDS) continue;
    friends += 1;
    const star = m.key.endsWith('.star'), name = m.name || j.company.find((c) => c.type === type)?.givenName || entityName(t, { type, starlit: star });
    add(m.key, m.night, 1.7, say('book.joined', { name }), say(star ? 'book.joined.star.text' : 'book.joined.text', { name }), { art: star ? `${type}.star` : type });
  }
  chapters.sort((a, b) => a.night - b.night || a.rank - b.rank);

  const pages: Page[] = [
    { kind: 'cover', title: say('book.name'), text: say('book.by'), ...cover(moments) },
    { kind: 'verse', title: '', text: say('book.verse'), over: j.world ? say('book.place', { name: j.world }) : '' },
    ...chapters.map((c) => c.page),
  ];
  if (j.company.length) pages.push({ kind: 'company', title: say('book.company'), text: say('book.company.text'), names: j.company.slice(0, 6).map((c) => ({ type: c.starlit ? `${c.type}.star` : c.type, name: entityName(t, c) })) });
  if (j.won) pages.push({ kind: 'chapter', title: say('book.won'), text: say('book.won.text'), ...(kept.get('won')?.pic ? { pic: 'won' } : { scene: 'won' }) });
  const lines = [j.nights > 0 && say('book.nights', { n: j.nights }), j.felled > 0 && say('book.felled', { n: j.felled })].filter((l): l is string => !!l);
  pages.push({ kind: 'end', title: say('book.sofar'), text: say('book.sofar.text'), lines });
  return pages;
}

/** The picture on the cover: of the greatest thing there is one of, and the latest of its kind. */
function cover(moments: readonly Moment[]): { pic?: string } {
  for (const c of COVER) { const m = moments.filter((x) => x.pic && x.key.startsWith(c)).at(-1); if (m) return { pic: m.key }; }
  return {};
}

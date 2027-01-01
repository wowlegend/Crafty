// hud.tsx: a lord on the screen. While it stands: its name, the sign of each nature, lit while that still protects it, what is left of it, and the
// last thing that was done to it in a word. After it: what it left, or that it will be back. By day, whoever the Hearth's fire shows, while the
// player stands by it; the name on a stone they stand at; and tonight's in the Journal. It polls what the world holds, seldom, and draws on a change.
import { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line, type Say } from '../../i18n/i18n.ts';
import { relicSays, thingSays } from '../../arms/relicPowers.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../../world/homeAnchor.ts';
import { me } from '../../net/players.ts';
import type { Mob } from '../../ecs/entity.ts';
import { tonight } from '../../game/bloodMoon.ts';
import { fireIsOut, fireRoad } from '../../game/fireOut.ts';
import { PLATES } from '../../game/greatOnes.ts';
import { worldHears } from '../../net/company.ts';
import { FIRE_WORDS_MS, fireSays } from '../fireWatch.ts';
import { playNow } from '../../game/clock.ts';
import { useWords } from '../../store/words.ts';
import { aloft, lordsUp, naturesOf, said } from './fight.ts';
import { book, comingIn, leaves, moment, SEEN_M } from './run.ts';
import { stoneAt } from './stones.ts';
import { SIGNS } from './signs.ts';
import { calledOf, hintOf, linesOf, nameOf, titleOf } from './words.ts';
import type { Lord, Mark, Nature } from './rules.ts';
import './lords.css';

export function Sign({ nature, size = 22, off = false }: { nature: Nature; size?: number; off?: boolean }) {
  const { d, colour } = SIGNS[nature];
  return <svg viewBox="0 0 24 24" width={size} height={size} className="lord-sign" data-off={off || undefined} style={{ color: colour }} aria-hidden><path d={d} fill="currentColor" fillRule="evenodd" /></svg>;
}

/** Whether a nature of it is answered for now. */
const answered = (n: Nature, up: readonly Mob[]) => (
  n === 'mirrored' || n === 'stone' ? up.every((e) => e.missionOpen) : n === 'unburnt' ? up.every((e) => e.missionBrittle) : n === 'tethered' ? up.every((e) => !(Number(e.missionLamps) > 0))
    : n === 'veiled' ? up.every((e) => !e.missionHidden) : n === 'thieving' ? up.every((e) => !e.missionStolen) : n === 'twice' ? up.every((e) => e.missionUp) : n === 'many' ? up.every((e) => Number(e.missionPart) >= 2)
      : n === 'digging' ? up.every((e) => !e.missionGone) : up.every((e) => !e.missionThirst));

/** What changed on the bodies since the last look, in a word: the same on every friend's screen. */
type Was = { parts: number; open: boolean; brittle: boolean; stolen: string; lamps: number; gone: string; thirst: boolean; sips: number; up: boolean; low: boolean };
const look = (up: readonly Mob[]): Was => ({
  parts: up.length, open: up.some((e) => e.missionOpen), brittle: up.some((e) => e.missionBrittle), stolen: String(up.find((e) => e.missionStolen)?.missionStolen ?? ''), lamps: Number(up[0]?.missionLamps) || 0,
  gone: String(up.find((e) => e.missionGone)?.missionGone ?? ''), thirst: up.some((e) => e.missionThirst), sips: up.reduce((n, e) => n + (Number(e.missionSips) || 0), 0), up: up.some((e) => e.missionUp), low: up.length === 1 && up[0].health < up[0].maxHealth / 2,
});
function wordOf(a: Was, b: Was, up: readonly Mob[]): [string, string] | null {
  if (b.gone === 'dug' && a.gone !== 'dug') return ['dives', ''];
  if (a.gone === 'dug' && !b.gone && up.some((e) => e.missionBumped)) return ['bumps', ''];
  if (a.gone === 'down' && !b.gone) return ['rises', ''];
  if (b.parts > a.parts && a.parts) return ['splits', ''];
  if (b.stolen && !a.stolen) return ['steals', b.stolen];
  if (a.stolen && !b.stolen) return ['gives', ''];
  if (b.open && !a.open) return [naturesOf(up[0]).includes('stone') ? 'falls' : 'cracks', ''];
  if (b.brittle && !a.brittle) return ['brittle', ''];
  if (b.sips > a.sips) return ['drinks', ''];
  if (b.thirst && !a.thirst) return ['thirsts', ''];
  if (a.thirst && !b.thirst) return ['drives', ''];
  if (b.low && !a.low && a.parts === b.parts) return ['rages', ''];
  if (b.lamps < a.lamps) return [b.lamps ? 'lamp' : 'lamps', ''];
  return null;
}

interface Seen { lord: Lord; share: number; off: readonly Nature[]; word: string; el: string; fresh: boolean }
type Shown = { is: 'fight'; seen: Seen } | { is: 'end'; won: boolean; lord: Lord } | { is: 'hearth'; out: boolean; fetch: boolean; lord: Lord | null } | { is: 'fire'; lord: Lord } | { is: 'stone'; mark: Mark } | null;
const WORD_MS = 2600, END_MS = 9000, LOST_MS = 5200, LOOK_MS = 120;
let was: Was | null = null;

function shown(): Shown {
  const s = useGameStore.getState(), now = playNow(), up = lordsUp(), it = up[0]?.mission === 'lanterns' ? aloft : moment;
  if (up.length && it.lord) {
    const is = look(up), word = was ? wordOf(was, is, up) : null;
    was = is;
    if (word) { said.deed = word[0]; said.el = word[1]; said.at = now; }
    const talks = now - said.at < WORD_MS;
    return { is: 'fight', seen: { lord: it.lord, share: Math.round(200 * Math.min(1, up.reduce((n, e) => n + Math.max(0, e.health), 0) / Math.max(1, Number(up[0].missionFull) || it.full))) / 200,
      off: it.lord.natures.filter((n) => answered(n, up)), word: talks ? said.deed : '', el: talks ? said.el : '', fresh: now - it.at < 6500 } };
  }
  was = null;
  if (fireSays.is && now >= fireSays.at && now - fireSays.at < FIRE_WORDS_MS && !(fireSays.is === 'out' && (s.lightCarried || !fireIsOut(s)))) return { is: 'hearth', out: fireSays.is === 'out', fetch: worldHears('night.bringLight') && fireRoad(s, me())?.line === 'road.light.fetch', lord: moment.lord && moment.end === 'lost' && Math.abs(moment.endAt - fireSays.at) < 1500 ? moment.lord : null };
  if (moment.lord && moment.end && now - moment.endAt < (moment.end === 'won' ? END_MS : LOST_MS)) return { is: 'end', won: moment.end === 'won', lord: moment.lord };
  const p = me();
  if (Math.abs(p.y - HEARTH_Y) > 5) return null;
  const far = Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z);
  if (far > 14 || (s.fightSize ?? 0) > 0) return null;
  const mark = stoneAt(book(s).marks, p.x, p.z);
  if (mark) return { is: 'stone', mark };
  if (!s.isDay || s.hearthLit === false || far > SEEN_M || s.spineCard || s.missionCard || !book(s).coming) return null;
  const lord = comingIn(s); // nobody on the first day, whose road says what the night asks (world/roadLine.ts)
  return lord && { is: 'fire', lord };
}

const Row = ({ natures, off = [], size }: { natures: readonly Nature[]; off?: readonly Nature[]; size?: number }) => <div className="lord-signs">{natures.map((n) => <Sign key={n} nature={n} size={size} off={off.includes(n)} />)}</div>;

/** The plates of its hide, on its bar. One that is Many has two hides: no line would be true of both. */
/** In a window lower than this its whole call is four lines over the one they fight. */
const LOW_PX = 680;
const NOTCHES = Array.from({ length: PLATES - 1 }, (_, i) => (i + 1) / PLATES);
function Fight({ t, seen: { lord, share, off, word, el, fresh } }: { t: Say; seen: Seen }) {
  return (
    <div data-testid="lord-bar" className="boss lord" role="meter" aria-label={titleOf(t, lord)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
      {/* Called in full as it comes; after that its name alone, and its signs say the rest: whole, it was two lines of letters over the one they fought. */}
      <div className="lord-head"><div className="boss-name halo">{fresh && window.innerHeight > LOW_PX ? calledOf(t, lord) : nameOf(t, lord.name)}</div><Row natures={lord.natures} off={off} /></div>
      <div className="boss-line"><i className="boss-lost" style={{ transform: `scaleX(${share})` }} /><i data-fill style={{ transform: `scaleX(${share})` }} />{!lord.natures.includes('many') && NOTCHES.map((at) => <span key={at} className="boss-notch great-notch" style={{ left: `${at * 100}%` }} />)}</div>
      {word ? <div key={word} className="lord-word halo">{t(`lord.did.${word}` as Line, el ? { el: t(`lord.el.${el}` as Line) } : undefined)}</div>
        : fresh && <div className="lord-is halo">{t(`lord.${lord.natures[0]}.is`)}</div>}
    </div>
  );
}

function End({ t, won, lord }: { t: Say; won: boolean; lord: Lord }) {
  useEffect(() => { useWords.setState({ taken: true }); return () => useWords.setState({ taken: false }); }, []);
  const name = nameOf(t, lord.name);
  if (!won) return <div className="lord-end halo" data-testid="lord-end" data-won={false}><b>{name}</b></div>;
  return (
    <div className="lord-end" data-testid="lord-end" data-won>
      <b className="halo">{t(lord.beat ? 'lord.falls.again' : 'lord.falls', { name })}</b>
      {moment.gifts.map((g) => { const [name, does] = relicSays(t, g.name, g.tier); return <p key={g.name} className="halo"><em>{name}</em> {does}</p>; })}
      <small className="halo">{t('lord.won.stone', { name })}</small>
    </div>
  );
}

/** The last fire went out, or a shrine's light came home to it (night/fireWatch.ts). */
function OurFire({ t, out, fetch, lord }: { t: Say; out: boolean; fetch: boolean; lord: Lord | null }) {
  useEffect(() => { useWords.setState({ taken: true }); return () => useWords.setState({ taken: false }); }, []);
  return <div key={String(out)} className="lord-end halo" data-testid="fire-says" data-out={out}><b>{out && lord ? t('fire.out.lord', { name: nameOf(t, lord.name) }) : t(out ? 'fire.out' : 'fire.home')}</b><p>{t(!out ? 'fire.home.is' : fetch ? 'fire.out.fetch' : 'fire.out.strike')}</p></div>;
}

/** The piece of it that whoever beats it wins. */
function Leaves({ t, lord }: { t: Say; lord: Lord }) {
  const item = useGameStore((s) => leaves(s, lord));
  return item && <p className="lord-leaves">{t('lord.leaves', { item: thingSays(t, item) })}</p>;
}

/** By the fire a word is enough, for it stands between the player and what the fire shows; the Journal has it all. */
const Told = ({ t, lord, brief = false }: { t: Say; lord: Lord | null; brief?: boolean }) => (lord ? (
  <><b>{calledOf(t, lord)}</b><Row natures={lord.natures} size={26} />{(brief ? [hintOf(t, lord)] : linesOf(t, lord)).map((l) => <p key={l}>{l}</p>)}<Leaves t={t} lord={lord} /></>
) : <><b>{t('lord.something')}</b><p>{t('lord.something.is')}</p></>);

/** "Tonight", and how deep it goes where the player has picked a step of the dark. */
const tonightIs = (t: Say) => { const { step } = useGameStore.getState().dark; return step ? `${t('lord.tonight')} · ${t('dark.is', { n: step })}` : t('lord.tonight'); };

export function LordBar() {
  const t = useT();
  const [now, setNow] = useState<Shown>(null);
  useEffect(() => {
    let last = '';
    const id = setInterval(() => { const v = shown(), key = JSON.stringify(v); if (key !== last) { last = key; setNow(v); } }, LOOK_MS);
    return () => clearInterval(id);
  }, []);
  if (!now) return null;
  if (now.is === 'fight') return <Fight t={t} seen={now.seen} />;
  if (now.is === 'hearth') return <OurFire t={t} out={now.out} fetch={now.fetch} lord={now.lord} />;
  if (now.is === 'end') return <End t={t} won={now.won} lord={now.lord} />;
  if (now.is === 'stone') return <div className="lord-told" data-testid="lord-stone"><b className="halo">{titleOf(t, now.mark)}</b><p className="halo">{now.mark.beat ? t('lord.stands.again', { k: now.mark.beat, n: now.mark.night }) : t('lord.stands.fell', { n: now.mark.night })}</p></div>;
  return <div className="lord-told halo" data-testid="lord-told"><small>{tonightIs(t)}</small><Told t={t} lord={now.lord} brief /></div>;
}

/** On the title, under the world it goes on with: who comes there tonight and what it leaves. A page that is opened to see what is new should say it. */
export function AtTitle() {
  const t = useT(), s = useGameStore(), lord = comingIn(s); // made anew each time it is asked, so it can't be what is watched
  return lord && <div className="title-tonight" data-testid="title-tonight"><b>{t('lord.tonight.title', { who: calledOf(t, lord) })}</b><Leaves t={t} lord={lord} /></div>;
}

/** Who comes tonight, for the line that says what to do. */
export const called = (t: Say): string | null => { const lord = comingIn(useGameStore.getState()); return lord && calledOf(t, lord); };

/** The Journal's: who comes tonight, or stands now, and the lords this world has seen fall. */
export function TonightCard() {
  const t = useT();
  const s = useGameStore();
  const { marks, coming } = book(s);
  if (!coming) return null;
  return (
    <section className="lord-tonight" data-testid="lord-tonight" data-night={tonight(s)}>
      <small>{tonightIs(t)}</small>
      <Told t={t} lord={comingIn(s)} />
      {marks.length > 0 && <div className="lord-fallen">{marks.slice(-8).map((m) => <span key={m.night} title={titleOf(t, m)}><Sign nature={m.natures[0]} size={16} />{nameOf(t, m.name)}</span>)}</div>}
    </section>
  );
}

// SquadPage.tsx: who follows the player, on the Journal's Creatures tab (ui/FieldGuidePanel.tsx), who lives in the village meanwhile, and what two of
// them can become. Two parts for the page's two columns, as the fish have (fishing/FishPage.tsx): everyone and every fusion, and the one looked at, with
// what can be done about it. Letting go and fusing are for good, so each is asked once more, by name, before it is done (world/squadChoices.ts).
import { useState, type ReactNode } from 'react';
import { useT, type Line } from '../i18n/i18n.ts';
import { secondKeys } from '../input/secondHands.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { CREATURES, isCreature } from '../game/creatures.ts';
import { HYBRIDS, halfOf, readyIn, type Hybrid, type HybridId } from '../game/hybrids.ts';
import { BIND_LEVEL, FIRST_PLACES, PLACES_AT, squadCap } from '../game/soulbind.ts';
import { HYBRID_MODEL_URLS, loadCharacterModel } from '../render/characterModels.ts';
import { beginFusion, comesAlong, letGo, letGoFromHome, stayHome } from '../world/squadChoices.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { carries } from '../pets/mounts.ts';
import { whoStays } from '../game/homeRoster.ts';
import { kindName } from '../game/creatureName.ts';
import type { Ally } from '../store/gameState.ts';
import { Button, Icon, Panel, Slot } from './primitives/index.ts';
import { Heading } from './menu/MenuPage.jsx';
import { Portrait } from './Portrait.tsx';

const ALL: readonly Hybrid[] = Object.values(HYBRIDS);
const nameOf = (type: string) => `mob.${type}.one` as Line;
/** Every place a squad can have, and the level that brings it: 0 for the first two, which the first morning brings. */
const PLACES = [...Array<number>(FIRST_PLACES).fill(0), ...PLACES_AT.filter((level) => level > BIND_LEVEL)];

/** What is looked at: a place of the squad by its number, one at home by its number there (`home 3`), or a hybrid by its name. */
type Look = { at: number; one: Ally | null } | { hybrid: Hybrid } | { home: number; one: Ally };
function looked(squad: readonly Ally[], home: readonly Ally[], picked: string | null): Look {
  if (picked && picked in HYBRIDS) return { hybrid: HYBRIDS[picked as HybridId] };
  const there = picked?.startsWith('home ') ? Number(picked.slice(5)) : -1;
  if (home[there]) return { home: there, one: home[there] };
  const at = Math.min(PLACES.length - 1, Math.max(0, Number(picked ?? 0) || 0));
  return { at, one: squad[at] ?? null };
}

const Card = ({ id, state, name, on, onPick, children }: { id: string; state: string; name: string; on: boolean; onPick: (id: string) => void; children: ReactNode }) => (
  <button type="button" className="bag-item guide-card" data-testid={`squad-card-${id}`} data-state={state} aria-label={name} aria-pressed={on} onClick={() => onPick(id)}>
    <Slot selected={on}>{children}</Slot>
    <span className="build-name">{name}</span>
    {state === 'ready' && <Icon name="star" size={18} className="guide-bound text-accent" />}
  </button>
);

export function SquadGrid({ picked, onPick }: { picked: string | null; onPick: (id: string) => void }) {
  const t = useT();
  const squad = useGameStore((s) => s.squad), home = useGameStore((s) => s.home), binds = useGameStore((s) => s.binds);
  const now = looked(squad, home, picked), ready = readyIn(squad.map((a) => a.type));
  return (
    <div className="squad">
      <div className="guide-grid">
        {PLACES.map((level, i) => {
          const one = squad[i], on = 'at' in now && now.at === i;
          return one
            ? <Card key={i} id={`${i}`} state="bound" name={one.name ?? kindName(t, one.type, one.starlit)} on={on} onPick={onPick}><Portrait id={one.type} starlit={one.starlit} size={84} /></Card>
            : <Card key={i} id={`${i}`} state="unseen" name={i < binds ? t('squad.free') : level ? t('hud.level', { level }) : t('squad.first')} on={on} onPick={onPick}><Icon name={i < binds ? 'tether' : 'lock'} size={34} className="text-text-muted opacity-60" /></Card>;
        })}
      </div>
      {home.length > 0 && <>
        <Heading>{t('squad.atHome')}</Heading>
        <div className="guide-grid" data-testid="squad-home">
          {home.map((one, i) => <Card key={i} id={`home ${i}`} state="bound" name={one.name ?? kindName(t, one.type, one.starlit)} on={'home' in now && now.home === i} onPick={onPick}><Portrait id={one.type} starlit={one.starlit} size={84} /></Card>)}
        </div>
      </>}
      <Heading>{t('fusion.title')}</Heading>
      <div className="guide-grid">
        {ALL.map((h) => <Card key={h.id} id={h.id} state={ready.includes(h) ? 'ready' : 'seen'} name={t(nameOf(h.id))} on={'hybrid' in now && now.hybrid === h} onPick={onPick}><Portrait id={h.id} size={84} /></Card>)}
      </div>
    </div>
  );
}

export const SquadCount = () => {
  const t = useT();
  const n = useGameStore((s) => s.squad.length), binds = useGameStore((s) => s.binds);
  return <span className="menu-key" data-testid="squad-count">{binds > 0 ? t('squad.count', { n, most: Math.max(n, binds) }) : t('squad.soon')}</span>;
};

/** A button that asks once more before it does what cannot be undone. */
function Ask({ id, label, ask, no, yes, onYes }: { id: string; label: string; ask: string; no: string; yes: string; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant="secondary" data-testid={id} onClick={() => setAsking(true)}>{label}</Button>;
  return (
    <div className="look-ask" data-testid={`${id}-ask`}>
      <p>{ask}</p>
      <Button variant="secondary" autoFocus onClick={() => setAsking(false)}>{no}</Button>
      <Button data-testid={`${id}-yes`} onClick={() => { setAsking(false); onYes(); }}>{yes}</Button>
    </div>
  );
}

export function SquadLook({ picked, onPick, onDone }: { picked: string | null; onPick: (id: string) => void; onDone: () => void }) {
  const t = useT(), touch = isTouchDevice();
  const squad = useGameStore((s) => s.squad), home = useGameStore((s) => s.home), binds = useGameStore((s) => s.binds);
  const now = looked(squad, home, picked), types = squad.map((a) => a.type);
  if ('hybrid' in now) {
    const { hybrid } = now, [a, b] = hybrid.of, name = t(nameOf(hybrid.id)), missing = hybrid.of.filter((type) => !types.includes(type));
    return (
      <Panel key={hybrid.id} variant="base" className="look creature-look" data-testid="squad-look">
        <div className="look-art text-accent-raise"><Portrait id={hybrid.id} size={210} /></div>
        <div className="look-name">{name}</div>
        <div className="look-kind text-accent-raise">{t(nameOf(a))} + {t(nameOf(b))}</div>
        <p className="look-text">{t(`squad.is.${hybrid.id}` as Line)}</p>
        <p className="look-text text-text-muted">{missing.length ? t('fusion.missing', { names: missing.map((type) => t(nameOf(type))).join(t('notice.listSep')) }) : t('fusion.worth')}</p>
        {!missing.length && <Ask id="squad-fuse" label={t('fusion.do')} ask={t('fusion.ask', { a: t(nameOf(a)), b: t(nameOf(b)), name })} no={t('fusion.no')} yes={t('fusion.do')} onYes={() => { void loadCharacterModel(HYBRID_MODEL_URLS[hybrid.id as HybridId]); if (beginFusion(hybrid)) onDone(); }} />}
      </Panel>
    );
  }
  const { one } = now, there = 'home' in now ? now.home : -1, at = 'home' in now ? -1 : now.at;
  if (!one) return (
    <Panel variant="base" className="look creature-look" data-testid="squad-look">
      <div className="look-name">{at < binds ? t('squad.free') : PLACES[at] ? t('hud.level', { level: PLACES[at] }) : t('squad.first')}</div>
      <p className="look-text">{at < binds ? t('squad.how') : PLACES[at] ? t('squad.place', { level: PLACES[at] }) : t('squad.soon')}</p>
    </Panel>
  );
  // Who stays behind if this one comes along.
  const stays = there >= 0 && squad.length >= squadCap(binds) ? squad[whoStays(squad)] : null;
  const kind = kindName(t, one.type, one.starlit), name = one.name ?? kind, c = isCreature(one.type) ? CREATURES[one.type] : null, halves = halfOf(one.type);
  return (
    <Panel key={`${at} ${there} ${one.type}`} variant="base" className="look creature-look" data-testid="squad-look">
      <div className="look-art text-accent-raise"><Portrait id={one.type} starlit={one.starlit} size={210} /></div>
      <div className="look-name">{name}</div>
      {one.name && <div className="look-kind text-accent-raise">{kind}</div>}
      <p className="look-text">{t((c ? `creature.${c.id}.skill` : `squad.is.${one.type}`) as Line)}</p>
      {there < 0 && carries(one.type) && <p className="look-text text-accent-raise">{t('friend.rides')}</p>}
      {c?.evolvesTo && <p className="look-text text-text-muted">{t('squad.wins', { n: Math.min(one.wins ?? 0, c.evolveWins ?? 0), all: c.evolveWins ?? 0, name: t(nameOf(c.evolvesTo)) })}</p>}
      {halves.map((h) => (
        <button key={h.id} type="button" className="look-text text-accent-raise squad-half" onClick={() => onPick(h.id)}>
          {t('squad.half', { other: t(nameOf(h.of.find((type) => type !== one.type) ?? one.type)), name: t(nameOf(h.id)) })}
        </button>
      ))}
      <Button variant="secondary" data-testid="squad-name" onClick={() => { onDone(); useGameStore.getState().setShowPupName(true, { type: one.type, at: there >= 0 ? there : at, home: there >= 0 }); }}>{t(one.name ? 'squad.rename' : 'squad.name')}</Button>
      {there >= 0
        ? <><Button data-testid="squad-along" onClick={() => { comesAlong(useGameStore, there); onPick('0'); }}>{t('squad.along')}</Button>
          {stays && <p className="look-text text-text-muted">{t('squad.along.for', { name: stays.name ?? t(nameOf(stays.type)) })}</p>}</>
        : <Button data-testid="squad-stay" onClick={() => { stayHome(useGameStore, at, one.type); }}>{t('squad.stay')}</Button>}
      <Ask id="squad-let-go" label={t('squad.letGo')} ask={t('squad.letGo.ask', { name })} no={t('squad.keep')} yes={t('squad.letGo')} onYes={() => { if (there >= 0) letGoFromHome(useGameStore, there); else letGo(useGameStore, at, one.type); }} />
      {there < 0 && !touch && <p className="look-text text-text-muted" data-testid="squad-second">{t('second.how', { name, ...secondKeys() })}</p>}
    </Panel>
  );
}

// The Journal's quests: the story at the left with the missions under it, the bounties at the right. It only tells: a
// finished quest pays itself, and the story moves by talking to people.
import React from 'react';
import { useT, type Line, type Say } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { questTitle, questDescription } from '../game/questText.js';
import { BEATS, currentBeat } from '../night/questSpine.ts';
import { STORY } from '../missions/story.ts';
import { missionRuns } from '../missions/live.ts';
import { Icon, Panel } from './primitives/index.ts';
import type { IconName } from './primitives/Icon.tsx';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

/** A quest as the Journal has it (QuestSystem.jsx): its own words are the ones it was authored with, for a key with no line. */
export interface Quest {
  readonly id: string; readonly type?: string; readonly mobType?: string; readonly icon?: IconName;
  readonly title?: string; readonly description?: string; readonly giver?: string; readonly lore?: string;
  readonly target?: number; readonly progress?: number; readonly xpReward?: number; readonly claimed?: boolean;
}

/** The dictionary's words for `key`, or `authored` where it has none. */
const said = (t: Say, key: string, authored: string | null = null) => { const s = t(key as Line); return s === key ? authored : s; };

/** Where the story stands: the beat now, who asked for it, and a cube for each beat told. */
function Story() {
  const t = useT();
  const spine = useGameStore((s) => s.questSpine);
  const told = !!useGameStore((s) => s.spineViews); // its words come with the night's chunk
  const beat = currentBeat(spine);
  if (!told) return null;
  const who = beat ? t(`spine.who.${beat.giver}`) : '';
  return (
    <section data-testid="quest-story">
      <Heading note={<span className="pips text-accent" aria-hidden>{BEATS.map((b, i) => <i key={b.id} data-on={i < (spine?.index ?? 0)} />)}</span>}>{t('quests.story')}</Heading>
      <Panel variant="base" className="story">
        {beat ? <>
          <h4>{t(`spine.${beat.id}.title`)}</h4>
          {spine?.accepted && <p className="story-says">{t(`spine.${beat.id}.${spine.done ? 'offer' : 'wait'}`)}<small>{who}</small></p>}
          <p className="story-now">{!spine?.accepted ? t('quests.offer', { who }) : spine.done ? t('quests.back', { who }) : t(`spine.${beat.id}.ask`)}</p>
        </> : <p className="story-now">{t('quests.told')}</p>}
      </Panel>
    </section>
  );
}

/** The missions heard of, in the story's order. */
function Missions() {
  const t = useT();
  const missions = useGameStore((s) => s.missions);
  // a mission's words come with the missions' chunk; until then t() hands back the key
  const known = STORY.map((id) => ({ id, name: said(t, `mission.${id}.title`), record: missions?.[id] ?? {} }))
    .filter((m) => m.name && Object.values(m.record).some((v) => v === true));
  if (!known.length) return null;
  return (
    <section data-testid="quest-missions">
      <Heading>{t('quests.missions')}</Heading>
      <div className="mission-list">
        {known.map(({ id, name, record }) => {
          const goal = record.done ? null : missionRuns()?.[id]?.goal?.();
          return <div key={id} className="mission" data-done={record.done === true}><Icon name={record.done ? 'check' : 'scroll'} size={22} /><span><b>{name}</b>{(record.done || goal) && <small>{t(goal ?? 'quests.done')}</small>}</span></div>;
        })}
      </div>
    </section>
  );
}

function Bounty({ quest: q }: { quest: Quest }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const target = q.target || 1;
  const n = Math.min(target, q.progress || 0);
  const nth = /^bounty_(\d+)$/.exec(q.id);
  const giver = said(t, `quest.${q.id}.giver`, q.giver);
  const lore = said(t, `quest.${q.id}.lore`, q.lore);
  return (
    <div className="bounty" data-testid="quest-row" data-quest={q.id}>
      <span className="bounty-icon">{q.icon && <Icon name={q.icon} size={30} />}</span>
      <div className="bounty-words">
        <h4>{nth ? t('quest.bounty.title', { n: Number(nth[1]) + 1 }) : questTitle(t, locale, q)}</h4>
        <p>{questDescription(t, locale, q)}</p>
        {lore && <p className="bounty-lore">{lore}</p>}
        {giver && <small>{giver}</small>}
      </div>
      <div className="bounty-far">
        <b>{n} / {target}</b>
        {!!q.xpReward && <small>{t('quests.pays', { xp: q.xpReward })}</small>}
      </div>
      <i className="bounty-bar" aria-hidden><i style={{ transform: `scaleX(${n / target})` }} /></i>
    </div>
  );
}

export const QuestLog = React.memo(({ quests = [], onClose }: { quests?: readonly Quest[]; onClose: () => void }) => {
  const t = useT();
  return (
    <MenuPage testId="quest-log-panel" label={t('panel.questLog')} onClose={onClose}>
      <div className="menu-cols quests">
        <div className="quests-told menu-scroll"><Story /><Missions /></div>
        <div className="menu-col">
          <Heading note={quests.length || null}>{t('quests.bounties')}</Heading>
          <div className="menu-scroll bounties">
            {quests.map((q) => <Bounty key={q.id} quest={q} />)}
            {quests.length === 0 && <p className="menu-key">{t('quests.none')}</p>}
          </div>
        </div>
      </div>
    </MenuPage>
  );
});

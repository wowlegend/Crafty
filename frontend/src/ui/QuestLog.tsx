// The Journal's quests: the road through the story at the left, the bounties at the right. It only tells: a
// finished quest pays itself, and the story moves by talking to people.
import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useT, type Line, type Say } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { questTitle, questDescription } from '../game/questText.js';
import { mended, PIECES, stepDone, STORY } from '../game/story.ts';
import { begun, goalOf, ground } from '../game/road.ts';
import { roadLine } from '../world/roadLine.ts';
import { RingGlyph } from './hud/RoadLine.tsx';
import { missionRuns } from '../missions/live.ts';
import { worldHears } from '../net/role.ts';
import { questRewards } from '../game/questRewards.ts';
import { getItemRarity } from '../data/items.ts';
import { Button, Coin, Icon } from './primitives/index.ts';
import { applyPanelWrites, panelWrites } from './panelGroups.ts';
import { MenuPage, Heading } from './menu/MenuPage.jsx';
import { itemName } from './menu/names.ts';
import { ItemIcon } from './panels/itemUi.tsx';
import type { Quest } from '../quests/journal.ts';

/** The dictionary's words for `key`, or `authored` where it has none. */
const said = (t: Say, key: string, authored: string | null = null) => { const s = t(key as Line); return s === key ? authored : s; };

/** The step they are on opens in sight, however many are behind it. */
const intoView = (row: HTMLElement | null) => { row?.scrollIntoView?.({ block: 'center' }); };

/** The road through the game (game/road.ts), step by step: what is behind the player, what is to do now and why, and what lies ahead. The
 *  step that is lit is the one the screen's own line names (ui/hud/Way.tsx). A place nobody has told them of yet is only another broken place. */
function Path() {
  const t = useT();
  const game = useGameStore(useShallow(({ questSpine, missions, bossTier, bossDefeated, missionHere, hearthLit, coach, isDay, hearthFlame, dawnRush, siege, playerPosition, spineViews, missionViews }) => ({ questSpine, missions, bossTier, bossDefeated, missionHere, hearthLit, coach, isDay, hearthFlame, dawnRush, siege, playerPosition, spineViews, missionViews })));
  if (!game.spineViews || !game.missionViews) return null; // its words come with the night's chunk and the missions'
  const goal = goalOf(game), here = ground(game), lit = game.hearthLit !== false, held = begun(game), now = roadLine({ ...game, gameTime: useGameStore.getState().gameTime });
  if (held && !worldHears('missions')) return <p className="menu-key">{t('mission.sleeps')}</p>;
  const steps: { id: string; done: boolean; name: Line; why?: Line; goal?: Line | null }[] = [
    { id: 'fire', done: lit, name: 'path.fire', why: 'path.fire.why' },
    { id: 'night', done: held, name: 'path.night', why: 'path.night.why', goal: now },
    ...STORY.map((id) => {
      const r = game.missions?.[id], known = id === 'dragon' || !!(r?.heard || r?.seen || r?.done);
      const own = id === here || (id === goal && r?.seen); // its own next step tells where it is: only to who is there or has been
      return { id, done: stepDone(game, id), name: (id === 'dragon' ? 'path.dragon' : known ? `mission.${id}.title` : 'path.later') as Line, why: known ? `path.${id}.why` as Line : undefined, goal: (own && missionRuns()?.[id]?.goal?.()) || now };
    }),
  ];
  const at = here ?? steps.find((s) => !s.done)?.id;
  return (
    <section data-testid="quest-story">
      <Heading note={<span className="path-ring"><RingGlyph size={26} />{mended(game.missions)}/{PIECES.length}</span>}>{t('quests.story')}</Heading>
      <ol className="path">
        {steps.map((s) => (
          <li key={s.id} className="mission" data-step={s.id} data-done={s.done} data-now={s.id === at || undefined} aria-current={s.id === at ? 'step' : undefined} ref={s.id === at ? intoView : undefined}>
            <Icon name={s.done ? 'check' : s.id === at ? 'scroll' : 'lock'} size={22} />
            <span><b>{t(s.name)}</b>
              {(s.done || s.id === at) && s.why && <small>{t(s.why)}</small>}
              {s.id === at && goal !== 'fight' && s.goal && <em>{t(s.goal)}</em>}</span>
          </li>
        ))}
      </ol>
      {!at && (goal === 'free' || now) && <p className="story-now">{t(goal === 'free' ? 'path.end' : now!)}</p>}
      {game.missions?.maps?.seen && <Button variant="secondary" data-testid="quest-sea-map" onClick={() => applyPanelWrites(panelWrites('showSeaMap'), useGameStore.getState())}><Icon name="map" size={22} />{t('maps.chart.title')}</Button>}
    </section>
  );
}

/** Who comes tonight (night/lords/hud.tsx), over the bounties: the road scrolls to where the player is on it. */
function Tonight() {
  const Card = useGameStore((s) => s.lordViews?.Tonight);
  return Card ? <Card /> : null;
}

function Bounty({ quest: q }: { quest: Quest }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const target = q.target || 1;
  const n = Math.min(target, q.progress || 0);
  const nth = /^bounty_(\d+)$/.exec(q.id);
  const giver = said(t, `quest.${q.id}.giver`, q.giver);
  const lore = said(t, `quest.${q.id}.lore`, q.lore);
  const pays = questRewards(q);
  return (
    <div className="bounty" data-testid="quest-row" data-quest={q.id}>
      <span className="bounty-icon">{q.icon && <Icon name={q.icon} size={30} />}</span>
      <div className="bounty-words">
        <h4>{nth ? t('quest.bounty.title', { n: Number(nth[1]) + 1 }) : questTitle(t, locale, q)}</h4>
        <p>{questDescription(t, locale, q)}</p>
        {lore && <p className="bounty-lore">{lore}</p>}
        {giver && <small>{giver}</small>}
        <p className="bounty-pays" data-testid="quest-pays">
          {pays.item && <span className={`text-rarity-${getItemRarity(pays.item.item)}`}><ItemIcon itemName={pays.item.item} size={30} />{itemName(t, pays.item.item)}{pays.item.count > 1 && ` \u00d7${pays.item.count}`}</span>}
          {pays.coins > 0 && <span aria-label={t('gear.coins', { n: pays.coins })}><Coin size={20} />{pays.coins}</span>}
          {pays.xp > 0 && <span>{t('quests.pays', { xp: pays.xp })}</span>}
        </p>
      </div>
      <div className="bounty-far">
        <b>{n} / {target}</b>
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
        <div className="quests-told menu-scroll"><Path /></div>
        <div className="menu-col">
          <Tonight />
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

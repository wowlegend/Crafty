// The Journal's feats: what the player has shown they can do (game/feats.js), the milestones, and the run in numbers.
import React from 'react';
import { useT } from '../i18n/i18n.js';
import { progressOf } from '../game/feats.js';
import { Icon } from './primitives/index.js';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

const STATS = [['kills', 'sword', 'text-danger'], ['spells', 'magic', 'text-spell-arcane'], ['chests', 'chest-closed', 'text-warn'], ['blocks_placed', 'home', 'text-success'], ['blocks_broken', 'pickaxe', 'text-info'], ['deaths', 'skull', 'text-text-muted']];

function Feat({ feat, stats, won }) {
  const t = useT();
  const far = feat.target > 1 ? Math.min(feat.target, progressOf(stats, feat)) : null;
  return (
    <div className="feat" data-testid={`achievement-${feat.id}`} data-unlocked={won ? 'true' : 'false'}>
      <span className="feat-mark"><Icon name={feat.icon} size={30} /></span>
      <span className="feat-words">
        <b>{t(`feat.${feat.id}`)}</b>
        <small>{t(`feat.${feat.id}.what`)}</small>
        {!won && far !== null && <span className="feat-far"><i><i style={{ transform: `scaleX(${far / feat.target})` }} /></i>{far} / {feat.target}</span>}
      </span>
      {won && <Icon name="check" size={20} className="text-accent-raise" />}
    </div>
  );
}

export const AchievementsPanel = React.memo(({ achievements, unlockedAchievements, stats, onClose }) => {
  const t = useT();
  const groups = [['feats', achievements.filter((a) => a.kind === 'feat')], ['milestones', achievements.filter((a) => a.kind !== 'feat')]].filter(([, list]) => list.length);
  const won = (list) => list.filter((a) => unlockedAchievements.has(a.id)).length;
  return (
    <MenuPage testId="achievements-panel" label={t('panel.tab.feats')} onClose={onClose}>
      <div className="menu-cols feats">
        <div className="feats-list menu-scroll">
          {groups.map(([id, list]) => (
            <section key={id} data-testid={`achievements-${id}`}>
              <Heading note={t('feats.count', { n: won(list), total: list.length })}>{t(`feats.${id}`)}</Heading>
              <div className="feats-grid">{list.map((a) => <Feat key={a.id} feat={a} stats={stats} won={unlockedAchievements.has(a.id)} />)}</div>
            </section>
          ))}
        </div>
        <div className="menu-col">
          <Heading>{t('feats.stats')}</Heading>
          <dl className="run-stats">
            {STATS.map(([key, icon, tone]) => <div key={key}><Icon name={icon} size={24} className={tone} /><dd>{stats?.[key] ?? 0}</dd><dt>{t(`feats.${key}`)}</dt></div>)}
          </dl>
        </div>
      </div>
    </MenuPage>
  );
});

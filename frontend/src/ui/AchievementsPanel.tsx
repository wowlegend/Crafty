// The Journal's feats: what the player has shown they can do (game/feats.js), the milestones, and the run in numbers.
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { ACHIEVEMENTS, statsOr } from '../quests/journal.ts';
import { progressOf, type Mark, type QuestStats } from '../game/feats.ts';
import { Icon } from './primitives/index.ts';
import type { IconName } from './primitives/Icon.tsx';
import { MenuPage, Heading } from './menu/MenuPage.jsx';

const STATS = [['kills', 'sword', 'text-danger'], ['spells', 'magic', 'text-spell-arcane'], ['chests', 'chest-closed', 'text-warn'], ['blocks_placed', 'home', 'text-success'], ['caves', 'pickaxe', 'text-info'], ['deaths', 'skull', 'text-text-muted']] as const satisfies readonly (readonly [keyof QuestStats, IconName, string])[];

type Shown = Mark & { readonly kind?: string };
type Stats = Partial<QuestStats>;
const ALL: readonly Shown[] = ACHIEVEMENTS;
const GROUPS = [['feats', ALL.filter((a) => a.kind === 'feat')], ['milestones', ALL.filter((a) => a.kind !== 'feat')]] as const;

function Feat({ feat, stats, won }: { feat: Shown; stats: Stats; won: boolean }) {
  const t = useT();
  const target = feat.target ?? 1;
  const far = target > 1 ? Math.min(target, progressOf(stats, feat)) : null;
  return (
    <div className="feat" data-testid={`achievement-${feat.id}`} data-unlocked={won ? 'true' : 'false'}>
      <span className="feat-mark"><Icon name={feat.icon} size={30} /></span>
      <span className="feat-words">
        <b>{t(`feat.${feat.id}`)}</b>
        <small>{t(`feat.${feat.id}.what`)}</small>
        {!won && far !== null && <span className="feat-far"><i><i style={{ transform: `scaleX(${far / target})` }} /></i>{far} / {target}</span>}
      </span>
      {won && <Icon name="check" size={20} className="text-accent-raise" />}
    </div>
  );
}

export function AchievementsPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const log = useGameStore((s) => s.questState), stats = statsOr(log?.stats), unlockedAchievements = new Set(log?.unlockedAchievements);
  const won = (list: readonly Shown[]) => list.filter((a) => unlockedAchievements.has(a.id)).length;
  return (
    <MenuPage testId="achievements-panel" label={t('panel.tab.feats')} onClose={onClose}>
      <div className="menu-cols feats">
        <div className="feats-list menu-scroll">
          {GROUPS.map(([id, list]) => (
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
}

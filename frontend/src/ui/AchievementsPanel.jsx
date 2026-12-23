import React from 'react';
import { m } from 'framer-motion';
import { Panel, Button, Icon, Modal } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import { named } from '../i18n/names.js';
import './panels/panelStrings.js';

// The Journal's feats tab: the achievements and the run's stats. An on-demand panel, so it rides the lazy panel chunk
// (ui/panels/lazyPanels.js) and stays out of the boot chunk; the achievements themselves (QuestSystem.jsx ACHIEVEMENTS)
// and the stats it reads are the quest system's.
export const AchievementsPanel = React.memo(({ achievements, unlockedAchievements, stats, onClose }) => {
    const t = useT();
    const statCells = [
        { value: stats.kills, label: t('feats.kills'), color: 'text-danger' },
        { value: stats.spells, label: t('panel.tab.spells'), color: 'text-spell-arcane' },
        { value: stats.chests, label: t('feats.chests'), color: 'text-accent' },
        { value: stats.blocks_placed, label: t('feats.built'), color: 'text-success' },
        { value: stats.blocks_broken, label: t('feats.mined'), color: 'text-info' },
        { value: stats.deaths, label: t('feats.deaths'), color: 'text-warn' },
    ];

    return (
        <Modal
            testId="achievements-panel"
            label={t('panel.tab.feats')}
            className="absolute inset-0 z-50 under-tabs grid place-items-center bg-ink/75 animate-fade-in"
            onClose={onClose}
        >
            <m.div
                initial={{ scale: 0.8, y: 30 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.8, y: 30 }}
                className="max-w-lg w-full mx-4 max-h-full flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                <Panel variant="raise" className="overflow-hidden p-0 min-h-0 flex flex-col">
                    {/* Header bar */}
                    <div className="flex items-center justify-between px-5 py-4 bar-top bg-panel-raise border-b-chrome border-ink flex-none">
                        <span className="flex items-center gap-2 font-display text-xl uppercase tracking-wide text-accent">
                            <Icon name="star" size={24} className="text-accent" /> {t('panel.tab.feats')}
                        </span>
                        <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                            <Icon name="close" size={18} />
                        </Button>
                    </div>

                    <div className="p-5 overflow-y-auto">
                        <div className="text-text-muted text-xs mb-4 tabular-nums">
                            {t('feats.unlocked', { n: achievements.filter((a) => unlockedAchievements.has(a.id)).length, total: achievements.length })}
                        </div>

                        {[
                            { key: 'feats', label: t('feats.feats'), list: achievements.filter((a) => a.kind === 'feat') },
                            { key: 'milestones', label: t('feats.milestones'), list: achievements.filter((a) => a.kind !== 'feat') },
                        ].filter((g) => g.list.length > 0).map((group) => (
                            <section key={group.key} data-testid={`achievements-${group.key}`} className="mb-4">
                                <h3 className="font-display text-sm uppercase tracking-wide text-text mb-2">{group.label}</h3>
                                <div className="grid grid-cols-2 gap-3">
                                    {group.list.map(ach => {
                                        const unlocked = unlockedAchievements.has(ach.id);
                                        return (
                                            <Panel
                                                key={ach.id}
                                                variant="inset"
                                               
                                                className={unlocked ? 'p-3' : 'p-3 opacity-50'}
                                                data-testid={`achievement-${ach.id}`}
                                                data-unlocked={unlocked ? 'true' : 'false'}
                                            >
                                                <div className="mb-1 text-2xl">
                                                    {unlocked
                                                        ? <Icon name={ach.icon} size={28} className="text-accent" />
                                                        : <Icon name="lock" size={28} className="text-text-muted" />}
                                                </div>
                                                <div className={`text-xs font-bold ${unlocked ? 'text-accent' : 'text-text-muted'}`}>
                                                    {named(t, `feat.${ach.id}.title`, ach.title)}
                                                </div>
                                                <div className="text-text-muted text-xs mt-0.5">{named(t, `feat.${ach.id}.desc`, ach.description)}</div>
                                            </Panel>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}

                        {/* Stats summary */}
                        <div className="mt-5 pt-4 border-t-chrome border-ink">
                            <h3 className="flex items-center gap-1.5 font-display text-sm uppercase tracking-wide text-text mb-2">
                                <Icon name="upgrade" size={16} className="text-text-muted" /> {t('feats.stats')}
                            </h3>
                            <div className="grid grid-cols-3 gap-2 text-xs">
                                {statCells.map(cell => (
                                    <Panel key={cell.label} variant="inset" className="text-center p-2">
                                        <div className={`${cell.color} font-bold text-lg tabular-nums`}>{cell.value}</div>
                                        <div className="text-text-muted">{cell.label}</div>
                                    </Panel>
                                ))}
                            </div>
                        </div>
                    </div>
                </Panel>
            </m.div>
        </Modal>
    );
});

import React from 'react';
import { Modal, Panel, Icon, Button } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { questTitle, questDescription, questGiver, questLore } from '../game/questText.js';
import { useStoryTasks } from './storyTasks.ts';

// The Journal's Quests tab (J): what the story asks and the mission in hand, whole, then each counter quest with its giver,
// what they said (game/questLore.js), its objective and its count. It is only read: a quest claims itself.
export const QuestLog = React.memo(({ quests = [], onClose }) => {
    const t = useT();
    const locale = useGameStore((s) => s.locale) || 'en';
    const tasks = useStoryTasks(t);
    return (
        <Modal
            testId="quest-log-panel"
            label={t('panel.questLog')}
            className="absolute inset-0 bg-ink/75 under-tabs grid place-items-center z-50 select-none animate-fade-in"
            onClose={onClose}
        >
            <Panel
                variant="raise"
                shadow="shadow-elev-xl"
                className="w-[460px] max-w-[95vw] max-h-full overflow-hidden p-0 flex flex-col"
                onClick={e => e.stopPropagation()}
            >
                {/* Header bar */}
                <div className="flex items-center justify-between px-5 py-4 bar-top bg-panel-raise border-b-chrome border-ink flex-none">
                    <div className="flex items-center gap-3">
                        <Icon name="scroll" size={26} className="text-accent" />
                        <span className="font-display text-xxl tracking-wide">{t('panel.questLog')}</span>
                    </div>
                    <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9">
                        <Icon name="close" size={18} />
                    </Button>
                </div>

                <div className="flex flex-col gap-3 px-5 pt-5 pb-5 overflow-y-auto">
                    {tasks.map((task) => (
                        <Panel key={task.id} variant="inset" className="p-3" style={{ '--edge': 'rgb(var(--ui-accent) / 0.8)' }} data-testid={`journal-task-${task.id}`}>
                            <div className="flex items-center gap-2 text-text font-bold text-sm">
                                <Icon name="compass" size={16} className="text-accent flex-none" />
                                <span className="flex-1 min-w-0">{task.title}</span>
                            </div>
                            {task.giver && <div className="text-[11px] text-accent uppercase tracking-wider mt-0.5">{task.giver}</div>}
                            {task.said && <div className="text-xs text-text-muted italic mt-1 leading-snug">{task.said}</div>}
                            <div className="text-xs text-text font-bold mt-2 leading-snug first-letter:uppercase">{task.next}</div>
                        </Panel>
                    ))}
                    {quests.map((q) => {
                        const target = q.target || 1;
                        const pct = Math.min(100, Math.round(((q.progress || 0) / target) * 100));
                        return (
                            <Panel key={q.id} variant="inset" className="p-3">
                                <div className="flex items-center gap-2 text-text font-bold text-sm">
                                    {q.icon && <Icon name={q.icon} size={16} className="text-accent flex-none" />}
                                    <span className="flex-1 min-w-0">{questTitle(t, locale, q)}</span>
                                    {q.completed && <Icon name="check" size={15} className="text-success flex-none" />}
                                </div>
                                {q.giver && <div className="text-[11px] text-accent uppercase tracking-wider mt-0.5">{questGiver(t, q)}</div>}
                                {q.lore && <div className="text-xs text-text-muted italic mt-1 leading-snug">{questLore(t, q)}</div>}
                                <div className="text-[11px] text-text-muted mt-2">{questDescription(t, locale, q)}</div>
                                {/* Objective progress */}
                                <div className="mt-1.5">
                                    <div className="h-2 rounded-sm bg-panel-inset border-chrome border-ink overflow-hidden">
                                        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                                    </div>
                                    <div className="text-[10px] text-text-muted tabular-nums text-right mt-0.5">{q.progress || 0} / {target}</div>
                                </div>
                            </Panel>
                        );
                    })}
                    {quests.length + tasks.length === 0 && (
                        <div className="text-text-muted text-sm text-center py-6">{t('quest.none')}</div>
                    )}
                </div>

                {/* Footer Tip */}
                <div className="text-[10px] text-text-muted uppercase tracking-widest text-center bar-bottom border-t-chrome border-ink px-5 py-2 bg-panel-inset flex-none empty:hidden">
                    {t('panel.footer.journal')}
                </div>
            </Panel>
        </Modal>
    );
});

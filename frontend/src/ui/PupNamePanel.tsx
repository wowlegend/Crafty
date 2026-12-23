import React, { useState } from 'react';
import { Modal, Panel, Button, Icon } from './primitives/index.js';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { checkName, NAME_IDEAS, NAME_MAX } from '../pets/names.ts';

// Where the storm pup gets its name (pets/pup.ts), at its rescue and again whenever the player wants another. What a name
// may be is pets/names.ts's to say; this asks for a different one kindly and offers some. Its words come with the missions.
export const PupNamePanel = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale);
  const pup = useGameStore((s) => s.pup);
  const [text, setText] = useState(pup?.name ?? '');
  const [why, setWhy] = useState<string | null>(null);
  const keep = (raw: string) => {
    const said = checkName(raw);
    if (!said.ok) { setWhy(said.why); return; }
    const s = useGameStore.getState();
    if (s.pup) useGameStore.setState({ pup: { ...s.pup, name: said.name } });
    s.addNotification?.(t('pup.named', { name: said.name }), 'success');
    onClose();
  };
  return (
    <Modal testId="pup-name-panel" label={t('pup.name.title')} className="absolute inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" onClose={onClose}>
      <Panel variant="raise" shadow="shadow-elev-xl" className="w-[420px] max-w-[94vw] p-5 flex flex-col gap-4" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="font-display text-xl text-text">{t('pup.name.title')}</div>
            <div className="text-sm text-text-muted mt-1">{pup?.name ? t('pup.name.again') : t('pup.name.hint')}</div>
          </div>
          <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="w-9 h-9 flex-none">
            <Icon name="close" size={18} className={undefined} />
          </Button>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); keep(text); }}>
          <input data-testid="pup-name-field" type="text" value={text} maxLength={NAME_MAX * 2} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
            aria-label={t('pup.name.title')} aria-invalid={why ? 'true' : undefined}
            onChange={(e) => { setText(e.target.value); setWhy(null); }} onKeyDown={(e) => e.stopPropagation()}
            className="flex-1 min-w-0 select-text bg-slot text-text text-base px-3 py-2 border-chrome border-ink rounded-md" />
          <Button type="submit" data-testid="pup-name-keep">{t('pup.name.keep')}</Button>
        </form>
        <div role="status" data-testid="pup-name-why" className="min-h-[20px] text-sm text-accent">{why ? t(`pup.name.why.${why}`, { n: NAME_MAX }) : ''}</div>
        <div className="flex flex-wrap gap-2" data-testid="pup-name-ideas">
          {(NAME_IDEAS[locale as keyof typeof NAME_IDEAS] ?? NAME_IDEAS.en).map((n) => (
            <Button key={n} variant="secondary" size="sm" onClick={() => { setText(n); setWhy(null); }}>{n}</Button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} data-testid="pup-name-later">{t('pup.name.later')}</Button>
      </Panel>
    </Modal>
  );
});
PupNamePanel.displayName = 'PupNamePanel';

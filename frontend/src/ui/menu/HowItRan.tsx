import { useState } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.js';
import { Button, Icon } from '../primitives/index.ts';
import { diary } from '../../render/thisRun.ts';
import type { Run } from '../../render/runDiary.ts';
import { diaryText, runWords } from './runText.ts';

/** The last visits in words, shut until asked for, and a button that puts all of them on the clipboard. */
export function HowItRan() {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const reader = { t, locale, now: Date.now() };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(diaryText(runs ?? [], navigator.userAgent, reader));
      setCopied(true);
    } catch { setCopied(false); } // no clipboard, or not allowed: the words below can be selected
  };
  return (
    <>
      <div className="set-row">
        <b>{t('ran.name')}</b><small>{t('ran.what')}</small>
        <div className="set-ctl">
          <Button variant="secondary" size="sm" className="min-h-[40px]" aria-expanded={!!runs} aria-label={t('ran.name')} data-testid="how-it-ran" onClick={() => { setRuns(runs ? null : diary.runs()); setCopied(null); }}>{runs ? t('ran.hide') : t('ran.show')}</Button>
        </div>
      </div>
      {runs && (
        <div className="ran" data-testid="how-it-ran-list">
          {!runs.length && <p>{t('ran.none')}</p>}
          {!!runs.length && <Button variant="secondary" size="sm" className="min-h-[40px] justify-self-start" data-testid="how-it-ran-copy" onClick={copy}>{copied && <Icon name="check" size={16} />}{copied ? t('ran.copied') : t('ran.copy')}</Button>}
          {copied === false && <p role="status">{t('ran.copyFailed')}</p>}
          {runs.map((run) => {
            const { head, says } = runWords(run, reader);
            return <section key={run.start}><b>{head}</b><p>{says.join(' ')}</p></section>;
          })}
        </div>
      )}
    </>
  );
}

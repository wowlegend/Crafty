import React, { useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { Button, Icon, Modal, Panel } from '../../ui/primitives/index.js';
import { colourHex, nameText } from '../names.js';
import { closeWorld, goHome, letIn, newCode, openWorld, removeFriend, turnAway, useCoop } from '../session.js';
import { normalizeCode } from '../signal.js';
import { isTouchDevice } from '../../input/touchDevice';
import { mergeStrings } from '../../night/nightStrings.js';
import { CardPicker } from './CardPicker.jsx';
import { COOP_STRINGS } from './coopStrings.js';

mergeStrings(COOP_STRINGS);

const Gem = ({ colour }) => <span className="h-4 w-4 flex-none rotate-45 border-2 border-ink" style={{ background: colourHex(colour) }} />;

function Invite({ code, link }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const share = isTouchDevice() && !!navigator.share;
  const send = async () => {
    try {
      if (share) { await navigator.share({ title: 'Crafty', url: link }); return; }
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* closed the sheet, or no clipboard: the code is on the screen */ }
  };
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="text-sm text-text-muted">{t('coop.code')}</div>
      <div className="select-text font-mono text-4xl font-bold tracking-[0.2em] text-accent" data-testid="coop-code">{code}</div>
      <Button onClick={send} data-testid="coop-copy">{copied && t('coop.copied')}{!copied && (share ? t('coop.share') : t('coop.copy'))}</Button>
      <p className="max-w-sm text-center text-sm text-text-muted">{t('coop.howto')} {t('coop.direct')}</p>
      <div className="flex items-center gap-3">
        <Button size="sm" variant="secondary" className="flex-none" onClick={() => newCode()} data-testid="coop-new-code">{t('coop.newCode')}</Button>
        <span className="max-w-xs text-sm text-text-muted">{t('coop.newCode.about')}</span>
      </div>
    </div>
  );
}

function JoinByCode() {
  const t = useT();
  const [text, setText] = useState('');
  const code = normalizeCode(text);
  const go = () => { if (code) location.search = `join=${encodeURIComponent(code)}`; };
  return (
    <form className="flex items-center justify-center gap-2 border-t-2 border-ink pt-4" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label className="text-sm text-text-muted" htmlFor="coop-code-in">{t('coop.enterCode')}</label>
      <input id="coop-code-in" value={text} onChange={(e) => setText(e.target.value.toUpperCase())} onKeyDown={(e) => e.stopPropagation()} maxLength={12} autoComplete="off"
        className="w-32 rounded-md border-chrome border-ink bg-well px-2 py-1 text-center font-mono text-lg tracking-widest text-text" />
      <Button type="submit" size="sm" disabled={!code}>{t('coop.join.short')}</Button>
    </form>
  );
}

/** The friends panel: open the world, see who knocks and who is here; for a guest, the way home. */
export function CoopPanel({ onClose }) {
  const t = useT();
  const { role, status, problem, code, link, requests, friends } = useCoop();
  const locale = useGameStore((s) => s.locale);
  const started = useGameStore((s) => s.gameStarted);
  const visitedOver = status === 'ended';
  return (
    <Modal testId="coop-panel" label={t('coop.title')} onClose={onClose} className="fixed inset-0 grid place-items-center bg-ink/75 z-50">
      <Panel variant="raise" shadow="shadow-elev-xl" className="flex max-h-[90vh] w-[520px] max-w-[95vw] flex-col overflow-hidden p-0" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-none items-center justify-between border-b-chrome border-ink bg-panel-raise px-5 py-4">
          <span className="font-display text-xxl tracking-wide">{t('coop.title')}</span>
          <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} onClick={onClose} className="h-9 w-9"><Icon name="close" size={18} /></Button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 py-5">
          {role === 'solo' && !visitedOver && (
            <>
              <p className="text-center text-text-muted">{t('coop.about')}</p>
              <CardPicker />
              {problem && <p className="text-center font-semibold text-warn" role="alert">{t(`coop.why.${problem}`)}</p>}
              <Button size="lg" onClick={openWorld} disabled={status === 'opening'} data-testid="coop-open">{status === 'opening' ? t('coop.opening') : t('coop.open')}</Button>
              {!started && <JoinByCode />}
            </>
          )}
          {role === 'host' && <Invite code={code} link={link} />}
          {role === 'host' && problem && <p className="text-center text-sm text-warn">{t(`coop.why.${problem}`)}</p>}
          {role === 'guest' && <p className="text-center text-lg text-text">{t('coop.visiting', { name: nameText(friends.find((f) => f.id === 0)?.name, locale) })}</p>}
          {requests.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-md border-chrome border-accent bg-panel px-3 py-2" data-testid="coop-request">
              <Gem colour={r.colour} />
              <span className="flex-1 text-text">{t('coop.wants', { name: nameText(r.name, locale) })}</span>
              <Button size="sm" onClick={() => letIn(r.id)} data-testid="coop-let-in">{t('coop.letIn')}</Button>
              <Button size="sm" variant="secondary" onClick={() => turnAway(r.id)}>{r.refused ? t('coop.block') : t('coop.notNow')}</Button>
            </div>
          ))}
          {role !== 'solo' && (
            <div className="flex flex-col gap-2">
              <div className="text-sm text-text-muted">{t('coop.here')}</div>
              {friends.length === 0 && <p className="text-text-muted">{t('coop.nobody')}</p>}
              {friends.map((f) => (
                <div key={f.id} className="flex items-center gap-3" data-testid="coop-friend">
                  <Gem colour={f.colour} />
                  <span className="flex-1 text-text">{nameText(f.name, locale)}</span>
                  <span className="text-sm text-text-muted">{f.here ? t('coop.level', { n: f.level }) : t('coop.arriving')}</span>
                  {role === 'host' && <Button size="sm" variant="ghost" onClick={() => removeFriend(f.id)}>{t('coop.remove')}</Button>}
                </div>
              ))}
            </div>
          )}
          {role !== 'solo' && !isTouchDevice() && <p className="text-sm text-text-muted">{t('coop.keys')}</p>}
          {role === 'host' && <Button variant="secondary" onClick={closeWorld} data-testid="coop-close">{t('coop.close')}</Button>}
          {role === 'guest' && <Button variant="secondary" onClick={goHome} data-testid="coop-leave">{t('coop.leave')}</Button>}
        </div>
      </Panel>
    </Modal>
  );
}

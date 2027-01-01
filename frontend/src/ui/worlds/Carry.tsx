// Worlds in and out of this browser (game/worldCode.ts): a world as a link or a file, and either of them brought in. No
// account and no server: the link holds the world itself.
import { useEffect, useRef, useState } from 'react';
import { useT, type Line } from '../../i18n/i18n.ts';
import { LINK_HOLDS, keepAsFile, landsAllHere, landWorlds, linkOf, packWorlds, toClipboard, type Landed } from '../../game/worldCode.ts';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { Button, Icon } from '../primitives/index.ts';

type Say = (ok: boolean, key: Line) => void;

/** What a world's row says when it is to be taken along: the link is made before the press, since a clipboard is given only inside one. */
export function TakeWorld({ id, name, say, onDone }: { id: string; name: string; say: Say; onDone: () => void }) {
  const t = useT();
  const [code, setCode] = useState<string | null>(null), [link, setLink] = useState<string | null>(null);
  useEffect(() => { void (async () => {
    const made = await packWorlds([id]), short = made && made.length > LINK_HOLDS ? await packWorlds([id], false, LINK_HOLDS) : made;
    if (!made) { say(false, 'worlds.gone'); return; }
    setLink(short && short.length <= LINK_HOLDS ? short : null);
    setCode(made);
  })(); }, [id, say]);
  const copy = () => { if (link) void toClipboard(linkOf(link)).then((ok) => { say(ok, ok ? 'worlds.linkCopied' : 'worlds.noClipboard'); if (ok) onDone(); }); };
  // Past what every browser opens, a link would be copied and lead nowhere: the file holds any of them, and a link may still hold one without its lands.
  const tooLong = !!code && code.length > LINK_HOLDS;
  const keep = () => { if (code) void keepAsFile(code, isTouchDevice()).then((ok) => { if (ok) onDone(); }); };
  return (
    <div className="world-ask" role="group" aria-label={t('worlds.take')}>
      <p>{t(!tooLong ? 'worlds.takeWhat' : link ? 'worlds.takeLands' : 'worlds.takeFile', { name })}</p>
      <Button variant="secondary" onClick={onDone}>{t('worlds.cancel')}</Button>
      <Button variant={tooLong ? 'primary' : 'secondary'} disabled={!code} onClick={keep} data-testid="world-keep-file">{t('worlds.asFile')}</Button>
      {(!tooLong || link) && <Button variant={tooLong ? 'secondary' : 'primary'} disabled={!code} onClick={copy} data-testid="world-copy-link">{t('worlds.copyLink')}</Button>}
    </div>
  );
}

/** The row that brings worlds in: what was copied, or a file. Where the browser keeps the clipboard to itself, a field to paste into. */
export function BringWorlds({ say, onLanded, onDone }: { say: Say; onLanded: (landed: Landed) => void; onDone: () => void }) {
  const t = useT();
  const [field, setField] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const land = async (text: string) => {
    const landed = await landWorlds(text, { asItWas: true });
    if (!landed) { say(false, 'worlds.notOne'); return false; }
    say(landed.full === 0 && landsAllHere(landed), landed.full ? 'worlds.noRoom' : !landsAllHere(landed) ? 'worlds.landsStay' : landed.had === landed.ids.length ? 'worlds.hadIt' : 'worlds.brought');
    onLanded(landed);
    return true;
  };
  const paste = async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { /* not given: it is pasted by hand */ }
    if (!text.trim() || !(await land(text))) setField(true);
  };
  return (
    <div className="world-ask" role="group" aria-label={t('worlds.bring')}>
      <p>{t('worlds.bringWhat')}</p>
      {field && <input autoFocus className="field" type="text" autoComplete="off" aria-label={t('worlds.pasteHere')} placeholder={t('worlds.pasteHere')} data-testid="world-paste-field" value=""
        onChange={(e) => { void land(e.target.value); }} />}
      <Button variant="secondary" onClick={onDone}>{t('worlds.cancel')}</Button>
      <Button variant="secondary" onClick={() => file.current?.click()} data-testid="world-from-file">{t('worlds.fromFile')}</Button>
      {!field && <Button variant="primary" onClick={() => { void paste(); }} data-testid="world-paste"><Icon name="check" size={18} />{t('worlds.paste')}</Button>}
      <input ref={file} type="file" accept=".txt,text/plain" hidden data-testid="world-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then(land); }} />
    </div>
  );
}

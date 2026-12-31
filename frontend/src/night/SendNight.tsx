// SendNight.tsx: over a paused game, the night that just ended as a line to send: into the phone's own share sheet, or to be pasted.
import { useState } from 'react';
import { useT } from '../i18n/i18n.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { toClipboard } from '../game/worldCode.ts';
import { Icon } from '../ui/primitives/index.ts';
import { count } from '../utils/counts.ts';
import { saveFile, sharesFile } from '../game/keepFile.ts';
import { useNightFilm } from './film/nightFilm.ts';
import { nightText, useLastNight } from './lastNight.ts';

export function SendNight() {
  const t = useT(), night = useLastNight((s) => s.last), film = useNightFilm((s) => s.film);
  const [said, setSaid] = useState<'copied' | 'no' | null>(null), [saved, setSaved] = useState(false);
  if (!night) return null;
  const its = film?.night === night.lord.night ? film : null;
  const send = async () => {
    const text = nightText(t, night);
    count('link');
    if (isTouchDevice() && navigator.share) { try { await navigator.share({ text, ...(its && sharesFile(its.file) && { files: [its.file] }) }); return; } catch (why) { if ((why as Error).name === 'AbortError') return; } }
    setSaid(await toClipboard(text) ? 'copied' : 'no');
  };
  const button = (
    <button type="button" className="send-night" data-testid="send-night" onClick={(e) => { e.currentTarget.blur(); void send(); }}>
      <Icon name={said === 'copied' ? 'check' : 'share'} size={20} />
      <span role="status">{said === 'copied' ? t('sent.copied') : said === 'no' ? t('sent.no') : t('sent.send', { n: night.lord.night })}</span>
    </button>
  );
  return !its ? button : (
    <div className="night-film">
      <video src={its.url} autoPlay loop muted playsInline disableRemotePlayback tabIndex={-1} aria-hidden data-testid="night-film" />
      <button type="button" className="send-night" data-testid="save-film" onClick={(e) => { e.currentTarget.blur(); saveFile(its.file); setSaved(true); }}>
        <Icon name={saved ? 'check' : 'save'} size={20} /><span role="status">{t(saved ? 'film.saved' : 'film.save')}</span>
      </button>
      {button}
    </div>
  );
}

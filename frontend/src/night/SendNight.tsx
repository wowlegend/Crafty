// SendNight.tsx: over a paused game, the night that just ended as a line to send: into the phone's own share sheet, or to be pasted.
import { useState } from 'react';
import { useT } from '../i18n/i18n.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { toClipboard } from '../game/worldCode.ts';
import { Icon } from '../ui/primitives/index.ts';
import { count } from '../utils/counts.ts';
import { nightText, useLastNight } from './lastNight.ts';

export function SendNight() {
  const t = useT(), night = useLastNight((s) => s.last);
  const [said, setSaid] = useState<'copied' | 'no' | null>(null);
  if (!night) return null;
  const send = async () => {
    const text = nightText(t, night);
    count('link');
    if (isTouchDevice() && navigator.share) { try { await navigator.share({ text }); return; } catch (why) { if ((why as Error).name === 'AbortError') return; } }
    setSaid(await toClipboard(text) ? 'copied' : 'no');
  };
  return (
    <button type="button" className="send-night" data-testid="send-night" onClick={(e) => { e.currentTarget.blur(); void send(); }}>
      <Icon name={said === 'copied' ? 'check' : 'share'} size={20} />
      <span role="status">{said === 'copied' ? t('sent.copied') : said === 'no' ? t('sent.no') : t('sent.send', { n: night.lord.night })}</span>
    </button>
  );
}

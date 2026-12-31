// SendAgent.tsx: how somebody sends an AI agent of theirs into the open world: a key, and the words to give the agent.
import { useEffect, useState } from 'react';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Button, Icon } from '../../ui/primitives/index.ts';
import { agentsPlay, endKey, keptKey, makeKey } from '../agentKey.ts';

export function SendAgent() {
  const t = useT();
  const [there, setThere] = useState(false), [key, setKey] = useState(keptKey), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [said, setSaid] = useState<Line | null>(null);
  useEffect(() => { agentsPlay().then(setThere, () => {}); }, []);
  if (!there) return null;
  const at = location.origin, words = key && t('agent.words', { how: `${at}/agents.md`, at: `${at}/api/agent?key=${key}` });
  const act = async (what: () => Promise<void>) => { setBusy(true); setSaid(null); setCopied(false); await what(); setBusy(false); };
  const make = () => act(async () => { const got = await makeKey(); if ('key' in got) setKey(got.key); else setSaid(`agent.no.${got.no}`); });
  // A key that nobody played with for a month is good no more, and nothing here knows.
  const anew = () => act(async () => { const was = key!, got = await makeKey(); if ('key' in got) { setKey(got.key); await endKey(was, true); } else setSaid(`agent.no.${got.no}`); });
  const stop = () => act(async () => { if (await endKey(key!)) { setKey(null); setSaid('agent.stopped'); } else setSaid('agent.no.offline'); });
  return (
    <section className="friends-side" data-testid="send-agent">
      <h3 className="menu-h">{t('agent.title')}</h3>
      <p>{t(words ? 'agent.give' : 'agent.about')} <a className="hero-link" href="/agents.md" target="_blank" rel="noreferrer">{t('agent.how')}</a> <a className="hero-link" href="/privacy.html" target="_blank" rel="noreferrer">{t('hero.privacy')}</a></p>
      {words ? (
        <>
          <output className="agent-words" data-testid="agent-words">{words}</output>
          <Button disabled={busy} onClick={() => { void navigator.clipboard.writeText(words).then(() => setCopied(true), () => {}); }} data-testid="agent-copy">{copied && <Icon name="check" size={20} />}{t(copied ? 'agent.copied' : 'agent.copy')}</Button>
          <Button variant="ghost" disabled={busy} onClick={anew} data-testid="agent-anew">{t('agent.anew')}</Button>
          <Button variant="ghost" disabled={busy} onClick={stop} data-testid="agent-stop">{t('agent.stop')}</Button>
        </>
      ) : <Button variant="secondary" disabled={busy} onClick={make} data-testid="agent-make">{t('agent.make')}</Button>}
      {said && <p role="status">{t(said)}</p>}
    </section>
  );
}

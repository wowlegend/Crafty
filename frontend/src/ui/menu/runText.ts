// runText.ts: a visit of the diary (render/runDiary.ts) in words, for the page (HowItRan.tsx) and for the clipboard.
import type { useT } from '../../i18n/i18n.ts';
import type { Run } from '../../render/runDiary.ts';
import type { Tier } from '../../render/tierGovernor.ts';

type T = ReturnType<typeof useT>;
export interface Reader { t: T; locale: string; now: number }

const clock = (s: number) => {
  const mm = String(Math.floor(s / 60) % 60), ss = String(Math.floor(s) % 60).padStart(2, '0'), h = Math.floor(s / 3600);
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};

function when(start: number, { t, locale, now }: Reader) {
  const at = new Date(start), midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const yesterday = new Date(midnight);
  yesterday.setDate(yesterday.getDate() - 1);
  const time = at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (at >= midnight) return t('ran.today', { time });
  if (at >= yesterday) return t('ran.yesterday', { time });
  return `${at.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time}`;
}

const tierName = (tier: Tier, t: T) => (tier === 'high' ? t('diag.tierHigh') : tier === 'med' ? t('diag.tierMed') : t('diag.tierLow'));

/** Slower by a tenth and by more than a millisecond: less is the scene, not the heat. */
const slowed = (early: number, late: number) => late > early * 1.1 && late - early > 1;

/** What a player reads of a visit: its heading, then its sentences. */
export function runWords(run: Run, reader: Reader): { head: string; says: string[] } {
  const { t } = reader;
  const s = run.played / 1000;
  const says: string[] = [];
  if (run.frames) {
    says.push(t('ran.frames', { ms: run.avg.toFixed(1), fps: Math.round(1000 / run.avg), p99: Math.round(run.p99), worst: Math.round(run.worst), at: clock(run.worstAt) }));
    if (run.long) says.push(t('ran.long', { n: run.long }));
    says.push(t('ran.picture', { tiers: [tierName(run.tier, t), ...run.moves.map(([tier, at]) => t('ran.then', { tier: tierName(tier, t), at: clock(at) }))].join('') }));
  }
  says.push(`${run.device.renderer}.`);
  if (run.early === null || run.late === null) says.push(t('ran.short'));
  else if (slowed(run.early, run.late)) says.push(t('ran.slower', { early: run.early.toFixed(1), late: run.late.toFixed(1) }));
  else says.push(t('ran.steady'));
  if (run.losses) says.push(t('ran.losses', { n: run.losses }));
  if (run.errors) says.push(t('ran.errors', { n: run.errors }));
  if (run.hidden) says.push(t('ran.hidden', { time: new Date(run.hidden).toLocaleTimeString(reader.locale, { hour: 'numeric', minute: '2-digit' }) }));
  else if (!run.closed) says.push(t('ran.sudden'));
  return { head: t('ran.head', { when: when(run.start, reader), length: s < 90 ? t('ran.sec', { n: Math.round(s) }) : t('ran.min', { n: Math.round(s / 60) }) }), says };
}

/** All of it as plain text, with what only someone looking for the cause wants. `browser` names the browser and the system. */
export function diaryText(runs: Run[], browser: string, reader: Reader): string {
  const { t } = reader;
  return [
    `${t('ran.title')}\n${browser}`,
    ...runs.map((run) => {
      const { head, says } = runWords(run, reader);
      const { canvas, dpr, screen, touch, cap, ceiling, speed } = run.device;
      const { hidden } = run, next = hidden ? Math.min(...runs.map((r) => r.start).filter((at) => at > hidden)) : Infinity;
      return [
        head, says.join(' '),
        t('ran.screen', { w: canvas[0], h: canvas[1], dpr: dpr.toFixed(2), sw: screen[0], sh: screen[1], ratio: screen[2], touch: touch ? t('ran.touch') : t('ran.noTouch') }),
        t('ran.limits', { cap: cap ? t('diag.capFps', { fps: cap }) : t('ran.noCap'), ceiling: tierName(ceiling, t), speed: speed === null ? t('ran.unmeasured') : speed.toPrecision(3) }),
        ...((run.closed && !run.hidden) || !run.doing ? [] : [run.doing]),
        ...(next < Infinity ? [`played again ${Math.round((next - run.hidden!) / 1000)} s after it was hidden`] : []),
        ...run.said.map(([what, at]) => `${clock(at)} ${what}`),
      ].join('\n');
    }),
  ].join('\n\n');
}

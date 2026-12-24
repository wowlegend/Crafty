// The dragon's name and its life, cut where its fight changes (game/bossConfig.js phases), and what the lit shrines take from
// it. Lazy (ui/panels/lazyPanels.js): fetched with the first fight.
import React, { useEffect, useRef } from 'react';
import { useT } from '../i18n/i18n.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { bossNameKey } from '../game/bossTier.ts';
import { bossCombat, strainNow } from '../game/bossCombat.ts';
import { PLATES } from '../game/greatOnes.ts';
import { worldNow } from '../game/worldClock.ts';
import { BOSS_CONFIG } from '../game/bossConfig.ts';

/** Its hide, in the plates every great one's is in (game/greatOnes.ts). */
const NOTCHES = Array.from({ length: PLATES - 1 }, (_, i) => (i + 1) / PLATES);
const PHASE_AT = BOSS_CONFIG.phases.map((p) => p.hpPercent).filter((at) => at < 1);

/** Its balance (game/bossCombat.js strainBoss): fills as blows land, and full, it falls. Read from the fight's record ten
 *  times a second; while it is down the bar burns out as the time to strike does. */
function Balance() {
    const ref = useRef<HTMLElement>(null);
    useEffect(() => {
        let from = 0, until = 0;
        const id = setInterval(() => {
            const el = ref.current;
            if (!el) return;
            const now = worldNow();
            const down = Math.max(bossCombat.staggerUntil, bossCombat.knockdownUntil);
            if (down > now && down !== until) { until = down; from = now; }
            const share = down > now ? (until - now) / Math.max(1, until - from) : strainNow(bossCombat, now);
            el.style.transform = `scaleX(${Math.min(1, share).toFixed(3)})`;
            el.style.background = down > now ? 'rgb(var(--ui-accent))' : 'rgb(var(--ui-text))';
        }, 100);
        return () => clearInterval(id);
    }, []);
    return (
        <div data-testid="boss-balance" className="boss-balance"><i ref={ref} /></div>
    );
}

export const BossHealthBar = React.memo(({ bossActive, bossMaxHealth, bossTier = 0, shrinesLit = 0 }: { bossActive: boolean; bossMaxHealth: number; bossTier?: number; shrinesLit?: number }) => {
  const t = useT();
  const bossHealth = useGameStore((s) => s.bossHealth);
  if (!bossActive) return null;
  const frac = Math.max(0, Math.min(1, bossHealth / bossMaxHealth));
  const name = bossNameKey(bossTier);
  return (
    <div data-testid="boss-health-bar" className="boss" role="meter" aria-label={t(name.key, name.vars)} aria-valuenow={Math.round(bossHealth)} aria-valuemin={0} aria-valuemax={bossMaxHealth}>
      <div className="boss-name halo">{t(name.key, name.vars)}</div>
      <div className="boss-line">
        <i className="boss-lost" style={{ transform: `scaleX(${frac})` }} />
        <i data-fill style={{ transform: `scaleX(${frac})` }} />
        {NOTCHES.map((at) => <span key={`n${at}`} className="boss-notch great-notch" style={{ left: `${at * 100}%` }} />)}
        {PHASE_AT.map((at) => <span key={at} className="boss-notch" style={{ left: `${at * 100}%` }} />)}
      </div>
      <Balance />
      {shrinesLit > 0 && <div data-testid="boss-ward" className="boss-ward halo">{shrinesLit === 1 ? t('boss.weakened1') : t('boss.weakenedN', { n: shrinesLit })}</div>}
    </div>
  );
});

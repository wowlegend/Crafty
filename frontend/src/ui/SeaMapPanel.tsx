import React, { useEffect, useRef, useState } from 'react';
import { Modal, Icon } from './primitives/index.js';
import { useT } from '../i18n/i18n.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods';
import { isTouchDevice } from '../input/touchDevice.js';
import { mates, me } from '../net/players.js';
import { drawMate } from './friendMarks.ts';
import { sitesHere } from '../missions/ward.js';
import { joined, sanitize } from '../missions/maps/rules.ts';
import { SHEET, drawChart, drawSheet, survey, surveyOf, type Labels } from '../missions/maps/chart.ts';
import type { MapsSite } from '../missions/maps/places.ts';

// The treasure map of the Three Maps (missions/maps/chart.ts draws it): this world's own coast, on as many of the three torn pieces
// as are won, with the ship, the player and their friends on it as they are now. M, Esc, a click beside it or its button folds it up. Its
// words come with the missions.

/** Seconds the three pieces take to come together, the first time the whole of it is shown. */
const JOIN_S = 1.7;
let joinedShown: unknown = null; // the world whose pieces this page has already seen come together

export const SeaMapPanel = React.memo(({ onClose }: { onClose: () => void }) => {
  const t = useT() as (key: string, vars?: object) => string;
  const canvas = useRef<HTMLCanvasElement>(null);
  const raw = useGameStore((s) => s.missions?.maps);
  const [turns, setTurns] = useState(0);
  const story = sanitize(raw);
  const pieces = [story.m1, story.m2, story.m3].filter(Boolean).length;
  const line = story.done ? t('maps.chart.done', { n: [0, 1, 2, 3, 4].filter((i) => story.hoards & (1 << i)).length })
    : joined(story) ? t('maps.chart.whole') : pieces ? t('maps.chart.some', { n: pieces }) : t('maps.chart.none');

  useEffect(() => {
    const out = canvas.current, c = out?.getContext('2d');
    const site = (sitesHere() as unknown as { maps?: MapsSite } | null)?.maps;
    if (!out || !c || !site) return undefined;
    const labels = Object.fromEntries(['cove', 'wreck', 'skull', 'reef', 'sleeper', 'you'].map((k) => [k, t(`maps.chart.${k === 'cove' ? 'home' : k}`)])) as unknown as Labels;
    // Sharp on any screen, and no bigger than one needs.
    const needs = () => Math.min(1600, Math.round(out.clientWidth * Math.min(2, window.devicePixelRatio || 1)) || SHEET), px = needs();
    out.width = out.height = px;
    // A phone turned upright shows it nearly twice as wide: it is drawn again for that.
    const turned = () => { if (needs() > px * 1.05) setTurns((n) => n + 1); };
    window.addEventListener('resize', turned);
    const s = surveyOf(site);
    survey(s);
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = px;
    const k = sheet.getContext('2d')!;
    k.scale(px / SHEET, px / SHEET);
    drawSheet(k, s, labels);
    if (!turns) useGameStore.getState().playSpatialSound?.('parchment', [me().x, me().y, me().z], 1, 10);
    // The page's own clock: the world stands still behind a panel.
    const from = performance.now(), whole = joined(story), coming = whole && !story.done && joinedShown !== site;
    if (coming) joinedShown = site;
    let frame = 0, snapped = !coming;
    const draw = () => {
      const at = (performance.now() - from) / 1000, u = Math.min(1, at / JOIN_S), apart = coming ? 120 * (1 - u) ** 3 : 0;
      if (!snapped && u >= 1) { snapped = true; useGameStore.getState().playSpatialSound?.('mapPiece', [me().x, me().y, me().z], 1, 10); }
      const h = GameMethods.ship?.hull();
      c.setTransform(px / SHEET, 0, 0, px / SHEET, 0, 0);
      drawChart(c, sheet, s, { story, labels, ship: h ? { x: h.x, z: h.z, yaw: h.yaw } : null, me: { x: me().x, z: me().z },
        mates: mates().map((f) => ({ at: f, draw: (x, y, off) => drawMate(c, x, y, f, off, useGameStore.getState().locale, { r: 13, letters: 24, font: 'italic 700 24px Georgia, "Songti SC", "Noto Serif CJK SC", serif', paper: '#4a2f1c', ink: '#f7e8c0' }) })) }, apart, at);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', turned); };
    // The story as it was when the map was opened: nothing changes it while it is up but a friend, and then it is drawn anew.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, t, turns]);

  return (
    <Modal testId="sea-map-panel" label={t('maps.chart.title')} className="absolute inset-0 bg-ink/80 grid place-items-center z-50 select-none animate-fade-in" onClose={onClose}>
      <div className="flex flex-col items-center gap-2 max-w-[94vw]">
        <div className="relative">
          <canvas ref={canvas} data-testid="sea-map" role="img" aria-label={line} onClick={onClose} className="block aspect-square cursor-pointer" style={{ width: 'min(94vw, calc(100dvh - 76px))', filter: 'drop-shadow(0 18px 34px rgba(0,0,0,0.65))' }} />
          <button type="button" aria-label={t('ui.close')} onClick={onClose} data-testid="sea-map-close" className="absolute top-3 right-3 w-11 h-11 grid place-items-center rounded-full bg-ink/70 text-text">
            <Icon name="close" size={20} className={undefined} />
          </button>
        </div>
        <div className="flex flex-wrap items-baseline justify-center gap-x-4 text-center">
          <span className="font-display text-base text-text" data-testid="sea-map-line">{line}</span>
          <span className="text-xs text-text-muted">{t(isTouchDevice() ? 'maps.chart.tap' : 'maps.chart.key')}</span>
        </div>
      </div>
    </Modal>
  );
});
SeaMapPanel.displayName = 'SeaMapPanel';

// The minimap: the land round the player (world/mapTile.js), north up, who is near, and the places worth walking to, held at the
// rim when they are further off. Round it goes the sun or the moon (game/dayPhase.js): noon at the top, sunset at the right,
// midnight at the bottom, so the night's distance is read without a clock.
//
// Drawn four times a second off an interval, on a canvas and through refs: no React state per draw.
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { isCaptureMode } from '../devtest/captureMode';
import { blightHeartSite } from '../world/blightHeart.ts';
import { nearestLandmark } from '../world/shrines.js';
import { makeTile, TILE_PX, PX_M, REACH_M } from '../world/mapTile.js';
import { getClimateSeed } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { dayPhase } from '../game/dayPhase.ts';
import { bloodMoonUp } from '../game/bloodMoon.ts';
import { mobsQuery, alliesQuery } from '../ecs/world';
import { Icon } from './primitives/index.ts';
import { GLYPHS } from './primitives/glyphs.ts';
import { useT } from '../i18n/i18n.ts';

const SIZE = 132; // the drawing's own px; css scales it (theme/hud.css --map)
const RANGE = 56; // metres from the centre to the rim
const DRAW_MS = 250;
const ROWS_A_DRAW = 14; // about 2.5 ms of sampling
const COLOUR = { home: '#FFD492', shrine: '#7FE9D3', blight: '#C89BFF', chest: '#FFC857', foe: '#FF6A5C', calm: '#F6F0E2', friend: '#93DB7A' };
const PLACE_GLYPH = { home: 'hearth', shrine: 'shrine', blight: 'dragon', chest: 'chest-closed' };

/** The sun or the moon on the rim. A clock: once a second is smooth at a degree a second. */
const DayRim = React.memo(() => {
  const t = useT();
  const isDay = useGameStore((s) => s.isDay);
  const root = useRef(null);
  const orbit = useRef(null);
  const orb = useRef(null);
  // Layout: its cleanup stops the clock in the same step that takes the nodes away.
  useLayoutEffect(() => {
    const apply = () => {
      const s = useGameStore.getState();
      const p = dayPhase(isCaptureMode() ? 0 : s.gameTime, s.isDay);
      const deg = Math.round(p.markerAngleDeg);
      orbit.current.style.transform = `rotate(${deg}deg)`;
      orb.current.style.transform = `rotate(${-deg}deg)`;
      root.current.dataset.phase = p.duskApproaching ? 'dusk' : p.isDay ? 'day' : bloodMoonUp(useGameStore.getState()) ? 'blood' : 'night';
    };
    apply();
    const id = setInterval(apply, 1000);
    return () => clearInterval(id);
  }, [isDay]);
  return (
    <div ref={root} data-testid="day-rim" role="img" aria-label={isDay ? t('hud.day') : t('hud.night')}>
      <div className="minimap-sky" />
      <div ref={orbit} className="minimap-orbit"><span ref={orb} className="minimap-orb"><Icon name={isDay ? 'sun' : 'moon'} size={17} /></span></div>
    </div>
  );
});

export const RadialMinimap = React.memo(() => {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return undefined;
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    canvas.width = canvas.height = SIZE * dpr;
    const c = SIZE / 2;
    const scale = c / RANGE;
    const paths = {};
    const glyphOf = (kind) => (paths[kind] ??= GLYPHS[PLACE_GLYPH[kind]].map(([d, tone]) => [new Path2D(d), [0, 1, 0.56, 0.3][tone]]));
    const shrine = { at: -Infinity, site: null };
    let tile = null; // drawn
    let next = null; // being sampled
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = TILE_PX;
    const sheetCtx = sheet.getContext('2d');

    const land = (pp) => {
      const stale = (q) => !q || q.seed !== getClimateSeed() || Math.max(Math.abs(q.cx - pp.x), Math.abs(q.cz - pp.z)) > REACH_M;
      if (stale(tile) && stale(next)) next = makeTile(pp.x, pp.z, SEA_LEVEL);
      if (next?.fill(tile ? ROWS_A_DRAW : 40)) {
        tile = next; next = null;
        sheetCtx.putImageData(new ImageData(tile.data, TILE_PX, TILE_PX), 0, 0);
      }
      ctx.fillStyle = '#16252F';
      ctx.fillRect(0, 0, SIZE, SIZE);
      if (!tile) return;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sheet, c + (tile.x0 - pp.x) * scale, c + (tile.z0 - pp.z) * scale, TILE_PX * PX_M * scale, TILE_PX * PX_M * scale);
    };
    const dot = (e, pp, colour, r) => {
      const dx = (e.position.x - pp.x) * scale, dz = (e.position.z - pp.z) * scale;
      if (Math.hypot(dx, dz) > c - 4) return;
      ctx.beginPath(); ctx.arc(c + dx, c + dz, r, 0, Math.PI * 2);
      ctx.fillStyle = colour; ctx.strokeStyle = 'rgb(7 13 18 / 0.85)'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.fill();
    };
    const place = (kind, x, z, pp, hold = true) => {
      let dx = (x - pp.x) * scale, dz = (z - pp.z) * scale;
      const d = Math.hypot(dx, dz), rim = c - 13;
      if (d > rim) { if (!hold) return; dx *= rim / d; dz *= rim / d; }
      const s = 19;
      ctx.save();
      ctx.translate(c + dx - s / 2, c + dz - s / 2);
      ctx.scale(s / 32, s / 32);
      ctx.shadowColor = 'rgb(7 13 18 / 0.95)'; ctx.shadowBlur = 3 * dpr;
      ctx.lineJoin = 'round';
      const glyph = glyphOf(kind);
      ctx.strokeStyle = 'rgb(7 13 18 / 0.9)'; ctx.lineWidth = 6;
      for (const [p] of glyph) ctx.stroke(p);
      ctx.shadowBlur = 0; ctx.fillStyle = COLOUR[kind];
      for (const [p, a] of glyph) { ctx.globalAlpha = a; ctx.fill(p, 'evenodd'); }
      ctx.restore();
    };

    const draw = () => {
      const s = useGameStore.getState();
      const pp = s.playerPosition;
      if (!pp) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      land(pp);
      if (!s.isDay) { ctx.fillStyle = 'rgb(12 22 52 / 0.48)'; ctx.fillRect(0, 0, SIZE, SIZE); }
      for (const m of mobsQuery.entities) {
        if (m.health > 0) dot(m, pp, m.type === 'villager' ? COLOUR.home : m.passive ? COLOUR.calm : COLOUR.foe, m.type === 'villager' || !m.passive ? 3.2 : 2.2);
      }
      for (const a of alliesQuery.entities) if (a.health > 0) dot(a, pp, COLOUR.friend, 3);
      for (const chest of s.treasureChestsList || []) place('chest', chest.position[0], chest.position[2], pp, false);
      const now = performance.now();
      if (now - shrine.at > 1000) { shrine.at = now; shrine.site = nearestLandmark(pp.x, pp.z); }
      const bh = blightHeartSite();
      place('blight', bh.x, bh.z, pp);
      if (shrine.site) place('shrine', shrine.site.worldX, shrine.site.worldZ, pp);
      place('home', 0, 0, pp);
      // The player: an arrow the way the camera looks.
      const el = s.gameCamera?.matrixWorld?.elements;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(el ? Math.atan2(-el[8], el[10]) : 0);
      ctx.beginPath(); ctx.moveTo(0, -8.5); ctx.lineTo(6, 6.5); ctx.lineTo(0, 3); ctx.lineTo(-6, 6.5); ctx.closePath();
      ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgb(7 13 18 / 0.9)'; ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.restore();
    };
    draw();
    const id = setInterval(draw, DRAW_MS);
    return () => clearInterval(id);
  }, []);
  return (
    <div data-testid="radial-minimap" className="minimap">
      <canvas ref={canvasRef} width={SIZE} height={SIZE} />
      <DayRim />
    </div>
  );
});

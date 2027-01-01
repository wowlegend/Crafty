// The minimap: the land round the player (world/mapTile.js), north up, who is near, and the places worth walking to, held at the
// rim when they are further off. Round it goes the sun or the moon (game/dayPhase.js): noon at the top, sunset at the right,
// midnight at the bottom, so the night's distance is read without a clock. Friends are the gems of their colours, held at the rim too.
//
// Drawn four times a second off an interval, on a canvas and through refs: no React state per draw.
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { blightHeartSite } from '../world/blightHeart.js';
import { shrinePoint } from '../game/frontier.ts';
import { darkShrine, followed, type ShrineCache } from './following.ts';
import { lairTold, settled } from '../game/road.ts';
import { makeTile, TILE_PX, PX_M, REACH_M } from '../world/mapTile.js';
import { getClimateSeed } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { dayPhase } from '../game/dayPhase.ts';
import { bloodMoonUp } from '../game/bloodMoon.ts';
import { mobsQuery, alliesQuery } from '../ecs/world.ts';
import { Icon } from './primitives/index.ts';
import { GLYPHS, type Glyph } from './primitives/glyphs.ts';
import { MORE } from './primitives/moreGlyphs.ts';
import { useT } from '../i18n/i18n.ts';
import { UI, GOLD } from '../theme/tokens.ts';
import { GameMethods } from '../GameMethods.ts';
import { setActive } from '../input/inputState.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { onTap } from '../input/touchTap.ts';
import { mates } from '../net/players.ts';
import { drawMate } from './friendMarks.ts';
import type { Flat } from '../types/place.ts';
import type { FromLand, LandWorker } from '../world/landMessages.ts';

const SIZE = 132; // the drawing's own px; css scales it (theme/hud.css --map)
const RANGE = 56; // metres from the centre to the rim
const DRAW_MS = 250;
const ROWS_A_DRAW = 14; // about 2.5 ms of sampling, where the land's worker has not answered in this long:
const LOST_MS = 3000;
type Tile = ReturnType<typeof makeTile>;
type Place = 'home' | 'cave' | 'shrine' | 'lit' | 'mended' | 'blight' | 'chest' | 'goal' | 'mark';
// What has the old magic back in it is gold: a shrine lit, a mission's place mended.
const COLOUR = { home: UI.color.accentRaise, cave: '#E9A06B', shrine: UI.color.magic, lit: GOLD.glow, mended: GOLD.glow, blight: '#C89BFF', chest: '#C99B52', goal: UI.color.magic, mark: UI.color.text, foe: '#FF6A5C', calm: '#F6F0E2', friend: '#93DB7A' } as const;
const PLACE_GLYPH: Readonly<Record<Place, Glyph>> = { home: MORE.hearth, cave: MORE.pickaxe, shrine: MORE.shrine, lit: MORE.shrine, mended: MORE.landmark, blight: MORE.dragon, chest: MORE['chest-closed'], goal: GLYPHS.scroll, mark: MORE.star };

/** The sun or the moon on the rim. A clock: once a second is smooth at a degree a second. */
const DayRim = React.memo(() => {
  const t = useT();
  const isDay = useGameStore((s) => s.isDay);
  const root = useRef<HTMLDivElement>(null);
  const orbit = useRef<HTMLDivElement>(null);
  const orb = useRef<HTMLSpanElement>(null);
  // Layout: its cleanup stops the clock in the same step that takes the nodes away.
  useLayoutEffect(() => {
    const apply = () => {
      if (!root.current || !orbit.current || !orb.current) return;
      const s = useGameStore.getState();
      const p = dayPhase(s.gameTime, s.isDay);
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

/** The land that was sampled last, and the shrine that was found. It outlives the map, which every pause, page and shut chest takes down: kept in it, the
 *  land came back half a second after play did, and was sampled anew in the frames play began with. */
const kept: { tile: Tile | null; sheet: HTMLCanvasElement | null; /** Being sampled, and since when: what is asked before a pause is heard in it. */ next: Tile | null; asked: number; worker: LandWorker | null; readonly scan: ShrineCache }
  = { tile: null, sheet: null, next: null, asked: 0, worker: null, scan: {} };
function show(made: Tile) {
  kept.tile = made; kept.next = null;
  kept.sheet ??= Object.assign(document.createElement('canvas'), { width: TILE_PX, height: TILE_PX });
  kept.sheet.getContext('2d')?.putImageData(new ImageData(made.data, TILE_PX, TILE_PX), 0, 0);
}
function hear({ data: { type, payload } }: MessageEvent<FromLand>) {
  const { next } = kept;
  if (type === 'map_is' && next && payload.seed === next.seed && payload.mx === next.cx && payload.mz === next.cz) show({ ...next, data: payload.data });
}
/** What there is of the land round `pp`; asks for more where that ends too near. */
function landRound(pp: Flat) {
  const stale = (q: Tile | null) => !q || q.seed !== getClimateSeed() || Math.max(Math.abs(q.cx - pp.x), Math.abs(q.cz - pp.z)) > REACH_M;
  if (stale(kept.tile) && stale(kept.next)) {
    const next = kept.next = makeTile(pp.x, pp.z, SEA_LEVEL), { terrainWorker } = useGameStore.getState();
    if (terrainWorker !== kept.worker) { kept.worker?.removeEventListener('message', hear); kept.worker = terrainWorker; terrainWorker?.addEventListener('message', hear); }
    terrainWorker?.postMessage({ type: 'map', payload: { mx: next.cx, mz: next.cz } });
    kept.asked = terrainWorker ? performance.now() : -Infinity;
  }
  if (kept.next && performance.now() - kept.asked > LOST_MS && kept.next.fill(kept.tile ? ROWS_A_DRAW : 40)) show(kept.next);
  return kept;
}

export const RadialMinimap = React.memo(() => {
  const canvasRef = useRef<HTMLCanvasElement>(null), t = useT(), touch = isTouchDevice();
  useEffect(() => {
    const canvas = canvasRef.current;
    // Drawn by the processor: small, and four times a second. Asked of the card, its first drawing stood in the line behind the programs of the world that was just
    // coming in, and the page stood still until it was through, 2 to 3 s on a first visit.
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return undefined;
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    canvas.width = canvas.height = SIZE * dpr;
    const c = SIZE / 2;
    const scale = c / RANGE;
    const SEAMS = new Path2D('M0 0-9-5-14-13-23-16M-14-13-13-21M0 0 4-11 1-17 6-25M0 0 11-3 16-9 25-8M16-9 20-16M0 0 9 8 17 9 22 16M0 0-2 11 3 17 1 25M-2 11-9 17-10 23M0 0-12 5-17 3-25 7');
    const paths: Partial<Record<Place, [Path2D, number][]>> = {};
    const glyphOf = (kind: Place) => (paths[kind] ??= PLACE_GLYPH[kind].map(([d, tone]) => [new Path2D(d), [0, 1, 0.56, 0.3][tone]]));
    const land = (pp: Flat) => {
      const { tile, sheet } = landRound(pp);
      ctx.fillStyle = '#16252F';
      ctx.fillRect(0, 0, SIZE, SIZE);
      if (!tile || !sheet) return;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sheet, c + (tile.x0 - pp.x) * scale, c + (tile.z0 - pp.z) * scale, TILE_PX * PX_M * scale, TILE_PX * PX_M * scale);
    };
    const dot = (e: { position: Flat }, pp: Flat, colour: string, r: number) => {
      const dx = (e.position.x - pp.x) * scale, dz = (e.position.z - pp.z) * scale;
      if (Math.hypot(dx, dz) > c - 4) return;
      ctx.beginPath(); ctx.arc(c + dx, c + dz, r, 0, Math.PI * 2);
      ctx.fillStyle = colour; ctx.strokeStyle = 'rgb(7 13 18 / 0.85)'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.fill();
    };
    /** The gold that runs in the ground of a mended place: seams out from its middle, lines and never a blot. */
    const seams = (x: number, z: number, pp: Flat) => {
      const dx = c + (x - pp.x) * scale, dz = c + (z - pp.z) * scale;
      if (Math.hypot(dx - c, dz - c) > c + 26) return;
      ctx.save();
      ctx.translate(dx, dz);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgb(58 34 10 / 0.6)'; ctx.lineWidth = 3.4; ctx.stroke(SEAMS);
      ctx.shadowColor = GOLD.low; ctx.shadowBlur = 5 * dpr;
      ctx.strokeStyle = GOLD.glow; ctx.lineWidth = 2; ctx.stroke(SEAMS);
      ctx.strokeStyle = GOLD.bright; ctx.lineWidth = 0.9; ctx.stroke(SEAMS);
      ctx.restore();
    };
    const place = (kind: Place, x: number, z: number, pp: Flat, hold = true) => {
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
      const far = settled(s), shrine = far ? darkShrine(s, pp, kept.scan) : null, to = followed(s, pp, kept.scan);
      if (far) {
        for (const chest of s.treasureChestsList || []) place('chest', chest.position[0], chest.position[2], pp, false);
        for (const c of GameMethods.mission?.caves.near() ?? []) place('cave', c.mouth.x, c.mouth.z, pp, false);
      }
      if (lairTold(s)) { const { x, z } = blightHeartSite(); place('blight', x, z, pp); }
      for (const at of GameMethods.mission?.mended?.() ?? []) { seams(at.x, at.z, pp); place('mended', at.x, at.z, pp, false); }
      for (const { x, z } of (s.litShrines ?? []).map(shrinePoint).filter((p) => p !== null)) { seams(x, z, pp); place('lit', x, z, pp, false); }
      if (shrine) place('shrine', shrine.worldX, shrine.worldZ, pp);
      place('home', 0, 0, pp);
      // Where the road leads, as on the compass.
      if (to && to.kind !== 'home' && to.kind !== 'foe') place('goal', to.x, to.z, pp);
      if (s.landMark) place('mark', s.landMark.x, s.landMark.z, pp);
      // Friends over all of it. On a phone's small map a name would be no more than a smudge: there the gem alone, and larger for it.
      const small = SIZE / Math.max(1, canvas.clientWidth || SIZE), home = Math.min(1, (c - 13) / Math.max(1, Math.hypot(pp.x, pp.z) * scale)) * scale, taken = [{ x: c, y: c, w: 8, h: 8 }, { x: c - pp.x * home, y: c - pp.z * home, w: 8, h: 8 }], r = 5 * Math.min(1.7, small), rim = c - r * 2.8;
      for (const f of mates()) {
        const dx = (f.x - pp.x) * scale, dz = (f.z - pp.z) * scale, d = Math.hypot(dx, dz), k = d > rim ? rim / d : 1;
        drawMate(ctx, c + dx * k, c + dz * k, f, k < 1 ? Math.atan2(dz, dx) : null, s.locale, { r, letters: small < 1.3 && d > 16 ? 13 : 0, round: c }, taken);
      }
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
      {touch && <button type="button" data-touch-btn data-testid="map-open" className="minimap-open" aria-label={t('panel.tab.map')} {...onTap(() => { useGameStore.getState().setShowLandMap(true); setActive(false); })} />}
      <DayRim />
    </div>
  );
});

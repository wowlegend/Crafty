// LandMapPage.tsx: the map of the land, on the menu's own strip (M). It shows what the player has seen and leaves the rest dark: the land is drawn a square at a time
// by the land's worker (world/landMap.ts) and lies under a veil with holes in it (game/seenLand.ts). Past its edge the lights of things they have not
// found glimmer. A press on a place says what it is and how far, and where the old light runs, it carries them there; a press on the land puts their mark on it,
// which the compass then holds.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { atTheEar } from '../../audio/atTheEar.ts';
import { CELLS, HALF_M, cellSeen, shareSeen, squaresSeen, type Seen } from '../../game/seenLand.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { colourHex, shortText } from '../../net/names.ts';
import { mates } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { ownPress } from '../../input/ownPress.ts';
import { usePad } from '../../input/pad.ts';
import type { Flat } from '../../types/place.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { POINT_M, SQUARE_M, SQUARE_PX } from '../../world/landMap.ts';
import type { FromLand } from '../../world/landMessages.ts';
import type { Wave } from '../../world/standingWave.ts';
import { waveHere } from '../../world/standingWaveHere.ts';
import { openOnly } from '../panelGroups.ts';
import { Button, Icon, Modal } from '../primitives/index.ts';
import type { IconName } from '../primitives/Icon.tsx';
import { seenNow } from './LandKeeper.tsx';
import { SHEET_M, waveDrawn } from './waveDrawn.ts';
import { carriedTo, darkShrines, heldBack, placesNow, type Place } from './places.ts';

/** Metres to a point of the page: the nearest and the furthest it is drawn; and how wide a stretch of land it opens on, metres. */
const NEAREST = 0.3, FURTHEST = 4.2, HERE_M = 900, HERE_PHONE_M = 520;
const ICON: Readonly<Record<Place['kind'], IconName>> = { home: 'hearth', goal: 'scroll', mended: 'landmark', lit: 'shrine', dark: 'shrine', cave: 'pickaxe', lair: 'dragon', ship: 'ship', wave: 'wave', whale: 'paw', road: 'star' };
/** What stays on the page however far off it is, at its edge: a father looked here for his own ship, and she lay past the top of it. */
const KEPT: ReadonlySet<Place['kind']> = new Set(['home', 'ship', 'goal']);
const isKept = (p: Place) => p.id !== 'mark' && KEPT.has(p.kind); // their own mark stands where they put it
/** How far apart two of those are held that would lie on one another, points of the page. */
const APART = 48;
/** How far round home "the land about the village" goes, metres. */
const ROUND_M = 700;

/** The squares drawn so far, for the land they are of: they are kept while the page is shut. */
const drawn: { land: string; squares: Map<string, HTMLCanvasElement>; of?: Wave | null; wave?: HTMLCanvasElement | null } = { land: '', squares: new Map() };

const grain = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Cloudy noise, 0 to 1. */
function cloud(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j);
  return (grain(i, j) * (1 - u) + grain(i + 1, j) * u) * (1 - v) + (grain(i, j + 1) * (1 - u) + grain(i + 1, j + 1) * u) * v;
}
const sheet = (n: number) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
/** Safari keeps a canvas's memory long after the last hand has let go of it, but not that of an empty one. */
const letGo = (sheets: Iterable<HTMLCanvasElement | null | undefined>) => { for (const c of sheets) if (c) c.width = 0; };
const VEIL = 4; // points of the veil to a cell of what is seen
/** What is seen as a stencil with a torn, soft edge, and the light that lies along that edge; null where the browser gives no more canvases. */
function veilOf(seen: Seen) {
  const N = CELLS * VEIL, a = new Float32Array(N * N), b = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) a[y * N + x] = cellSeen(seen, x >> 2, y >> 2) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) for (const [step, from, to] of [[1, a, b], [N, b, a]] as const) {
    for (let i = 0; i < N * N; i++) { let sum = 0; for (let k = -3; k <= 3; k++) sum += from[i + k * step] ?? 0; to[i] = sum / 7; }
  }
  const hole = sheet(N), rim = sheet(N), h = hole.getContext('2d'), r = rim.getContext('2d');
  if (!h || !r) return null;
  const H = h.createImageData(N, N), R = r.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, v = a[i];
    if (v <= 0) continue;
    const n = v >= 1 ? 1 : v + (cloud(x / 5, y / 5) * 0.6 + cloud(x / 2, y / 2) * 0.4 - 0.5) * 0.5, k = Math.min(1, Math.max(0, (n - 0.3) / 0.36)), open = k * k * (3 - 2 * k);
    H.data[i * 4 + 3] = 255 * open;
    R.data.set([150, 196, 214, 255 * 0.5 * 4 * open * (1 - open)], i * 4);
  }
  h.putImageData(H, 0, 0); r.putImageData(R, 0, 0);
  return { hole, rim };
}
/** What nobody has seen: dark, and never quite still. */
function dark() {
  const c = sheet(256), k = c.getContext('2d');
  if (!k) return c;
  const d = k.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    // It meets itself at its edges.
    const at = (dx: number, dy: number) => cloud((x + dx) / 32 + 40, (y + dy) / 32 + 40), u = x / 256, v = y / 256;
    const n = (at(0, 0) * (1 - u) + at(-256, 0) * u) * (1 - v) + (at(0, -256) * (1 - u) + at(-256, -256) * u) * v;
    d.data.set([11 + n * 15, 20 + n * 22, 27 + n * 27, 255], (y * 256 + x) * 4);
  }
  k.putImageData(d, 0, 0);
  return c;
}

interface View extends Flat { /** Metres to a point of the page. */ m: number }

/** The squares of the land that hold something seen, one at a time from the worker, whichever is nearest to the middle of the page; `came` after each. */
function useSquares(seen: Seen, view: Readonly<{ current: Flat }>, came: () => void) {
  const worker = useGameStore((s) => s.terrainWorker), ringAt = useGameStore((s) => s.ringAt);
  useEffect(() => {
    if (!worker) return undefined;
    const seed = getClimateSeed(), land = `${seed} ${JSON.stringify(ringAt)}`;
    if (drawn.land !== land) { drawn.land = land; letGo(drawn.squares.values()); drawn.squares.clear(); }
    const ask = () => { const next = squaresSeen(seen, SQUARE_M, view.current).find(([x, z]) => !drawn.squares.has(`${x},${z}`)); if (next) worker.postMessage({ type: 'square', payload: { sx: next[0], sz: next[1] } }); };
    const hear = ({ data: { type, payload } }: MessageEvent<FromLand>) => {
      if (type !== 'square_is' || payload.seed !== seed) return;
      const c = sheet(SQUARE_PX);
      c.getContext('2d')?.putImageData(new ImageData(payload.data, SQUARE_PX, SQUARE_PX), 0, 0);
      drawn.squares.set(`${payload.sx},${payload.sz}`, c);
      ask();
      came();
    };
    worker.addEventListener('message', hear);
    ask();
    return () => worker.removeEventListener('message', hear);
  }, [worker, seen, ringAt, view, came]);
}

const MARK: Omit<Place, keyof Flat> = { id: 'mark', kind: 'goal', name: 'map.mark' };

export function LandMapPage({ onClose }: { onClose: () => void }) {
  const t = useT(), pad = usePad(), locale = useGameStore((s) => s.locale);
  const saved = useGameStore((s) => s.landSeen), mark = useGameStore((s) => s.landMark), lit = useGameStore((s) => s.litShrines), pirates = useGameStore((s) => s.missions?.maps?.seen === true);
  const seen = seenNow(saved), veil = useMemo(() => veilOf(seen), [seen]), unlit = useMemo(() => darkShrines(seen, lit), [seen, lit]);
  const [me] = useState<Flat>(() => { const p = useGameStore.getState().playerPosition; return { x: p?.x ?? 0, z: p?.z ?? 0 }; });
  const board = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), view = useRef<View>({ ...me, m: 1 });
  const [picked, setPicked] = useState<string | null>(null), [clock, setClock] = useState(0);
  const places = placesNow(useGameStore.getState(), seen, unlit), all: Place[] = mark ? [...places, { ...MARK, ...mark }] : places;
  const up = all.find((p) => p.id === picked) ?? null;

  const frame = useRef(0);
  const draw = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const box = board.current, out = canvas.current, c = out?.getContext('2d');
      const land = (land_.c ??= document.createElement('canvas')), k = land.getContext('2d');
      if (!box || !out || !c || !k || !veil) return;
      const w = box.clientWidth, h = box.clientHeight, dots = Math.min(2, window.devicePixelRatio || 1), { x, z, m } = view.current;
      if (out.width !== Math.round(w * dots) || out.height !== Math.round(h * dots)) { out.width = Math.round(w * dots); out.height = Math.round(h * dots); }
      if (land.width !== out.width || land.height !== out.height) { land.width = out.width; land.height = out.height; }
      const px = (v: number, from: number, size: number) => ((v - from) / m + size / 2) * dots;
      // The dark.
      c.setTransform(1, 0, 0, 1, 0, 0);
      const back = c.createPattern((land_.dark ??= dark()), 'repeat')!, s = (2.4 / m) * dots;
      back.setTransform(new DOMMatrix([s, 0, 0, s, px(0, x, w), px(0, z, h)]));
      c.fillStyle = back; c.fillRect(0, 0, out.width, out.height);
      // The land, where the veil has a hole.
      k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'source-over'; k.clearRect(0, 0, land.width, land.height);
      k.imageSmoothingEnabled = true; k.imageSmoothingQuality = 'high';
      for (const [key, square] of drawn.squares) {
        const [sx, sz] = key.split(',').map(Number), size = ((SQUARE_M + 2 * POINT_M) / m) * dots, a = px(sx * SQUARE_M - POINT_M, x, w), b = px(sz * SQUARE_M - POINT_M, z, h);
        if (a < land.width && b < land.height && a + size > 0 && b + size > 0) k.drawImage(square, a, b, size, size);
      }
      const wave = waveHere();
      if (wave !== drawn.of) { drawn.of = wave; drawn.wave = wave && waveDrawn(wave, drawn.wave ?? document.createElement('canvas')); }
      if (wave && drawn.wave) { const wide = (2 * SHEET_M / m) * dots; k.drawImage(drawn.wave, px(wave.x - SHEET_M, x, w), px(wave.z - SHEET_M, z, h), wide, wide); }
      const side = (2 * HALF_M / m) * dots, vx = px(-HALF_M, x, w), vz = px(-HALF_M, z, h);
      k.globalCompositeOperation = 'destination-in'; k.drawImage(veil.hole, vx, vz, side, side);
      c.drawImage(land, 0, 0);
      c.drawImage(veil.rim, vx, vz, side, side);
      box.style.setProperty('--x', `${-x / m + w / 2}px`); box.style.setProperty('--z', `${-z / m + h / 2}px`); box.style.setProperty('--k', `${1 / m}`);
      // Home, and what is theirs or what they are after, is held at the edge of the page (map.css), and points to where it is.
      const page = box.getBoundingClientRect(), kept = [...box.querySelectorAll<HTMLElement>('[data-kept]')], lie = kept.map((e) => e.getBoundingClientRect());
      const there: [number, number][] = [];
      kept.forEach((e, i) => {
        const at = lie[i], cz = at.top + at.height / 2 - page.top, moved = parseFloat(e.style.marginLeft) || 0;
        let cx = at.left + at.width / 2 - page.left - moved;
        const dx = (Number(e.style.getPropertyValue('--px')) - x) / m + w / 2 - cx, dz = (Number(e.style.getPropertyValue('--pz')) - z) / m + h / 2 - cz, off = Math.hypot(dx, dz) > 4, from = cx;
        // Two that lie past the same corner stand side by side there.
        if (off) while (there.some(([a, b]) => Math.hypot(a - cx, b - cz) < APART - 2)) cx += cx < w / 2 ? APART : -APART;
        if (off) there.push([cx, cz]);
        if (cx - from !== moved) e.style.marginLeft = `${cx - from}px`;
        e.toggleAttribute('data-off', off);
        e.style.setProperty('--turn', `${Math.atan2(dx, -dz)}rad`);
      });
    });
  }, [veil]);
  const land_ = useRef<{ c?: HTMLCanvasElement; dark?: HTMLCanvasElement }>({}).current;
  useSquares(seen, view, draw);
  useEffect(() => {
    const box = board.current;
    if (!box) return undefined;
    if (!view.current.m || view.current.m === 1) view.current.m = (box.clientWidth < 700 ? HERE_PHONE_M : HERE_M) / Math.max(320, Math.min(box.clientWidth, box.clientHeight * 1.6));
    draw();
    window.addEventListener('resize', draw);
    // A friend walks on while the page is up, and the whale flies.
    const id = setInterval(() => setClock((n) => n + 1), 400);
    return () => { window.removeEventListener('resize', draw); clearInterval(id); cancelAnimationFrame(frame.current); };
  }, [draw]);
  useEffect(() => { atTheEar('uiOpen', 0.8); }, []);
  useEffect(() => { const page = canvas.current; return () => letGo([page, land_.c, land_.dark]); }, [land_]);
  useEffect(() => () => letGo([veil?.hole, veil?.rim]), [veil]);

  /** `at` is brought to the middle, where it lies off the page or is only held at its edge; whether it was. */
  const bring = useCallback((at: Flat, held = false) => {
    const box = board.current, v = view.current;
    if (!box || (!held && Math.abs(at.x - v.x) < (box.clientWidth / 2) * v.m && Math.abs(at.z - v.z) < (box.clientHeight / 2) * v.m)) return false;
    v.x = at.x; v.z = at.z;
    draw();
    return true;
  }, [draw]);
  /** `by` times as near, about the point (px, py) of the page. */
  const zoom = useCallback((by: number, px?: number, py?: number) => {
    const box = board.current, v = view.current;
    if (!box) return;
    const dx = (px ?? box.clientWidth / 2) - box.clientWidth / 2, dy = (py ?? box.clientHeight / 2) - box.clientHeight / 2, m = Math.min(FURTHEST, Math.max(NEAREST, v.m / by));
    v.x += dx * (v.m - m); v.z += dy * (v.m - m); v.m = m;
    draw();
  }, [draw]);
  const pan = useCallback((dx: number, dy: number) => {
    const v = view.current, hold = (n: number) => Math.min(HALF_M, Math.max(-HALF_M, n));
    v.x = hold(v.x - dx * v.m); v.z = hold(v.z - dy * v.m);
    draw();
  }, [draw]);
  useEffect(() => {
    const box = board.current;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = box!.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX - r.left, e.clientY - r.top); };
    box?.addEventListener('wheel', wheel, { passive: false }); // React's own cannot be held back
    const STEP = 90, by: Record<string, () => void> = { ArrowLeft: () => pan(STEP, 0), ArrowRight: () => pan(-STEP, 0), ArrowUp: () => pan(0, STEP), ArrowDown: () => pan(0, -STEP), Equal: () => zoom(1.35), Minus: () => zoom(1 / 1.35) };
    const key = (e: KeyboardEvent) => { const go = by[e.code]; if (go) { e.preventDefault(); go(); } };
    window.addEventListener('keydown', key);
    const stick = (e: Event) => { const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail; pan(-x, -y); };
    box?.addEventListener('pad-pan', stick);
    return () => { box?.removeEventListener('wheel', wheel); box?.removeEventListener('pad-pan', stick); window.removeEventListener('keydown', key); };
  }, [pan, zoom]);

  const put = (at: Flat) => {
    if (Math.max(Math.abs(at.x), Math.abs(at.z)) > HALF_M) return;
    useGameStore.setState({ landMark: { x: at.x, z: at.z } });
    setPicked('mark');
    atTheEar('pickup', 0.7);
  };

  // One finger moves the land, two bring it nearer; a press that did neither is a press on the map.
  const hands = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
  const down = (e: PointerEvent) => {
    if (e.button > 0 || (e.target as HTMLElement).closest('button')) return;
    if (!hands.current.size) moved.current = 0;
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // A pointer that has ended already cannot be captured, and its lift never comes: left in the list, the next finger was the second of two.
    try { board.current?.setPointerCapture(e.pointerId); } catch { hands.current.delete(e.pointerId); }
  };
  const move = (e: PointerEvent) => {
    const was = hands.current.get(e.pointerId), r = board.current?.getBoundingClientRect();
    if (!was || !r) return;
    const now = { x: e.clientX, y: e.clientY }, other = [...hands.current].find(([id]) => id !== e.pointerId)?.[1];
    moved.current += Math.hypot(now.x - was.x, now.y - was.y);
    if (other) zoom(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
    pan((now.x - was.x) / hands.current.size, (now.y - was.y) / hands.current.size);
    hands.current.set(e.pointerId, now);
  };
  const lift = (e: PointerEvent) => {
    const r = board.current?.getBoundingClientRect(), mine = hands.current.delete(e.pointerId), v = view.current;
    if (!mine || !r || hands.current.size || moved.current > 8 || e.type === 'pointercancel') return;
    if (up) { setPicked(null); return; }
    put({ x: v.x + (e.clientX - r.left - r.width / 2) * v.m, z: v.z + (e.clientY - r.top - r.height / 2) * v.m });
  };
  const far = (p: Flat) => t('hud.distance', { m: Math.round(Math.hypot(p.x - me.x, p.z - me.z)) });
  const s = useGameStore.getState(), held = up?.way ? heldBack(s, up.way) : null, el = s.gameCamera?.matrixWorld?.elements;
  const spot = (p: Flat) => ({ '--px': p.x, '--pz': p.z }) as CSSProperties;

  return (
    <Modal label={t('panel.tab.map')} testId="land-map" onClose={onClose} dismissOnBackdrop={false} className="land-map" data-clock={clock % 2}>
      <div ref={board} data-pad-board className="land-board" data-testid="land-board" onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
        <canvas ref={canvas} aria-hidden />
        {all.map((p) => (
          <button key={p.id} type="button" className="land-place" data-kind={p.id === 'mark' ? 'mark' : p.kind} data-hidden={p.hidden || undefined} data-kept={isKept(p) || undefined} data-testid={`land-${p.id}`} aria-label={`${t(p.name)}, ${far(p)}`} aria-pressed={p.id === picked}
            style={spot(p)} onFocus={(e) => { if (!isKept(p) && e.target.matches(':focus-visible')) bring(p); }} onClick={(e) => setPicked(!bring(p, e.currentTarget.hasAttribute('data-off')) && p.id === picked ? null : p.id)}><Icon name={p.id === 'mark' ? 'star' : p.hidden && p.kind === 'dark' ? 'sparkles' : ICON[p.kind]} size={24} /></button>
        ))}
        {mates().map((f) => <span key={f.id} className="land-mate" style={{ ...spot(f), '--who': colourHex(f.colour) } as CSSProperties}><i className="gem" />{shortText(f, locale)}</span>)}
        {pad && !up && <i className="land-aim" aria-hidden />}
        <span className="land-me" style={{ ...spot(me), rotate: `${el ? Math.atan2(-el[8], el[10]) : 0}rad` }} aria-label={t('map.you')} />
      </div>
      <div className="land-side">
        <p className="land-share halo" data-testid="land-share">{t('map.share', { n: Math.round(shareSeen(seen, ROUND_M) * 100) })}</p>
        <div className="land-near">
          <Round label={t('map.nearer')} onClick={() => zoom(1.5)}><b>+</b></Round>
          <Round label={t('map.further')} onClick={() => zoom(1 / 1.5)}><b>{'\u2212'}</b></Round>
          <Round label={t('map.me')} onClick={() => { Object.assign(view.current, me); draw(); }}><Icon name="compass" size={22} /></Round>
        </div>
      </div>
      {up ? (
        <div className="land-card" data-testid="land-card">
          <div className="land-card-name"><Icon name={up.id === 'mark' ? 'star' : ICON[up.kind]} size={24} />{t(up.name)}<small>{far(up)}</small></div>
          <p>{t(up.id === 'mark' ? 'map.mark.what' : up.what ?? `map.${up.kind}.what` as Line)}</p>
          <div className="land-card-do">
            {up.way && <Button data-testid="land-go" {...ownPress(`go ${up.way}`)} variant={held ? 'secondary' : 'primary'} aria-disabled={!!held} onClick={() => { if (!held && carriedTo(up.way!)) onClose(); }}>{t('map.go')}</Button>}
            {up.id === 'mark' ? <Button variant="secondary" data-testid="land-unmark" {...ownPress('unmark')} onClick={() => { useGameStore.setState({ landMark: null }); setPicked(null); }}>{t('map.unmark')}</Button>
              : up.kind !== 'whale' && <Button variant="secondary" data-testid="land-follow" {...ownPress(`follow ${up.id}`)} onClick={() => put(up)}>{t('map.follow')}</Button>}
          </div>
          {held && <p className="text-warn" data-testid="land-held">{t(held)}</p>}
        </div>
      ) : <p className="land-hint halo">{pad ? <button type="button" className="menu-back" data-testid="land-mark-here" onClick={() => put(view.current)}><Icon name="star" size={18} />{t('map.mark.here')}</button> : t('map.hint')}{pirates && <button type="button" className="menu-back" data-testid="land-pirates" onClick={() => openOnly('showSeaMap')}><Icon name="map" size={18} />{t('controls.treasure')}</button>}</p>}
    </Modal>
  );
}
const Round = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => <button type="button" className="land-round" aria-label={label} onClick={onClick}>{children}</button>;

#!/usr/bin/env node
/**
 * media-encode.mjs: the README's own files (docs/media) from the films of media.mjs and the lettering media-art.mjs photographs.
 *
 *   node scripts/visual/media-encode.mjs --films dir [--art dir] [--only opening-day,family] [--out ../docs/media]
 *
 * Each picture is two files: NAME.avif, which moves (every browser the game runs in plays it), and NAME.jpg, its first frame, for a reader who
 * asked for less motion and for anything that cannot. A film comes round with no cut: what follows its end melts into its beginning, last, so that
 * the picture a page shows before it moves is a clean one.
 * Needs ffmpeg with libsvtav1. The README's `<picture>`s choose between them.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOTS } from './_shots.mjs';

const arg = (k, d = null) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const FILMS = resolve(arg('films')), ART = resolve(arg('art', '/tmp/crafty-art')), OUT = resolve(arg('out', join(ROOT, 'docs/media')));

// `shade` darkens where the lettering stands: an alpha of 0 to 255 at (X/W, Y/H). Only there: the land stays as bright as it is.
const SHADE = "190*pow(clip((Y/H-.55)/.45,0,1),1.1)*pow(clip(1-abs(X/W-.5)/.55,0,1),.75)";
/** The lettering at the foot of the picture, `share` of its width. */
const lettered = (share) => ({ mark: ['mark-tall', share, '(main_w-overlay_w)/2', 'main_h-overlay_h'], shade: SHADE });
/** The same at the right of the foot, in the grass beside the one who fights. */
const beside = { mark: ['mark-tall', 0.44, 'main_w*.54', 'main_h-overlay_h'], shade: SHADE.replace('X/W-.5', 'X/W-.76') };
/** name: the film, its width, how hard it is squeezed (AV1 crf), the lettering over it. `still`: one picture, cut so, and
 *  where it goes. `poster`: the frame that stands for the film where nothing may move. */
const PICTURES = {
  'opening-day': { film: 'home-day', width: 1600, crf: 36, ...lettered(0.5) },
  'opening-night': { film: 'home-night', width: 1600, crf: 37, ...lettered(0.5) },
  'opening-day-tall': { film: 'home-day-tall', width: 800, crf: 36, ...lettered(0.8) },
  'opening-night-tall': { film: 'home-night-tall', width: 800, crf: 34, ...lettered(0.8) },
  mend: { film: 'mend', width: 1200, crf: 42, poster: 99 },
  fight: { film: 'fight', width: 1200, crf: 46, poster: 44 },
  family: { film: 'family', width: 1200, crf: 44 },
  'blood-moon': { film: 'blood-moon', width: 1200, crf: 36, poster: 37 },
  ship: { film: 'ship', width: 1200, crf: 46 },
  heroes: { film: 'heroes', width: 1200, crf: 42, poster: 41 },
  giant: { film: 'giant', width: 1200, crf: 42, poster: 124 },
  // What a link to the game shows (index.html), and what one to this repository does (its Settings, Social preview: uploaded by hand).
  'link-card': { film: 'fight', width: 1260, still: 'crop=1200:630:0:0', to: 'frontend/public/og-image.jpg', ...beside },
  'social-preview': { film: 'fight', width: 1280, still: 'crop=1280:640:0:0', to: 'docs/media/social-preview.jpg', ...beside },
};

const ffmpeg = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SVT_LOG: '1' } });
mkdirSync(OUT, { recursive: true });
for (const name of arg('only')?.split(',') ?? Object.keys(PICTURES)) {
  const p = PICTURES[name], { seconds, loop = 0 } = SHOTS[p.film], film = join(FILMS, `${p.film}.mp4`);
  if (!existsSync(film)) { console.log(`${name}: no ${film}, left as it is`); continue; }
  const inputs = ['-i', film], chain = [`[0:v]scale=${p.width}:-2:flags=lanczos,${p.still ? `${p.still},` : ''}format=gbrp[w]`];
  let last = 'w';
  if (p.mark) {
    const [frames, share, x, y] = p.mark;
    inputs.push('-framerate', '24', '-i', join(ART, frames, '%04d.png'));
    chain.push(`color=c=0x060E14:s=16x16:r=24,format=rgba[c]`, `[c][w]scale2ref=w=iw:h=ih[c1][w1]`, `[c1]trim=end_frame=1,geq=r=6:g=14:b=20:a='${p.shade}',loop=-1:1:0[s]`,
      `[w1][s]overlay=shortest=1:format=gbrp[d]`, `[1:v]scale=${Math.round(p.width * share)}:-1:flags=lanczos[m]`, `[d][m]overlay=x=${x}:y=${y}:shortest=1:format=gbrp[l]`);
    last = 'l';
  }
  if (p.still) {
    ffmpeg(...inputs, '-filter_complex', `${chain.join(';')};[${last}]trim=start_frame=30:end_frame=31,format=yuvj420p[j]`, '-map', '[j]', '-frames:v', '1', '-q:v', '3', join(ROOT, p.to));
    console.log(`${p.to}: ${(statSync(join(ROOT, p.to)).size / 1000).toFixed(0)} KB`);
    continue;
  }
  if (loop) {
    chain.push(`[${last}]split[a][b]`, `[a]trim=${loop}:${seconds + loop},setpts=PTS-STARTPTS[a1]`, `[b]trim=0:${loop},setpts=PTS-STARTPTS[b1]`,
      `[a1][b1]xfade=transition=fade:duration=${loop}:offset=${seconds - loop}[o]`);
    last = 'o';
  }
  const avif = join(OUT, `${name}.avif`), jpg = join(OUT, `${name}.jpg`);
  const graph = `${chain.join(';')};[${last}]split[x][y];[x]format=yuv420p10le[v];[y]trim=start_frame=${p.poster ?? 0}:end_frame=${(p.poster ?? 0) + 1},format=yuvj420p[j]`;
  ffmpeg(...inputs, '-filter_complex', graph, '-map', '[v]', '-c:v', 'libsvtav1', '-preset', arg('preset', '4'), '-crf', String(p.crf), '-g', '240', '-svtav1-params', 'tune=0:film-grain=0', '-r', '24',
    '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-colorspace', 'bt709', avif, '-map', '[j]', '-frames:v', '1', '-q:v', '4', jpg);
  console.log(`${name}: ${(statSync(avif).size / 1000).toFixed(0)} KB moving, ${(statSync(jpg).size / 1000).toFixed(0)} KB still`);
}

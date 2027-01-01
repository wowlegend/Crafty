#!/usr/bin/env node
/**
 * run.mjs: the game in an iPhone's own Safari, with Safari's bars on the screen, for what a browser window made to a phone's
 * measure does not show. On a Mac (phone.yml), in the simulator of the largest iPhone this Xcode has:
 *   the bars      upright and on its side, with a second tab open so the row of tabs is there too: the picture ends where the
 *                 page does, every button and word of the game's screen is whole, and nothing scrolls;
 *   turned        in play, both ways;
 *   dropped       the page is gone without a word and loaded again in its tab, as a phone does with one that holds too much: the game goes on by itself,
 *                 in the same world, where the hero stood, held still until a tap. (The simulator's Safari whose page's process is ended by hand shows its own start
 *                 page, before a player too, and nothing comes back to be looked at.)
 *   away          another app comes to the front for a while, as a call does or the lock: the same world is there after, the
 *                 hero has not walked off or been struck, and the picture moves. Then the page gets over the loss of its card, told in Safari's own
 *                 words. A page that went meanwhile
 *                 the simulator's Safari does not load again, as a phone's does: it shows its own start page, and no more can be asked of it.
 * A simulator's Safari has WebGPU and no card for it, so the page is lent a card that draws nothing (tests/_support/fakeCard.js): the world, how fast a phone is and
 * what its card can hold are not told here. Its Safari, its bars and its pages coming and going are the phone's own.
 *   CRAFTY_SAYS=1 npm run build && node tests/phone/run.mjs [--out phone-out] [--away 20]
 * Exit 0 all of it stands, 1 something is wrong (a line for each), 3 this machine could not try.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BROWSERS, CannotTry, URL_, delay, reason, run, serve } from '../../scripts/visual/safari.mjs';
import * as inPage from '../../scripts/visual/_safariPage.mjs';
import { screenFaults } from '../e2e/_screenFaults.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', 'phone-out')), AWAY_S = Number(arg('away', '20'));
/** What the process of a page that Safari let go holds at the most, MB. With the game in it, 500 and more. */
const HUSK_MB = 100;
const t0 = Date.now(), say = (text) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${text}`);
const wrong = [];
const fault = (what) => { wrong.push(what); console.log(process.env.GITHUB_ACTIONS ? `::error title=In an iPhone's Safari::${what.replaceAll('%', '%25')}` : `WRONG ${what}`); };

/** IN THE PAGE: whether the game ends where the page does, and what is wrong with its screen. `look` is put in as text. */
const fits = `({ root }) => {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.append(probe);
  const px = getComputedStyle(probe), safe = { top: parseFloat(px.paddingTop), right: parseFloat(px.paddingRight), bottom: parseFloat(px.paddingBottom), left: parseFloat(px.paddingLeft) };
  probe.remove();
  const seen = [Math.round(visualViewport.width), Math.round(visualViewport.height)], page = [innerWidth, innerHeight];
  const canvas = [...document.querySelectorAll('canvas')].filter((c) => c.checkVisibility()).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]?.getBoundingClientRect();
  const doc = document.scrollingElement, wrong = [];
  if (canvas) for (const [side, by] of [['bottom', canvas.bottom - innerHeight], ['right', canvas.right - innerWidth], ['top', -canvas.top], ['left', -canvas.left]]) {
    if (by > 1) wrong.push('the picture runs ' + Math.round(by) + ' px past the ' + side + ' of what can be seen');
    if (by < -1) wrong.push('the picture stops ' + Math.round(-by) + ' px short of the ' + side);
  }
  if (seen[1] < page[1] - 1) wrong.push('the page is ' + page[1] + ' px high and ' + seen[1] + ' of them can be seen');
  if (doc.scrollHeight > innerHeight + 1) wrong.push('the page scrolls by ' + (doc.scrollHeight - innerHeight) + ' px');
  return { page, seen, safe, screen: [screen.width, screen.height], wrong: wrong.concat((${screenFaults})({ root, touch: true, zh: false, keep: [], buttons: true, safe })) };
}`;
/** IN THE PAGE: where Safari says that everything is, for a picture that is told to stand where it does not. */
const lies = `() => {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round).join(','); };
  const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0], v = visualViewport, d = document.scrollingElement;
  const probe = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;visibility:hidden' });
  document.body.append(probe);
  const said = 'canvas ' + box(c) + ' root ' + box(document.getElementById('root')) + ' fixed ' + box(probe) + ' html ' + box(document.documentElement) + ' body ' + box(document.body)
    + ' scrolled ' + [scrollX, scrollY, d.scrollTop, d.scrollHeight, d.clientHeight] + ' seen ' + [v.offsetLeft, v.offsetTop, v.pageTop, v.width, v.height, v.scale].map((n) => Math.round(n * 10) / 10) + ' inner ' + [innerWidth, innerHeight, outerHeight];
  probe.remove();
  return said;
}`;
/** Safari and the processes of its pages, the largest first: [name, number, MB, whether it is a simulator's]. They are all the Mac's, somebody's own Safari too. */
const processes = async () => (await run('ps', ['-axo', 'pid=,rss=,comm='], 20000).catch(() => '')).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s(.*[/.](MobileSafari|WebContent|GPU))$/.exec(l)).filter(Boolean)
  .map(([, pid, kb, path, name]) => [name, Number(pid), Math.round(kb / 1024), /simruntime|CoreSimulator/.test(path)]).sort((a, b) => b[2] - a[2]);
const told = (all) => all.map(([name, pid, mb, simulated]) => `${name} ${pid} (${mb} MB${simulated ? '' : ", the Mac's"})`).join(', ') || 'none seen';
const PLAY = '.hud, [data-touch-layer], .hud-edge', TITLE = '[data-testid="title-screen"]', PAGE = '[role="dialog"], .menu-head, .menu-frame';

async function main() {
  mkdirSync(OUT, { recursive: true });
  const page = await serve();
  let phone = null, onSide = false;
  try {
    phone = await BROWSERS.iphone(say);
    say(phone.system);
    const ask = (fn, value, ms = 60000) => page.ask(fn, value, ms);
    const until = async (look, what, seconds) => {
      const stop = Date.now() + seconds * 1000;
      let last = null;
      while (Date.now() < stop) {
        try { const got = await look(); if (got) return got; last = null; } catch (e) { last = reason(e); }
        await delay(500);
      }
      throw new Error(`waited ${seconds} s for ${what}${last ? ` (${last})` : ''}`);
    };
    let patience = 120000; // on a Mac that once took longer for a picture, the time goes to the checks
    const picture = async (name) => {
      const file = join(OUT, `${name}.png`);
      try {
        await ask('() => { window.__safari.hold = true; }').catch(() => {}); // a screen that is not drawn to is taken in a second
        await delay(1500);
        await run('xcrun', ['simctl', 'io', phone.udid, 'screenshot', file], patience);
        const [w, h] = (await run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file])).match(/\d+$/gm).map(Number);
        if (onSide && h > w) await run('sips', ['--rotate', String(onSide), file], 120000);
        await run('sips', ['--resampleWidth', onSide ? '1434' : '660', '-s', 'format', 'jpeg', '-s', 'formatOptions', '72', file, '--out', file.replace(/png$/, 'jpg')]);
        await run('rm', [file]);
      } catch (e) { patience = 25000; say(`no picture of ${name}: ${reason(e)}`); } finally { await ask('() => { window.__safari.hold = false; }').catch(() => {}); }
    };
    const look = async (name, root) => {
      const it = await ask(fits, { root });
      say(`${name}: a page of ${it.page}, ${it.seen} seen of a screen of ${it.screen}, edges ${Object.values(it.safe)}; ${it.wrong.length ? it.wrong.join('; ') : 'nothing wrong'}`);
      for (const w of it.wrong) fault(`${name}: ${w}`);
      if (it.wrong.some((w) => /^the pi|^the page/.test(w))) {
        say(`${name}, as Safari has it: ${await ask(lies)}`);
        for (const [how, fn] of [['three seconds later', '() => 0'], ['scrolled to its top', '() => { scrollTo(0, 1); scrollTo(0, 0); }'], ['laid out again', "() => { const s = document.documentElement.style; s.height = '100.1%'; document.body.offsetHeight; s.height = ''; }"]]) {
          await ask(fn); await delay(3000);
          say(`${name}, ${how}: ${await ask(lies)}`);
        }
      }
      await picture(name);
      return it;
    };

    // A tab beside it, as anyone has: on its side Safari then shows its row of tabs under the address.
    await phone.open(URL_.replace(/\?.*|$/, '').replace(/\/$/, '/other'));
    await delay(8000);
    await phone.again();
    await until(() => ask(inPage.facts, undefined, 20000), 'the page to open', 120).catch(async (e) => { say(reason(e)); await phone.again(); await until(() => ask(inPage.facts, undefined, 20000), 'the page to open, asked for twice', 120); });
    const spot = await until(async () => { const b = await ask(inPage.where, 'title-start'); if (!b.clear) throw new Error(b.there ? `it lies under ${b.over}` : 'it is not there'); return b; }, 'Start on the title', 120);
    await delay(3000);
    await look('title-upright', TITLE);
    await ask(inPage.press, { kind: 'touch', x: spot.x, y: spot.y });
    await until(async () => { const s = await ask(inPage.state); return s.land && s.body && !s.title && s.started; }, 'the land under the player', 240);
    await until(async () => (await ask(inPage.where, 'touch-action')).clear, 'the touch controls', 120);
    await delay(10000);
    say('in the world');
    const standing = '() => { setInterval(() => { const S = window.useGameStore, s = S.getState(); if (s.isAlive) S.setState({ playerHealth: s.maxHealth }); }, 100); }';
    // A simulator plays a frame a second, and whoever stands still so long is struck down: here it is the screen that is asked about.
    await ask(standing);
    await look('play-upright', PLAY);

    const turn = async (way) => {
      const turned = async () => { const [w, h] = (await ask(inPage.controls)).page; return (w > h) === (way !== 'upright'); };
      // The Simulator's own window takes minutes to open while a game draws beside it, and its menu can miss the key: nothing is drawn until the
      // screen has turned, and one that has not is asked again.
      const hold = (on) => ask(`() => { window.__safari.hold = ${on}; }`).catch(() => {});
      for (let time = 1; ; time++) {
        await hold(true);
        try { await phone.sideways(way); await until(turned, `the screen to turn ${way}`, 60); break; } catch (e) { if (time === 3) throw e; say(`${reason(e)}; asked again`); } finally { await hold(false); }
      }
      say(`turned ${way}`);
      onSide = way === 'upright' ? false : 270;
      await delay(6000);
    };
    await turn('sideways');
    await look('play-sideways', PLAY);
    await ask(inPage.press, { kind: 'touch', ...await ask(inPage.where, 'touch-bag') });
    await until(() => ask(`() => !!document.querySelector('${PAGE}')`), 'the bag to open', 30);
    await delay(3000);
    await look('bag-sideways', PAGE);
    await ask('() => { const S = window.useGameStore; for (const k of Object.keys(S.getState())) if (/^show[A-Z]/.test(k) && S.getState()[k] === true) S.setState({ [k]: false }); }');
    await delay(3000);

    const metres = (a, b) => (a.body && b.body ? Math.hypot(a.body.x - b.body.x, a.body.z - b.body.z) : Infinity);
    /** The page's own process is by far the largest. */
    const its = async () => (await processes()).find(([name, , , simulated]) => name === 'WebContent' && simulated)?.[1];
    /** How the game is once it answers again. Asked for afresh every twelve seconds: what is said to a page that is just coming back can go down with its old line. */
    const again = async (what, ready, seconds) => {
      const from = Date.now();
      const s = await until(async () => { const it = await ask(inPage.state, undefined, 12000); return ready(it) && it; }, what, seconds).catch(async (e) => {
        say(`no answer; it last asked for something to do ${Math.round(page.silent / 1000)} s ago; ${told(await processes())}`);
        await picture('no-answer');
        throw e;
      });
      say(`it answers ${Math.round((Date.now() - from) / 1000)} s later: ${told(await processes())}`);
      return s;
    };
    const moves = () => ask('() => new Promise((ok) => { let n = 0; const go = () => { if (++n > 4) ok(n); else requestAnimationFrame(go); }; requestAnimationFrame(go); })', undefined, 60000).catch(() => 0);

    // Dropped.
    let loads = page.loads, was = await ask(inPage.state), pid = await its();
    say(`before: ${told(await processes())}`);
    if (!pid) throw new Error("the page's process is not among them");
    for (const e of await ask(inPage.errorsSoFar)) fault(`went wrong in the page: ${e}`);
    // Its goodbye is unsaid: what the tab knew of the page stays as it was in the middle of play.
    await ask(`() => { const was = { ...sessionStorage }; window.addEventListener('pagehide', () => { sessionStorage.clear(); Object.assign(sessionStorage, was); }); setTimeout(() => location.reload(), 200); }`);
    say('the page is dropped, and loaded again');
    let back = await again('the page that Safari loads again to show something', (s) => page.loads > loads && (s.title || (s.land && s.paused)), 200);
    if (back.title || !back.started) fault('Safari dropped the page, and the player finds the title');
    else {
      if (metres(back, was) > 3) fault(`Safari dropped the page, and the hero stands ${metres(back, was).toFixed(1)} m from where they did`);
      await picture('dropped-and-back');
      await ask(inPage.press, { kind: 'touch', ...await ask(inPage.where, 'resume-button') });
      await until(async () => { const s = await ask(inPage.state, undefined, 12000); return s.started && !s.paused; }, 'the tap to go on with the game', 60);
      say(`Safari dropped the page, and the game went on ${metres(back, was).toFixed(1)} m from where the hero stood`);
      await ask(standing);
      await delay(4000);
      await look('dropped-and-on', PLAY);

      // Away, for as long as a call takes to be turned down.
      loads = page.loads; pid = await its();
      // Where the hero stands as the page goes out of sight, and some pictures after it is back. Nothing is drawn until the other app is there: beside a game that
      // draws, a slow Mac took seven minutes to bring it, and eleven, and the job's time was over.
      await ask(`() => { const at = () => { const b = window.useGameStore.getState().playerRigidBodyRef?.current?.translation?.(); return b ? { x: b.x, z: b.z } : null; }, went = window.__went = {};
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { went.gone = at(); window.__safari.hold = false; return; } let n = 0; const go = () => { if (++n > 10) went.back = at(); else requestAnimationFrame(go); }; requestAnimationFrame(go); });
        window.__safari.hold = true; }`);
      await phone.launch('com.apple.Preferences');
      say(`another app is in front for ${AWAY_S} s`);
      await delay(AWAY_S * 1000);
      await phone.launch('com.apple.mobilesafari');
      back = await again('the game to answer after the phone was away', (s) => s.game, 90).catch(async (e) => {
        // Its process stays behind as a husk of 12 to 23 MB: the picture of "no answer" was Safari's start page every time, and the game was blamed in eight runs of two days.
        if ((await processes()).some(([, one, mb]) => one === pid && mb > HUSK_MB)) throw e;
        say('Safari let the page go meanwhile and shows its own start page');
        return null;
      });
      if (back) {
        if (page.loads > loads) fault(`${AWAY_S} s with another app in front, and the page had to load again`);
        else {
          const { gone, back: came } = await until(async () => { const went = await ask('() => window.__went'); return went.gone && went.back && went; }, 'the page to say that it was out of sight and is back', 30), walked = Math.hypot(came.x - gone.x, came.z - gone.z);
          say(`it was out of sight, and the hero stands ${walked.toFixed(1)} m from where they did`);
          if (walked > 2) fault(`the hero walked ${walked.toFixed(1)} m while another app was in front`);
        }
        if (!back.alive) fault('the hero fell while another app was in front');
        if (back.lostCard) fault('the graphics did not come back after another app was in front');
        if (!await moves()) fault('the picture stands still after another app was in front');
        for (const e of await ask(inPage.errorsSoFar)) fault(`went wrong in the page: ${e}`);
        await ask('() => { window.__takeCardBack(); }');
        const lost = await until(async () => (await ask(inPage.state, undefined, 12000)).lostCard, 'the game to hear', 20).catch(() => false);
        if (!lost) fault('Safari takes the card back, and the game does not hear of it: the picture would stand still for good');
        else await until(async () => !(await ask(inPage.state, undefined, 12000)).lostCard, 'the picture to come back', 90).then(() => say('the card was taken back, and the picture came again'), () => fault('Safari takes the card back, and the picture does not come again'));
      }
    }
    if (back && !back.title) {
      await delay(4000);
      await look('back-again', `${PLAY}, ${PAGE}`);
      await turn('upright');
      await look('play-upright-again', PLAY);
      for (const e of await ask(inPage.errorsSoFar)) if (!/Device Lost|graphics were lost/.test(e)) fault(`went wrong in the page: ${e}`); // those two say what was done to it here
    }
  } catch (e) {
    if (e instanceof CannotTry) throw e;
    fault(`it could not be played to the end: ${reason(e)}`);
  } finally {
    await phone?.close().catch((e) => say(`closing: ${reason(e)}`));
    page.close();
  }
  writeFileSync(join(OUT, 'result.json'), JSON.stringify({ wrong }, null, 1));
  console.log(wrong.length ? `\n${wrong.length} wrong in an iPhone's Safari` : "\nnothing wrong in an iPhone's Safari");
  return wrong.length ? 1 : 0;
}

main().then((code) => process.exit(code), (e) => { console.error(reason(e)); process.exit(e instanceof CannotTry ? 3 : 1); });

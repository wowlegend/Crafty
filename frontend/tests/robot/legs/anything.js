// anything.js: a player who presses anything. Every other leg knows what it wants and does it the way it was meant; this one holds keys
// together that nobody would, opens a page in the middle of a jump, presses whatever button it finds there, digs, throws, sails and looks
// away. What it asks is what any player may ask at any moment: the hero answers, a page closes, the numbers are numbers, and
// nothing in sight says `undefined`. `--legs "title,anything goes"`, and robot.yml's `wild` and `mash`.
import { S, body, far, mission, nearestShrine, openPanel } from '../page/see.js';

const ACTS = 420, ASKS_EVERY = 14;
const KEYS = ['Space', 'ShiftLeft', 'KeyQ', 'KeyC', 'KeyE', 'KeyV', 'KeyT', 'KeyF', 'KeyR', 'KeyX', 'KeyG', 'KeyG', 'KeyB', 'KeyK', 'KeyJ', 'KeyM', 'KeyH', 'KeyI', 'Tab', 'F3', 'KeyZ', 'KeyP', 'KeyU', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit7'];
/** What ends the visit, throws a world away, or has to do with someone or somewhere else. */
const NOT_THIS = /delet|remove|erase|new.?world|world-|start.?over|reset|leave|quit|title|import|export|share|copy|link|install|home.?screen|invite|join|host|friend|visit|reload|report|speed|test.?my|file|删|移除|新世界|重新开始|重置|离开|退出|标题|导入|导出|分享|复制|链接|安装|邀请|加入|好友|访问|测试|文件/i;

/** A die of its own: how often it is thrown must not change the game's. */
function dice(seed) {
  let s = (seed >>> 0) || 1;
  const roll = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  return { roll, of: (list) => list[Math.floor(roll() * list.length)], between: (a, b) => a + roll() * (b - a) };
}

/** Every button and slider in sight that can be pressed. */
function buttons() {
  const out = [];
  for (const b of document.querySelectorAll('button, [role="tab"], [role="button"], input[type="range"], input[type="checkbox"], [data-hotbar-block]')) {
    if (b.disabled || b.closest('a[href]')) continue;
    const name = `${b.dataset.testid ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`.replace(/\s+/g, ' ').trim().slice(0, 60);
    const r = b.getBoundingClientRect();
    if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && !NOT_THIS.test(name)) out.push({ b, name });
  }
  return out;
}

export const anything = {
  name: 'anything goes', does: 'four hundred things nobody planned are done one after another, and the game answers after every few', limit: 400,
  async play(p) {
    const { hands } = p, d = dice(S().worldSeed + S().level * 7919 + Math.round(performance.now())), keys = hands.kind === 'keys';
    const done = [], pressed = new Set(), panels = new Set(), was = new Set(Object.keys(S()).filter((k) => Number.isNaN(S()[k])));
    let falls = 0;
    const fail = (what) => p.fail(`${what}; before that: ${done.slice(-12).join(', ')}`);
    const act = (name) => { done.push(name); };
    const some = (a, b) => p.step(Math.round(d.between(a, b)));

    const hold = async () => {
      const held = keys ? Array.from({ length: 1 + Math.floor(d.roll() * 3) }, () => d.of(KEYS)) : [];
      act(`${held.join('+') || 'thumb'}`);
      const way = { f: d.of([-1, 0, 1, 1, 1]), s: d.of([-1, 0, 0, 1]) };
      hands.move(way);
      for (const k of held) hands.hold(k, true);
      const n = Math.round(d.between(1, 40)), yaw = d.between(-0.12, 0.12), pitch = d.between(-0.03, 0.03);
      for (let i = 0; i < n; i++) { if (!openPanel().length) hands.turn(yaw, pitch); await p.step(); }
      for (const k of held) hands.hold(k, false);
      if (d.roll() < 0.6) hands.move();
    };
    const strike = async () => { const n = d.between(1, 45); act(`strike ${n.toFixed(0)}`); hands.primary(true); await p.step(Math.round(n)); hands.primary(false); await some(0, 12); };
    // A thumb has the hand only while no foe is near: the guard is there then.
    const use = async () => { if (!keys && !document.querySelector('[data-testid="touch-use"]')) return hold(); act('use'); hands.use(); await some(1, 10); };
    const press = async () => {
      const all = buttons();
      if (!all.length) return;
      // Whatever has not been pressed yet, sooner.
      const fresh = all.filter((x) => !pressed.has(x.name)), { b, name } = d.of(fresh.length && d.roll() < 0.8 ? fresh : all);
      try { hands.tap(b, name); } catch { return; } // under something, or gone
      pressed.add(name); act(`"${name.slice(0, 28)}"`);
      if (b.type === 'range') { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(b, String(d.between(+b.min || 0, +b.max || 100))); b.dispatchEvent(new Event('input', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); }
      await some(1, 14);
    };
    const wheel = async () => { act('wheel'); for (let i = 0, n = d.between(1, 9); i < n; i++) { window.dispatchEvent(new WheelEvent('wheel', { deltaY: d.of([-100, 100]), bubbles: true })); await p.step(); } };
    const swipe = async () => {
      const at = () => [d.between(4, innerWidth - 4), d.between(4, innerHeight - 4)], [x, y] = at(), [u, v] = at(), n = Math.round(d.between(2, 20));
      act('swipe');
      hands.at(x, y, true, 9);
      for (let i = 1; i <= n; i++) { hands.slide?.(x + ((u - x) * i) / n, y + ((v - y) * i) / n, 9); await p.step(); }
      hands.at(u, v, false, 9);
    };
    const back = async () => { if (!keys && !document.querySelector('[data-testid="touch-pause"]')) return; act('Esc'); try { hands.escape(); } catch { /* under a page */ } await some(1, 12); };
    const blink = async () => { act('looks away'); window.dispatchEvent(new Event('blur')); await some(1, 20); };

    const look = () => {
      const s = S(), b = body();
      if (b && ![b.x, b.y, b.z].every(Number.isFinite)) fail(`the hero stands nowhere: ${[b.x, b.y, b.z]}`);
      if (b && b.y < -20) fail(`the hero fell out of the world, to ${b.y.toFixed(0)}`);
      const lost = Object.keys(s).filter((k) => Number.isNaN(s[k]) && !was.has(k));
      if (lost.length) fail(`${lost} is no number any more`);
      if (!(s.coins >= 0) || !(s.playerHealth <= s.maxHealth + 0.5)) fail(`${s.coins} coins and ${s.playerHealth} of ${s.maxHealth} health`);
      const says = /.{0,30}(\bundefined\b|\bNaN\b|\[object ).{0,30}/.exec(document.body.textContent ?? '');
      if (says) fail(`the screen says "${says[0]}"`);
      for (const k of openPanel()) panels.add(k);
    };
    /** Whatever was open closes, whoever fell stands up, and the hero goes where they are told. */
    const answers = async () => {
      hands.rest();
      await p.step(2);
      if (!S().isAlive) { falls += 1; await p.rise(); return; }
      try { await p.close(); } catch (e) { if (!S().isAlive) { falls += 1; await p.rise(); return; } fail(e.message.split(' | ')[0]); }
      if (S().shipState === 'wheel' || S().missionShot || S().endingPending) return;
      const from = body(), round = [0, 1, 2, 3].map((n) => (n * Math.PI) / 2);
      for (let i = 0; i < 18; i++) {
        // Walled in by what they built or dug themselves: anyone would break out, by a way as high as they are.
        if (i === 12) for (const a of round) for (const h of [0.55, -0.45]) { await p.face({ x: from.x + Math.cos(a) * 2, y: from.y + h, z: from.z + Math.sin(a) * 2 }); for (let n = 0; n < 6; n++) { hands.primary(true); await p.step(2); hands.primary(false); await p.seconds(0.4); } }
        hands.move(d.of([{ f: 1 }, { f: -1 }, { s: 1 }, { s: -1 }]));
        for (let t = 0; t < 24 && S().isAlive; t++) {
          if (openPanel().length) { hands.rest(); await p.close(); } // a picture they took comes up when it is ready
          hands.jump(t % 8 < 4); await p.step();
        }
        if (!S().isAlive) { falls += 1; await p.rise(); return; } // the buttons go with whoever falls
        hands.jump(false); hands.move();
        const at = body();
        if (far(from, at) > 0.6 || Math.abs(at.y - from.y) > 0.4) return;
      }
      fail('the hero no longer answers: eighteen ways walked and jumped and four walls struck, and they stand where they stood');
    };

    // Where: half of them at home, and half at a mission or a shrine, as far as they get.
    const places = { bell: 0, mirror: 0, pup: 0, tower: 0, maps: 0, rift: 0 };
    for (const id of Object.keys(places)) places[id] = mission(id)?.mark?.() ?? mission(id)?.middle?.();
    places.shrine = nearestShrine();
    const known = Object.keys(places).filter((id) => Number.isFinite(places[id]?.x) && far(places[id], body()) < 500), where = d.roll() < 0.5 && known.length ? d.of(known) : 'home';
    if (where !== 'home') await p.walk(places[where], { within: 6, limit: 240, what: where }).catch((e) => { p.still(); p.log(`on the way to the ${where}: ${e.message.split(' | ')[0]}`); });
    p.log(`presses anything at ${where}`);

    for (let i = 1; i <= ACTS; i++) {
      const paged = openPanel().length > 0 || document.querySelector('[role="dialog"]');
      const r = d.roll();
      if (!S().isAlive) await answers();
      else if (paged) await (r < 0.8 ? press : r < 0.9 ? back : keys ? hold : swipe)();
      else await (r < 0.42 ? hold : r < 0.62 ? strike : r < 0.7 ? use : r < 0.82 ? press : r < 0.88 ? wheel : r < 0.93 ? swipe : r < 0.97 ? back : blink)();
      look();
      if (i % ASKS_EVERY === 0) await answers();
    }
    await answers();
    return { where, acts: done.length, buttons: pressed.size, panels: [...panels].map((k) => k.slice(4)).join(' '), falls };
  },
};

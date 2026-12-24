// WHAT IS WRONG WITH THE SCREEN NOW, read off the page itself: every text and every button inside `root`, for what a
// player would see. Runs in the page (Playwright serialises it), so it closes over nothing.
//   cut       it runs past the edge of what holds it, or of the screen, and nothing there scrolls to it
//   short     it ends in an ellipsis
//   covered   something solid is painted over its middle
//   crossed   two texts are painted over each other, or (`buttons`, for the game's own screen) a button and a text that is not its own
//   small     its letters are under 10 px, or on touch the button is under 24 px a side
//   faint     its contrast on a plain ground is under 3 to 1
//   under     it lies under a phone's notch, its round corners or its home bar (`safe`, the insets, px)
//   words     a string's key, a code name, an empty place in a sentence; English in the Chinese game; a mouse or a key on touch
/** @returns {string[]} */
export function screenFaults({ root, touch, zh, keep, safe = null, buttons = false }) {
  const W = innerWidth, H = innerHeight;
  const all = document.createElement('style');
  all.textContent = '*, *::before, *::after { pointer-events: auto !important; transition: none !important; }';
  document.head.append(all);
  try {
    const roots = [...document.querySelectorAll(root)];
    const inside = (el) => roots.some((r) => r.contains(el));
    const out = new Set();
    const label = (el) => {
      const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 44);
      const id = el.closest('[data-testid]')?.getAttribute('data-testid');
      return `"${t}"${id ? ` (${id})` : ''}`;
    };
    const rgba = (c) => {
      const m = /^rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)(?:,? ?\/? ?([\d.]+))?\)$/.exec(c.replace(/, /g, ', '));
      if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] === undefined ? 1 : +m[4]];
      const s = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/.exec(c);
      return s ? [+s[1], +s[2], +s[3], s[4] === undefined ? 1 : +s[4]] : null;
    };
    const solid = (el) => {
      const cs = getComputedStyle(el);
      const bg = rgba(cs.backgroundColor);
      return (bg && bg[3] * Number(cs.opacity) > 0.6) || /url\(/.test(cs.backgroundImage) || ['IMG', 'CANVAS', 'VIDEO'].includes(el.tagName);
    };
    const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });

    /** What of `rect` is left on screen: its box, and what cut it for good (a scroller that can bring the rest is not a cut). */
    const left = (el, rect, from) => {
      const b = { l: rect.left, t: rect.top, r: rect.right, b: rect.bottom };
      let cut = null;
      const trim = (q, scrollX, scrollY, by, x = true, y = true) => {
        if (x && (b.l < q.left - 2 || b.r > q.right + 2)) { if (!scrollX) cut ??= by; }
        if (y && (b.t < q.top - 2 || b.b > q.bottom + 2)) { if (!scrollY) cut ??= by; }
        if (x) { b.l = Math.max(b.l, q.left); b.r = Math.min(b.r, q.right); }
        if (y) { b.t = Math.max(b.t, q.top); b.b = Math.min(b.b, q.bottom); }
      };
      for (let p = from; p && p !== document.documentElement; p = p.parentElement) {
        const cs = getComputedStyle(p);
        const x = cs.overflowX !== 'visible', y = cs.overflowY !== 'visible';
        if (x || y) trim(p.getBoundingClientRect(), /auto|scroll/.test(cs.overflowX), /auto|scroll/.test(cs.overflowY), p, x, y);
        if (cs.position === 'fixed') break;
        if (b.r - b.l < 2 || b.b - b.t < 2) return { gone: true, cut };
      }
      trim({ left: 0, top: 0, right: W, bottom: H }, false, false, 'the screen');
      return { ...b, cut, gone: b.r - b.l < 2 || b.b - b.t < 2 };
    };
    /** What solid thing is painted over (x, y) above `el`, or null. */
    const over = (el, x, y) => {
      for (const top of document.elementsFromPoint(x, y)) {
        if (el.contains(top) || top.contains(el)) return null;
        if (top.closest('[data-testid="crosshair"]')) continue; // the sight goes where the player aims
        if (solid(top)) return top;
      }
      return null;
    };

    /** What of the phone's own edge lies over the box. What scrolls goes under the top and the bottom and comes out again. */
    const edge = (b, el) => {
      if (!safe) return null;
      let rolls = false;
      for (let p = el; p && p !== document.documentElement && !rolls; p = p.parentElement) rolls = /auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1;
      const hid = { left: safe.left - b.l, right: b.r - (W - safe.right), ...(rolls ? {} : { top: safe.top - b.t, bottom: (b.t + b.b) / 2 - (H - safe.bottom) }) };
      return Object.keys(hid).find((k) => hid[k] > 3) ?? null;
    };

    const words = (text, el) => {
      const say = (what) => out.add(`words: ${what} in ${label(el)}`);
      if (/^[a-z]\w*(\.\w+)+$/.test(text)) say(`the string's key ${text}`);
      if (/\{\w+\}|undefined|\bNaN\b|\[object/.test(text)) say(`an unfilled place, "${text.slice(0, 60)}"`);
      if (/\b[a-z]+_[a-z]+\b/.test(text)) say(`a code name, "${text.slice(0, 60)}"`);
      const latin = (text.match(/[A-Za-z][A-Za-z'’-]+/g) || []).filter((w) => !keep.includes(w));
      if (zh && latin.length) say(`English, "${latin.join(' ').slice(0, 60)}",`);
      if (touch && !zh && (/\b(click|mouse|keyboard)/i.test(text) || /\b([Pp]ress|[Hh]old) [A-Z]\b/.test(text))) say(`a mouse or a key on touch, "${text.slice(0, 60)}"`);
      if (touch && zh && /\u70B9\u51FB|\u9F20\u6807|\u952E\u76D8|\u6309 ?[A-Z]\b/.test(text)) say(`a mouse or a key on touch, "${text.slice(0, 60)}"`);
    };

    const lines = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      const text = n.textContent.trim().replace(/\s+/g, ' ');
      if (!text || !el || !inside(el) || ['STYLE', 'SCRIPT'].includes(el.tagName) || !shown(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      if (!rects.length) continue;
      const own = el.getBoundingClientRect();
      if (own.width <= 1 || own.height <= 1) continue; // words for a screen reader alone
      words(text, el);
      const cs = getComputedStyle(el);
      const size = parseFloat(cs.fontSize) * (el.offsetWidth ? own.width / el.offsetWidth : 1);
      if (size < 9.95) out.add(`small: ${size.toFixed(1)} px letters, ${label(el)}`);
      let stands = false;
      for (const r of rects) {
        const slack = r.height * 0.22; // a line's box is taller than its letters
        const b = left(el, { left: r.left, right: r.right, top: r.top + slack, bottom: r.bottom - slack }, el);
        if (b.cut) {
          const dots = b.cut !== 'the screen' && (getComputedStyle(b.cut).textOverflow === 'ellipsis' || Number(getComputedStyle(b.cut).webkitLineClamp) > 0);
          out.add(dots ? `short: ${label(el)}` : `cut: ${label(el)} by ${b.cut === 'the screen' ? b.cut : label(b.cut)}`);
        }
        if (b.gone) continue;
        const by = b.b - b.t > r.height * 0.35 && over(el, (b.l + b.r) / 2, (b.t + b.b) / 2);
        if (by) { out.add(`covered: ${label(el)} by ${label(by)}`); continue; }
        const lost = edge(b, el);
        if (lost) out.add(`under: ${label(el)} by the phone's ${lost} edge`);
        stands = true;
        lines.push({ el, l: b.l, r: b.r, t: b.t, b: b.b });
      }
      if (stands && !el.closest('[disabled], [aria-disabled="true"]') && cs.webkitTextFillColor === cs.color) {
        const ink = rgba(cs.color);
        let ground = null, alpha = 1;
        for (let p = el; p; p = p.parentElement) {
          const ps = getComputedStyle(p);
          alpha *= Number(ps.opacity);
          if (ps.backgroundImage !== 'none') break; // a picture or a gradient: for an eye
          if (['::before', '::after'].some((q) => { const s = getComputedStyle(p, q); return s.content !== 'none' && (s.backgroundImage !== 'none' || (rgba(s.backgroundColor)?.[3] ?? 0) > 0.05); })) break; // painted by a part of it that has no box of its own
          const bg = rgba(ps.backgroundColor);
          if (bg && bg[3] > 0.92) { ground = bg; break; }
          if (bg && bg[3] > 0.05) break;
        }
        if (ink && ground) {
          const a = ink[3] * alpha;
          const lum = (c) => { const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          const mix = [0, 1, 2].map((i) => ink[i] * a + ground[i] * (1 - a));
          const [hi, lo] = [lum(mix), lum(ground.slice(0, 3))].sort((p, q) => q - p);
          const ratio = (hi + 0.05) / (lo + 0.05);
          if (ratio < 3) out.add(`faint: ${ratio.toFixed(1)} to 1, ${label(el)}`);
        }
      }
    }
    for (let i = 0; i < lines.length; i++) {
      for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i], b = lines[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 4 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 3) out.add(`crossed: ${label(a.el)} and ${label(b.el)}`);
      }
    }

    for (const el of document.querySelectorAll('button, [role="button"], [role="tab"], [role="switch"], a[href], input, select, textarea')) {
      if (!inside(el) || !shown(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      for (const attr of ['aria-label', 'title', 'placeholder']) if (el.getAttribute(attr)) words(el.getAttribute(attr), el);
      const b = left(el, r, el.parentElement);
      if (b.cut) out.add(`cut: the button ${label(el)} by ${b.cut === 'the screen' ? b.cut : label(b.cut)}`);
      if (b.gone) continue;
      const by = over(el, (b.l + b.r) / 2, (b.t + b.b) / 2);
      if (by) out.add(`covered: the button ${label(el)} by ${label(by)}`);
      if (buttons) for (const q of lines) if (!el.contains(q.el) && Math.min(b.r, q.r) - Math.max(b.l, q.l) > 4 && Math.min(b.b, q.b) - Math.max(b.t, q.t) > 4) out.add(`crossed: ${label(q.el)} and the button ${label(el)}`);
      const lost = edge(b, el);
      if (lost) out.add(`under: the button ${label(el)} by the phone's ${lost} edge`);
      if (touch && Math.min(r.width, r.height) < 24 && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline')) out.add(`small: a ${Math.round(r.width)}x${Math.round(r.height)} button, ${label(el)}`);
    }
    return [...out];
  } finally {
    all.remove();
  }
}

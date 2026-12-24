// _steppedClock.js: the page's clock, handed to the caller. Added as an init script, before any of the page's own.
//
// Every timer and animation frame the page sets goes into one queue on a virtual clock (performance.now, Date.now). While
// `run` is on, that clock follows the real one, so the page boots as it always does. `take()` stops it, and from then on
// time passes only through `step(ms)`: due timers in order, then one animation frame. Work done off the main thread (the
// terrain and AI workers, fetches, React's own scheduler) still takes real time, so `step` lets the AI worker's answer to
// this step arrive before the next one: the monsters think at the same rate the player moves, however fast the steps go.
export function installSteppedClock() {
  const real = {
    now: performance.now.bind(performance), date: Date.now.bind(Date), setTimeout: window.setTimeout.bind(window), Worker: window.Worker,
  };
  const epoch = real.date() - real.now();
  let virtual = real.now();
  let running = true;
  let lastReal = real.now();
  let nextId = 1;
  const timers = new Map(); // id -> { at, every, fn, args, deep }
  let deep = 0; // how many timers led to what runs now, each set by the one before
  let frames = new Map(); // id -> fn

  // Never back: the timers of a frame run at their own times, a little before what was last told, and three gives a sound that step for its length.
  let told = 0;
  performance.now = () => (running ? (told = Math.max(told, virtual + (real.now() - lastReal))) : virtual);
  Date.now = () => Math.floor(epoch + performance.now());

  // An event's own time too: the game times a held button by it (input/primaryInput.js).
  Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get: () => performance.now() });

  const add = (fn, ms, args, every) => {
    const id = nextId++;
    // Four milliseconds at the least from the fifth on, as a browser has it: one that sets itself again at once until something real is done would never let a step end.
    const wait = Math.max(every ? 1 : 0, deep >= 5 ? 4 : 0, Number(ms) || 0);
    if (typeof fn === 'function') timers.set(id, { at: performance.now() + wait, every: every ? wait : 0, fn, args, deep: deep + 1 });
    return id;
  };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => add(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = nextId++; frames.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); };

  const guard = (fn, ...args) => { try { fn(...args); } catch (e) { real.setTimeout(() => { throw e; }, 0); } };
  function advanceTo(t) {
    for (let n = 0; n < 5000; n++) {
      let due = null, id = 0;
      for (const [k, v] of timers) if (v.at <= t && (!due || v.at < due.at)) { due = v; id = k; }
      if (!due) break;
      virtual = Math.max(virtual, due.at);
      if (due.every) due.at += due.every; else timers.delete(id);
      deep = due.deep;
      guard(due.fn, ...due.args);
      deep = 0;
    }
    virtual = Math.max(virtual, t);
    const run = frames;
    frames = new Map();
    for (const fn of run.values()) guard(fn, virtual);
  }

  const follow = () => {
    if (!running) return;
    const r = real.now();
    const t = virtual + (r - lastReal);
    lastReal = r;
    advanceTo(t);
    real.setTimeout(follow, 16);
  };
  real.setTimeout(follow, 16);

  // The AI worker answers one TICK_RESULT to each TICK, and the terrain worker one chunk_mesh to each chunk asked for.
  let asked = 0, answered = 0;
  const land = new Map(); // "cx_cz" -> [cx, cz], asked for and not yet meshed
  window.Worker = class extends real.Worker {
    constructor(...a) {
      super(...a);
      this.addEventListener('message', (e) => {
        if (e.data?.type === 'TICK_RESULT') answered = Math.min(asked, answered + 1);
        else if (e.data?.type === 'chunk_mesh') land.delete(`${e.data.payload.cx}_${e.data.payload.cz}`);
      });
    }
    postMessage(m, ...rest) {
      if (m?.type === 'TICK') asked += 1;
      else if (m?.type === 'generate') land.set(`${m.payload.cx}_${m.payload.cz}`, [m.payload.cx, m.payload.cz]);
      else if (m?.type === 'unload') land.delete(`${m.payload.cx}_${m.payload.cz}`);
      else if (m?.type === 'load_modifications') land.clear(); // another world: what was asked of the last one is not coming
      super.postMessage(m, ...rest);
    }
  };

  // A granted pointer lock in a headless browser never settles: the browser process synthesises mouse moves without pause
  // (63,000 in 1.6 s), the compositor thread drowns in them and the page waits on it for up to 20 s at a time. The bot
  // turns the camera itself, so the lock is refused, as a browser may.
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('stepped clock: no pointer', 'NotAllowedError'));

  // `take` puts the page out of layout, where every element measures zero, and R3F stops its frames for a canvas of no
  // size: from then on nothing is told of a new one.
  let hidden = false;
  const RealObserver = window.ResizeObserver;
  window.ResizeObserver = class extends RealObserver {
    constructor(fn) { super((...a) => { if (!hidden) fn(...a); }); }
  };

  // Math.random, replayable: the game's own rolls follow game/simRandom.js, but what draws on this one (a loot scatter, a
  // spark) also moves later calls about.
  let roll = 1;
  Math.random = () => { roll = (roll + 0x6d2b79f5) | 0; let t = Math.imul(roll ^ (roll >>> 15), 1 | roll); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  const channel = new MessageChannel();
  let wake = null;
  channel.port1.onmessage = () => { const w = wake; wake = null; w?.(); };
  const breathe = () => new Promise((r) => { wake = r; channel.port2.postMessage(0); });

  window.__clock = {
    realNow: real.now,
    breathe,
    /** Whether a chunk within `r` of chunk (cx, cz) is still to come from the terrain worker. */
    landWanted(cx, cz, r) { for (const [x, z] of land.values()) if (Math.abs(x - cx) <= r && Math.abs(z - cz) <= r) return true; return false; },
    /** Stop waiting for what is still to come, and name it. */
    landLost() { const all = [...land.keys()]; land.clear(); return all; },
    /** Stop the clock. `hide: false` keeps the page laid out, for a player who presses what is on the screen. */
    take({ hide = true } = {}) {
      if (running) { virtual = performance.now(); running = false; }
      hidden = hide;
      if (hide) document.documentElement.style.display = 'none'; // nobody looks: laying out and painting the HUD was a fifth of a fight
      // React's dev build takes a stack trace for every element it makes, a quarter of a fight's time. With this an
      // accessor V8 takes none; an error still says its message.
      Object.defineProperty(Error, 'stackTraceLimit', { configurable: true, get: () => 0, set() {} });
      return virtual;
    },
    /** One step of `ms`, then wait for the AI's answer to it. */
    async step(ms) {
      advanceTo(virtual + ms);
      await breathe();
      const until = real.now() + 250;
      while (answered < asked && real.now() < until) await breathe();
      answered = Math.max(answered, asked); // an answer that has not come by now is not waited for at every step after
    },
    /** The machine sleeps for `ms`: no frame and no timer, and at the next step each that was due runs once. */
    sleep(ms) {
      virtual += ms;
      for (const t of timers.values()) if (t.every && t.at < virtual) t.at = virtual;
    },
    seed(n) { roll = n | 0; },
  };
}

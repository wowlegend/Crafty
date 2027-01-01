// keep.ts: keeping a hero, so that another device can go on with it: `POST /api/hero` with `{ op, ... }`. It opens with a passkey (the phone's
// own face, finger or passcode, none of which comes here) or with a code. Nobody is asked for a name, an e-mail or an age. A word on
// what a hero is worth: its save is the player's own page's, and nothing in it can be handed to anybody (src/open/rules.ts), so a save
// that was made up or brought in twice takes nothing from another player.
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from '@simplewebauthn/server';
import { LONGEST_SAVE, SIGNED_IN_S } from './hero.ts';
import { AGENT_KEY, UNUSED_MS, type Pass } from './agents.ts';
import type { Env } from './env.ts';
import { PRICE } from './budget.ts';
import { pay } from './purse.ts';
import { isOpen } from './stripe.ts';
import { BRAND } from '../src/theme/brand.ts';

const ASK_MS = 5 * 60_000;
/** A code for another device is short, works once and not for long. The one that is written down is long and works until another is made. */
const DEVICE_MS = 10 * 60_000, DEVICE_CODE = 8, WRITTEN_CODE = 20;
/** New heroes in a day, from one net, and all together. */
const NEW_AN_ADDRESS = 30, NEW_A_DAY = 20_000;
/** New keys for agents in a day, from one net: each may use a part of the agents' day (budget.ts). */
const AGENTS_AN_ADDRESS = 5;
const DAY_MS = 86_400_000;
/** Nothing that is mistaken for something else when a child copies it by hand. */
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const COOKIE = '__Host-hero';
/** `<hero>.<secret>`, of which only a hash is kept. */
const COOKIE_OF = new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{48})\\.([0-9a-f]{64})(?:;|$)`);
const SLOTS = ['now', 'hour', 'day', 'other'];

/** What an op takes of the 60 its caller has, which refill at 3 a second (api/_coop/rooms.js createLimiter): the address, or, once
 * signed in, the hero, for a school has one address. A guess at a code is dear. */
const COST: Record<string, number> = { about: 1, ask: 1, make: 5, open: 3, save: 4, load: 4, code: 5, written: 5, agent: 5, redeem: 12, out: 1, forget: 10 };
/** What an op may write at most, rows, of which the day's purse pays (budget.ts). `out` and `forget` are never refused for want of money. */
const ROWS: Record<string, number> = { about: 4, make: 32, open: 10, save: 10, load: 1, code: 12, written: 16, agent: 14, redeem: 12 };
/** And every request, of its address's, before a byte of it is read. */
const KNOCK = 0.25;

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)).buffer);
function draw(n: number) {
  let out = '';
  while (out.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 240 && out.length < n) out += LETTERS[b % LETTERS.length];
  return out;
}
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= most;

let salted: Promise<CryptoKey> | null = null;
/** This site's own seal, made by itself the first time and known to nobody: with it a made-up hero, question or cookie is seen to be one
 * before anything is looked up, and the name something is kept under says nothing of what it was made from. */
function seal(env: Env) {
  salted ??= env.SLIPS.get(env.SLIPS.idFromName('seal')).once(random(32)).then((s) => crypto.subtle.importKey('raw', new TextEncoder().encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  salted.catch(() => { salted = null; });
  return async (text: string) => hex(await crypto.subtle.sign('HMAC', await salted!, new TextEncoder().encode(text)));
}

/** The same seal, for what else has to be kept under a name that says nothing (cloud/till.ts). */
export const sealOf = (env: Env) => seal(env);

/** The hero that whoever asks is signed in as on this device, with the mark of that sign-in, or null. */
export async function signedIn(env: Env, request: Request): Promise<{ hero: string; session: string } | null> {
  const [mine, secret] = (COOKIE_OF.exec(request.headers.get('cookie') ?? '') ?? []).slice(1);
  if (!mine || !(await seal(env)(`hero ${mine.slice(0, 32)}`)).startsWith(mine.slice(32))) return null;
  const session = await hash(secret);
  return await env.HEROES.get(env.HEROES.idFromName(mine)).knows(session) ? { hero: mine, session } : null;
}

/** The body as text, or null when it is longer than `most`: any save. */
export async function read(request: Request, most = LONGEST_SAVE + 1000): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  if (Number(request.headers.get('content-length') ?? 0) > most) return null;
  let size = 0;
  for await (const chunk of request.body ?? []) {
    if ((size += chunk.length) > most) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

/** The letters that end an agent's key, made from those before them: one that was made up is seen to be. */
const endOf = (mac: string) => (mac.slice(0, 32).match(/../g) ?? []).map((b) => LETTERS[parseInt(b, 16) % LETTERS.length]).join('');
/** The name the slip of an agent's key is kept under, or null for a key that was made up. */
export async function passName(env: Env, key: string): Promise<string | null> {
  if (!AGENT_KEY.test(key) || endOf(await seal(env)(`agent ${key.slice(0, -16)}`)) !== key.slice(-16)) return null;
  return `agent ${await seal(env)(key)}`;
}

/** A key for an agent of whoever asks from `payer`, with the slip that it plays by; null when so many were made there today. */
async function newAgent(env: Env, payer: string, asked: Record<string, unknown>, pass: Partial<Pass>, ms?: number): Promise<{ key: string; name: string } | null> {
  const sign = seal(env), slip = (name: string) => env.SLIPS.get(env.SLIPS.idFromName(name)), day = new Date().toISOString().slice(0, 10);
  if (!await slip(`agents ${await sign(`${day} ${payer}`)}`).count(AGENTS_AN_ADDRESS, DAY_MS) || !await slip(`agents ${day}`).count(NEW_A_DAY, DAY_MS)) return null;
  const front = `crafty_${draw(24)}`, key = `${front}${endOf(await sign(`agent ${front}`))}`, name = `agent ${await sign(key)}`, c = asked.card as { name?: unknown; colour?: unknown } | undefined;
  const card = { name: Array.isArray(c?.name) ? c.name.slice(0, 2).map((n: unknown) => (typeof n === 'number' ? n : 0)) : [0, 0], colour: typeof c?.colour === 'number' ? c.colour : 0 }; // the world knows which there are
  await slip(name).put(JSON.stringify({ hero: (await sign(`body ${key}`)).slice(0, 32), card, home: `~${(await sign(`owner ${payer}`)).slice(0, 16)}`, ...pass } satisfies Pass), ms);
  return { key, name };
}

/** Homes that were told they made their keys for today, by this server: to say it again costs nothing. */
let busy = new Set<string>(), busyOn = 0;

/** What the page asks of an agent's key that no kept hero owns: to make one, or, with the key itself, to end it. Whoever holds the key is its owner. */
export async function agentKey(request: Request, env: Env, limit: (who: string, cost: number) => boolean, caller: string): Promise<Response> {
  const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  if (!limit(caller, 5)) return reply({ error: 'slow' }, 429);
  const raw = await read(request, 2000);
  let asked: Record<string, unknown> | null = null;
  try { asked = JSON.parse(raw ?? '') as Record<string, unknown>; } catch { /* said below */ }
  if (!asked || (asked.make !== true && !isText(asked.stop, 60))) return reply({ error: 'shape' }, 400);
  const { payer } = await houseOf(env, caller);
  if (asked.make === true) {
    const day = Math.floor(Date.now() / DAY_MS);
    if (day !== busyOn || busy.size > 20_000) { busy = new Set(); busyOn = day; }
    if (busy.has(payer)) return reply({ error: 'busy' }, 429);
    // The questions first, and the rows once a key is made: a refusal writes none.
    if (!await pay(env, 'agents', 5 * PRICE.asks, payer)) return reply({ error: 'spent' }, 429);
    const made = await newAgent(env, payer, asked, { lasts: Date.now() + UNUSED_MS }, UNUSED_MS);
    if (!made) { busy.add(payer); return reply({ error: 'busy' }, 429); }
    await pay(env, 'agents', ROWS.agent * PRICE.rows, payer);
    return reply({ key: made.key });
  }
  await pay(env, 'agents', ROWS.agent * PRICE.rows + 5 * PRICE.asks, payer);
  const name = await passName(env, String(asked.stop));
  if (name) await endAgent(env, name);
  return reply({ agent: false });
}

/** The agent whose slip that was plays no more; answers what goes with the hero to its next key. */
async function endAgent(env: Env, slip: string, stays = false, forget = false): Promise<Pick<Pass, 'world' | 'deeds' | 'note'>> {
  const kept = env.SLIPS.get(env.SLIPS.idFromName(slip)), text = await kept.read(), { hero, card, world, there, deeds, note } = (text ? JSON.parse(text) : {}) as Partial<Pass>;
  await kept.drop();
  if (!stays) await Promise.all([...new Set([world, there])].map((w) => w && env.WORLDS.get(env.WORLDS.idFromName(w)).agent(w, { key: hero!, card, slip }, { do: 'leave', owner: true, forget }, 0)));
  return { world, deeds, note };
}

/** One household, and the net it pays with, as names that say nothing of an address; the first begins with the second. A home has 256 of the newer
 *  internet's nets as a rule, each a caller of its own (rooms.js callerAt), and some have 65,536. As many phones of strangers may share those, so
 *  seats go by the household, and whatever else there is a part of for each goes by the net. */
export async function houseOf(env: Env, caller: string) {
  const [a, b, c, d] = caller.split(':'), name = async (text: string) => (await seal(env)(`house ${text}`)).slice(0, 16);
  if (c === undefined) { const payer = await name(caller); return { house: payer, payer }; }
  const net = `${a}:${b}:${c}`, [payer, its] = await Promise.all([name(net), name(`${net}:${Number(d) >> 8}`)]);
  return { house: `${payer}.${its}`, payer };
}
/** Whether whoever asks is signed in as the hero of who keeps this site, whose word puts somebody out of an open world at once and whose hand takes
 *  down what was built. */
export async function isKeeper(env: Env, request: Request): Promise<boolean> {
  const [mine] = (COOKIE_OF.exec(request.headers.get('cookie') ?? '') ?? []).slice(1);
  if (!env.KEEPER || !mine || (await seal(env)(`mark ${mine}`)).slice(0, 16) !== env.KEEPER) return false;
  return !!await signedIn(env, request);
}

export async function keepHero(request: Request, env: Env, limit: (who: string, cost: number) => boolean, slowly: (who: string, cost: number) => boolean, caller: string): Promise<Response> {
  const origin = request.headers.get('origin') ?? '', { hostname: rpID } = new URL(origin), sign = seal(env);
  let cookie: string | undefined;
  const reply = (body: object, status = 200) => {
    const res = Response.json(body, { status, headers: { 'cache-control': 'no-store' } }), rest = `Path=/; Secure; SameSite=Strict; Max-Age=${cookie ? SIGNED_IN_S : 0}`;
    // The second tells the page's own script that there is a first, and nothing else.
    if (cookie !== undefined) { res.headers.append('set-cookie', `${COOKIE}=${cookie}; HttpOnly; ${rest}`); res.headers.append('set-cookie', `hero_here=1; ${rest}`); }
    return res;
  };
  const no = (error: string, status = 400) => reply({ error }, status);
  const slip = (name: string) => env.SLIPS.get(env.SLIPS.idFromName(name));
  const hero = (id: string) => env.HEROES.get(env.HEROES.idFromName(id));

  if (!limit(caller, KNOCK)) return no('slow', 429);
  const raw = await read(request);
  if (raw === null) return no('long', 413);
  let asked: Record<string, unknown>;
  try { asked = JSON.parse(raw) as Record<string, unknown>; } catch { return no('shape'); }
  const op = String(asked?.op);
  if (!Object.hasOwn(COST, op)) return no('op');

  // Who is signed in on this device.
  const [mine, secret] = (COOKIE_OF.exec(request.headers.get('cookie') ?? '') ?? []).slice(1);
  const ours = !!mine && await sign(`hero ${mine.slice(0, 32)}`).then((s) => s.startsWith(mine.slice(32)));
  if (!limit(ours && !['ask', 'make', 'open', 'redeem'].includes(op) ? `hero ${mine}` : caller, COST[op]) || !slowly(caller, COST[op])) return no('slow', 429);
  const { payer } = await houseOf(env, caller), paid = (rows: number) => pay(env, 'heroes', rows * PRICE.rows + 5 * PRICE.asks, payer);
  // Looking up who is signed in is a question too; nothing else is asked, or paid for, before what was said makes sense.
  if (ours && op !== 'out' && op !== 'forget' && !await paid(ROWS.about)) return no('spent', 429);
  const session = ours ? await hash(secret) : '', known = ours ? await hero(mine).knows(session) : null, me = known ? mine : null;
  if (known === 'again') cookie = `${mine}.${secret}`;

  const sells = isOpen(env) && { shop: true };
  const about = async (id: string) => ({ signedIn: true, mark: (await sign(`mark ${id}`)).slice(0, 16), ...await hero(id).about(), ...sells });
  /** A sign-in for hero `id`, kept there by `keep`; the page has it when that answers true. */
  const signIn = async (id: string, keep: (session: string) => Promise<boolean>) => {
    const s = random(32), h = await hash(s);
    if (!await keep(h)) return null;
    cookie = `${id}.${s}`;
    return h;
  };
  /** What a passkey was asked: for what, and by whom. It is the page that keeps it, sealed. */
  const question = async (kind: string) => {
    const [k, who, until, challenge, mac] = isText(asked.ask, 400) ? asked.ask.split('.') : [];
    return k === kind && Number(until) > Date.now() && mac === await sign(`ask ${k}.${who}.${until}.${challenge}`) ? { who, challenge } : null;
  };
  /** An answer counts once. */
  const first = async (challenge: string) => slip(`answered ${await sign(challenge)}`).put('yes', ASK_MS);

  switch (op) {
    case 'about':
      if (!me && /hero_here=1|__Host-hero=/.test(request.headers.get('cookie') ?? '')) cookie = ''; // signed out from another device: the page need not wait for this again
      return reply(me ? await about(me) : { signedIn: false, ...sells });

    case 'ask': { // for `make` (a new passkey: another for who is signed in, or, with `anew`, a hero of its own) or `open` (one there is)
      const make = asked.make === true, who = make && asked.anew !== true && me ? me : 'new', until = Date.now() + ASK_MS;
      const options = make
        ? await generateRegistrationOptions({ rpID, rpName: BRAND.name, userName: isText(asked.name, 40) ? asked.name : 'My hero', userID: crypto.getRandomValues(new Uint8Array(32)), attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' } })
        : await generateAuthenticationOptions({ rpID, userVerification: 'preferred' });
      const said = `${make ? 'make' : 'open'}.${who}.${until}.${options.challenge}`;
      return reply({ ask: `${said}.${await sign(`ask ${said}`)}`, options });
    }

    case 'make': {
      const q = await question('make');
      if (!q) return no('late', 410);
      const add = q.who !== 'new';
      if (add && q.who !== me) return no('other', 409); // signed out meanwhile, or somebody else is in
      let made;
      try { made = await verifyRegistrationResponse({ response: asked.answer as RegistrationResponseJSON, expectedChallenge: q.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false }); } catch { return no('passkey', 403); }
      if (!made.verified) return no('passkey', 403);
      if (!await paid(ROWS.make)) return no('spent', 429);
      if (!await first(q.challenge)) return no('late', 410);
      const { credential } = made.registrationInfo, name = `key ${await sign(credential.id)}`;
      if (credential.id.length > 1400 || credential.publicKey.length > 2000) return no('passkey', 403);
      if (!add) {
        const day = new Date().toISOString().slice(0, 10);
        if (!await slip(`new ${await sign(`${day} ${payer}`)}`).count(NEW_AN_ADDRESS, DAY_MS) || !await slip(`new ${day}`).count(NEW_A_DAY, DAY_MS)) return no('busy', 429);
      }
      const r = random(16), id = add ? q.who : `${r}${(await sign(`hero ${r}`)).slice(0, 16)}`;
      if (!await slip(name).put(id)) return no('passkey', 409);
      if (!await hero(id).addKey({ id: credential.id, publicKey: new Uint8Array(credential.publicKey).buffer, counter: credential.counter }, name, add ? session : null)) { await slip(name).drop(); return add ? no('full', 409) : no('busy', 429); }
      if (!add) await signIn(id, (h) => hero(id).byKey(credential.id, credential.counter, h));
      return reply(await about(id));
    }

    case 'open': { // with `alone`: and everybody else out, for who gave a code away or lost a device
      const q = await question('open'), answer = asked.answer as AuthenticationResponseJSON | undefined;
      if (!q) return no('late', 410);
      if (!await paid(ROWS.open)) return no('spent', 429);
      const id = isText(answer?.id, 1400) ? await slip(`key ${await sign(answer.id)}`).read() : null, key = id && answer ? await hero(id).key(answer.id) : null;
      if (!id || !key || !answer) return no('unknown', 404);
      if (asked.same === true && id !== me) return no('other', 409); // two heroes may have a passkey on one tablet
      let opened;
      try { opened = await verifyAuthenticationResponse({ response: answer, expectedChallenge: q.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: false, credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: key.counter } }); } catch { return no('passkey', 403); }
      if (!opened.verified) return no('passkey', 403);
      if (!await first(q.challenge)) return no('late', 410);
      const h = await signIn(id, (s) => hero(id).byKey(key.id, opened.authenticationInfo.newCounter, s));
      if (!h) return no('unknown', 404);
      if (asked.alone === true) {
        if (!await hero(id).proved(h)) return no('prove', 403);
        await Promise.all((await hero(id).alone(h, key.id)).map((s) => (s.startsWith('agent ') ? endAgent(env, s) : slip(s).drop())));
      }
      return reply(await about(id));
    }

    case 'redeem': { // a code, instead of a passkey
      const code = isText(asked.code, 60) ? asked.code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
      if (code.length !== DEVICE_CODE && code.length !== WRITTEN_CODE) return no('unknown', 404);
      if (!await paid(ROWS.redeem)) return no('spent', 429);
      const name = `code ${await sign(code)}`, id = await slip(name).read();
      if (!id || !await signIn(id, (h) => hero(id).byCode(name, h))) return no('unknown', 404);
      if (code.length === DEVICE_CODE) await slip(name).drop();
      return reply(await about(id));
    }
  }

  if (!me) return no('signin', 401);
  const pays = async () => !!await paid(ROWS[op]);
  switch (op) {
    case 'save': {
      if (!isText(asked.body, LONGEST_SAVE) || !asked.body.startsWith('CRAFTY1.') || !Number.isSafeInteger(asked.from)) return no('shape');
      if (asked.mark !== undefined && asked.mark !== (await sign(`mark ${me}`)).slice(0, 16)) return no('other', 409); // another hero was opened here meanwhile
      if (!await pays()) return no('spent', 429);
      const said = await hero(me).save(asked.from as number, asked.body, asked.instead === true);
      if (said.grew > 0) await pay(env, 'heroes', said.grew * PRICE.bytes, payer);
      if (said.none) return no('spent', 429); // there is no room for more on the server: it stays on their device
      const { grew: _, none: __, ...told } = said;
      return reply(told, said.ok ? 200 : 409);
    }
    case 'load': return !await pays() ? no('spent', 429) : reply({ save: await hero(me).load(SLOTS.find((s) => s === asked.slot) ?? 'now') });
    case 'out': await hero(me).signOut(session); cookie = ''; return reply({ signedIn: false });
    case 'code': {
      if (!await pays()) return no('spent', 429);
      const code = draw(DEVICE_CODE), name = `code ${await sign(code)}`;
      await slip(name).put(me, DEVICE_MS);
      await hero(me).code(name, Date.now() + DEVICE_MS);
      return reply({ code, ms: DEVICE_MS });
    }
  }

  // What cannot be taken back: the page asks for the passkey again, and then once more for this.
  if (!await hero(me).proved(session)) return no('prove', 403);
  if (op !== 'forget' && !await pays()) return no('spent', 429);
  if (op === 'agent') { // a key for the one agent that plays for this hero; without `make`, none does from now
    const make = asked.make === true;
    // The new slip is there before the hero is told its name: of two keys asked for at once the one that is forgotten is ended too.
    const made = make ? await newAgent(env, payer, asked, { hero: (await sign(`body ${me}`)).slice(0, 32) }) : null;
    if (make && !made) return no('busy', 429);
    const was = await hero(me).agent(made?.name ?? null), goes = was ? await endAgent(env, was, make) : {};
    if (made && was) await slip(made.name).mend(goes); // the same hero, where it stands
    return reply(made ? { key: made.key } : { agent: false });
  }
  if (op === 'forget') {
    const agent = await hero(me).agent(null);
    if (agent) await endAgent(env, agent, false, true);
    await hero(me).forget();
    cookie = '';
    return reply({ signedIn: false });
  }
  const code = draw(WRITTEN_CODE), name = `code ${await sign(code)}`;
  await slip(name).put(me);
  await Promise.all((await hero(me).code(name)).map((s) => slip(s).drop()));
  return reply({ code });
}

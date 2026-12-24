#!/usr/bin/env node
/**
 * keep.mjs: a hero kept on the server (cloud/keep.ts), tried from outside against a server that runs (npx wrangler dev --var HEROES_KEPT:yes
 * --var CROWD:yes), with passkeys made here: what the browser and the phone would answer, signed as they sign.
 *   node scripts/cloud/keep.mjs --at http://localhost:8788
 */
import { randomBytes } from 'node:crypto';
import { device as makeDevice, flags } from './passkey.mjs';

const i = process.argv.indexOf('--at'), AT = i > 0 ? process.argv[i + 1] : 'http://localhost:8788', device = () => makeDevice(AT);
const said = [];
const expect = (what, ok) => { said.push(ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}`); };

const phone = device(), made = await phone.make();
expect('a passkey alone makes a hero: no name, no e-mail', made.status === 200 && made.signedIn && made.rev === 0);
expect('the same answer is not taken twice', (await made.again()).status === 410);
const body = `CRAFTY1.${'a'.repeat(200_000)}`;
const first = await phone.say('save', { from: 0, body });
expect('a save is kept', first.ok && first.rev === 1);
expect('and said twice, because the answer was lost, it is still one', await phone.say('save', { from: 0, body }).then((r) => r.ok && r.rev === 1));
const written = (await phone.say('written')).code;

const laptop = device();
laptop.keys.push(...phone.keys); // a passkey that the phone's maker carries over
const opened = await laptop.open();
expect('another device with the same passkey opens it', opened.status === 200 && opened.rev === 1);
expect('and that answer works once', (await opened.again()).status === 410);
expect('and has the save', (await laptop.say('load')).save?.body === body);
const second = await laptop.say('save', { from: 1, body: 'CRAFTY1.bbb' });
expect('it plays on and saves', second.ok && second.rev === 2);
expect('the phone, which did not, writes nothing over that', await phone.say('save', { from: 1, body: 'CRAFTY1.ccc' }).then((r) => r.status === 409 && r.rev === 2));
expect('until its player chooses it, and then the other is there to go back to', (await phone.say('save', { from: 2, body: 'CRAFTY1.ccc', instead: true })).rev === 3 && (await phone.say('load', { slot: 'other' })).save?.body === 'CRAFTY1.bbb');
for (let n = 3; n < 13; n++) await phone.say('save', { from: n, body: `CRAFTY1.broken${n}` });
expect('ten saves in a row leave the one from before them', (await phone.say('about')).rev === 13 && (await phone.say('load', { slot: 'hour' })).save?.body === body);

const chrome = device(), { code } = await phone.say('code');
expect('a laptop that shares no passkeys comes in by a short code', (await chrome.say('redeem', { code: code.toLowerCase() })).status === 200 && /^[A-Z2-9]{8}$/.test(code));
expect('which works once', (await device().say('redeem', { code })).status === 404);
expect('and makes a passkey of its own', (await chrome.make()).status === 200 && (await chrome.say('about')).keys.length === 2 && (await chrome.open()).status === 200);
expect('but who came by it deletes nothing, takes no written code and puts nobody out', (await chrome.say('forget')).status === 403 && (await chrome.say('written')).status === 403 && (await chrome.open(chrome.keys[0], { alone: true })).status === 403);
const spare = (await chrome.say('code')).code;
expect('and is put out by who has the first passkey, with all that it made', (await phone.open(phone.keys[0], { alone: true })).keys.length === 1 && (await chrome.say('load')).status === 401
  && (await device().open(chrome.keys[0])).status === 404 && (await device().say('redeem', { code: spare })).status === 404 && (await device().say('redeem', { code: written })).status === 404);

const phonesCookie = phone.cookie, sister = await phone.make('Swift Owl', { anew: true });
const sistersCookie = phone.cookie;
expect('a sister on the same tablet has a hero of her own', sister.status === 200 && sister.rev === 0 && (await phone.say('load')).save === null && phonesCookie !== sistersCookie);
const hers = await phone.say('about');
phone.cookie = phonesCookie;
expect('her passkey does not answer for his hero, and the two are told apart', await phone.open(phone.keys[1], { same: true, alone: true }).then((r) => r.error === 'other') && phone.cookie === phonesCookie && (await phone.say('about')).mark !== hers.mark);
expect('and his is as it was', await phone.say('about').then((r) => r.rev === 13 && r.keys.length === 1));
{
  const { ask, options } = await phone.say('ask', { make: true });
  phone.cookie = sistersCookie;
  expect('a passkey asked for by one is not given to the other', options && (await phone.say('make', { ask, answer: {} })).error === 'other');
  phone.cookie = phonesCookie;
}

const again = (await phone.say('written')).code, found = device();
expect('a lost phone: the code that was written down opens it', (await found.say('redeem', { code: again.match(/.{1,5}/g).join('-') })).rev === 13);
const last = (await found.say('written')).code;
expect('and a new one takes its place', (await device().say('redeem', { code: again })).status === 404);

expect('a signature that is wrong opens nothing', (await device().open(phone.keys[0], { lie: true })).status === 403);
expect('nor one made for another site', (await device().open(phone.keys[0], { origin: 'https://crafty.example' })).status === 403 && (await device().open(phone.keys[0], { rp: 'crafty.example' })).status === 403);
expect('nor a passkey nobody made here', (await device().open({ ...phone.keys[0], id: randomBytes(16) })).status === 404);
{
  const { ask } = await device().say('ask');
  expect('nor a question that was made up', (await device().say('open', { ask: `${ask.slice(0, -4)}0000`, answer: {} })).status === 410);
}
expect('another site cannot ask', (await phone.say('load', {}, 'https://crafty.example')).status === 403);
expect('without a sign-in there is nothing to load', (await device().say('load')).status === 401);
const thief = device();
thief.cookie = `${phone.cookie.slice(0, -1)}${phone.cookie.endsWith('0') ? '1' : '0'}`;
expect('nor with a secret that is one letter off', (await thief.say('load')).status === 401);
thief.cookie = `__Host-hero=${'a'.repeat(48)}.${'b'.repeat(64)}`;
expect('nor with a hero that was made up', (await thief.say('load')).status === 401);
expect('a save that is none is refused', (await phone.say('save', { from: 13, body: 'hello' })).status === 400);
expect('one with no end, too', await phone.say('save', { from: 13, body: `CRAFTY1.${'a'.repeat(1_600_000)}` }).then((r) => r.status === 413, () => true));

await phone.open();
await laptop.open();
await laptop.say('out');
expect('who signs out is out, and the others are not', (await laptop.say('load')).status === 401 && (await phone.say('load')).status === 200);
const late = (await phone.say('code')).code;
await phone.say('forget');
expect('what is deleted is gone, on every device and by every way in', (await found.say('load')).status === 401 && (await device().open(phone.keys[0])).status === 404 && (await device().say('redeem', { code: last })).status === 404 && (await device().say('redeem', { code: late })).status === 404);
phone.cookie = sistersCookie;
expect('and the sister has hers', (await phone.say('about')).signedIn);
expect('no script reads the cookie, and no other site sends it', flags.size === 1 && [...flags][0] === 'HttpOnly Path=/ Secure SameSite=Strict');
process.exit(said.every(Boolean) ? 0 : 1);

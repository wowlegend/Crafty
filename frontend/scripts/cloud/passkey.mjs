// passkey.mjs: a phone or a laptop with no screen, for what tries a kept hero (keep.mjs, agent.mjs): its passkeys, made and used as a browser would,
// and the cookie it holds.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64url'), sha = (b) => createHash('sha256').update(b).digest();

/* What a passkey answers, as CBOR: only the shapes it needs. */
const head = (major, n) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
const cbor = (v) => (typeof v === 'number' ? (v < 0 ? head(1, -1 - v) : head(0, v)) : typeof v === 'string' ? Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]) : Buffer.isBuffer(v) ? Buffer.concat([head(2, v.length), v])
  : Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]));

/** How every cookie was given. */
export const flags = new Set();
/** A phone or a laptop: its passkeys, and the cookie its browser holds. */
export function device(AT) {
  const RP = new URL(AT).hostname;
  let cookie = '';
  const keys = [];
  const say = async (op, args = {}, origin = AT) => {
    const res = await fetch(`${AT}/api/hero`, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ op, ...args }) });
    const set = res.headers.getSetCookie().find((c) => c.startsWith('__Host-hero='));
    if (set) { cookie = set.split(';')[0]; flags.add(set.split('; ').slice(1).filter((f) => !f.startsWith('Max-Age')).join(' ')); }
    return { status: res.status, ...(await res.json().catch(() => ({}))) };
  };
  const client = (type, challenge, origin = AT) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    say, keys, get cookie() { return cookie; }, set cookie(v) { cookie = v; },
    async make(name = 'Brave Fox', args = {}) {
      const { ask, options } = await say('ask', { make: true, name, ...args });
      const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), { x, y } = publicKey.export({ format: 'jwk' }), id = randomBytes(16);
      const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, 'base64url')], [-3, Buffer.from(y, 'base64url')]]));
      const auth = Buffer.concat([sha(RP), Buffer.from([0x45, 0, 0, 0, 0]), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      const answer = { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(client('webauthn.create', options.challenge)), attestationObject: b64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', auth]]))), transports: 'any' } };
      const said = await say('make', { ask, answer });
      if (said.status === 200) keys.push({ id, privateKey, user: options.user.id });
      return { ...said, again: () => say('make', { ask, answer }) };
    },
    async open(key = keys[0], { lie = false, origin = AT, rp = RP, ...args } = {}) {
      const { ask, options } = await say('ask');
      const auth = Buffer.concat([sha(rp), Buffer.from([0x05, 0, 0, 0, 0])]), data = client('webauthn.get', options.challenge, origin);
      const signature = sign('sha256', Buffer.concat([auth, sha(data)]), key.privateKey);
      if (lie) signature[signature.length - 1] ^= 1;
      const answer = { id: b64(key.id), rawId: b64(key.id), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64(data), authenticatorData: b64(auth), signature: b64(signature), userHandle: key.user } };
      const said = await say('open', { ask, answer, ...args });
      return { ...said, again: () => say('open', { ask, answer }) };
    },
  };
}

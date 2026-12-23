// seal.mjs: a box only the holder of the private key opens, for files that may ship inside the game but not lie loose in public.
//   node seal.mjs shut <file> <out.sealed>                 uses seal.pub.pem beside this file
//   CRAFTY_SEAL_KEY=<pem, or its path> node seal.mjs open <in.sealed> <file>
import { constants, createCipheriv, createDecipheriv, privateDecrypt, publicEncrypt, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const oaep = (key) => ({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' });
export function shut(data, publicPem) {
  const key = randomBytes(32); const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(data), c.final()]);
  const wrapped = publicEncrypt(oaep(publicPem), key);
  const n = Buffer.alloc(2); n.writeUInt16BE(wrapped.length);
  return Buffer.concat([n, wrapped, iv, c.getAuthTag(), body]);
}
export function open(box, privatePem) {
  const n = box.readUInt16BE(0); let at = 2;
  const take = (k) => box.subarray(at, at += k);
  const key = privateDecrypt(oaep(privatePem), take(n));
  const iv = take(12); const tag = take(16);
  const d = createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(box.subarray(at)), d.final()]);
}
const [verb, from, to] = process.argv.slice(2);
if (verb === 'shut') writeFileSync(to, shut(readFileSync(from), readFileSync(new URL('./seal.pub.pem', import.meta.url))));
if (verb === 'open') {
  const k = process.env.CRAFTY_SEAL_KEY;
  writeFileSync(to, open(readFileSync(from), existsSync(k) ? readFileSync(k) : k));
}

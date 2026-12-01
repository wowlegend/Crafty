import { describe, it, expect } from 'vitest';
import { createServer } from 'node:net';
import { portInUse } from '../../scripts/dev/port-in-use.mjs';

// Real sockets, not a fake: the defect this guards was a vite on macOS listening on [::1] only, which an IPv4-only
// probe reported as a free port.
//
// A kernel built without IPv6 (some cloud containers) cannot listen on [::1] at all, so there the [::1] case has no
// server to find and is skipped with that reason. CI is never allowed the skip: under CI the case runs, so a runner
// that lost IPv6 fails here instead of passing it unseen.
const IPV6_LOOPBACK = await new Promise((res) => {
  const probe = createServer();
  probe.once('error', (e) => res(e.code !== 'EAFNOSUPPORT' && e.code !== 'EADDRNOTAVAIL'));
  probe.listen(0, '::1', () => probe.close(() => res(true)));
});

describe('portInUse — a server on EITHER loopback address is busy', () => {
  const listen = (host) =>
    new Promise((res, rej) => {
      const srv = createServer();
      srv.once('error', rej);
      srv.listen(0, host, () => res(srv));
    });
  const close = (srv) => new Promise((res) => srv.close(res));

  it('sees a server listening on 127.0.0.1 (presence control)', async () => {
    const srv = await listen('127.0.0.1');
    try { expect(await portInUse(srv.address().port)).toBe(true); } finally { await close(srv); }
  });
  it.skipIf(!IPV6_LOOPBACK && !process.env.CI)('sees a server listening on [::1] ONLY — the case the IPv4 probe missed', async () => {
    const srv = await listen('::1');
    try {
      expect(await portInUse(srv.address().port), 'a [::1]-only vite read as a free port').toBe(true);
    } finally { await close(srv); }
  });
  it('a closed port is free', async () => {
    const srv = await listen('127.0.0.1');
    const { port } = srv.address();
    await close(srv);
    expect(await portInUse(port)).toBe(false);
  });
});

// vesselSync.ts — the shared ships' way between the browsers: small packets over the pipe that never resends, from whoever
// moves a ship to everyone else, by way of the leader.
import type { PlayerId } from './messages.ts';
import { poseTrack, type PoseTrack } from './poseTrack.ts';
import { sharedVessels, type VesselPose } from './vessels.ts';

const MAGIC = 0xc8;
/** Between two packets while she moves, while she has just come to rest, and while she lies still, ms: where she lies is in the
 *  store too (ship/ship.ts), and a slow line has no room to hear it again. A friend who has her says it on, for the leader takes
 *  her back from one it does not hear (ship/crew.ts). */
const EVERY_MS = 66, STILL_MS = 1000, MOORED_MS = 5000;
/** Told at the full rate this long after she stopped: the last packet is the one that says where. And how long the next few last. */
const SETTLES_MS = 400, RESTS_MS = 4000;
const SLOWEST_MS = 400;
const MAX_NUMBERS = 48, NONE = 255;
const LIMIT = 1e7;

/** Whether a packet off the fast pipe is a ship's. */
export const isVesselPacket = (buf: unknown): buf is ArrayBuffer => buf instanceof ArrayBuffer && buf.byteLength > 8 && new DataView(buf).getUint8(0) === MAGIC;

export function encodeVessel(name: string, pilot: PlayerId, time: number, pose: VesselPose): ArrayBuffer {
  const n = pose ? Math.min(pose.length, MAX_NUMBERS) : 0;
  const v = new DataView(new ArrayBuffer(8 + name.length + n * 4));
  v.setUint8(0, MAGIC);
  v.setUint8(1, pilot);
  v.setUint8(2, name.length);
  v.setUint8(3, pose ? n : NONE);
  v.setUint32(4, time >>> 0);
  for (let i = 0; i < name.length; i++) v.setUint8(8 + i, name.charCodeAt(i));
  for (let i = 0; i < n; i++) v.setFloat32(8 + name.length + i * 4, pose![i]);
  return v.buffer;
}
/** The packet as encodeVessel took it, or null: it came from another player's browser. */
export function decodeVessel(buf: ArrayBuffer): { name: string; pilot: PlayerId; time: number; pose: VesselPose } | null {
  if (!isVesselPacket(buf)) return null;
  const v = new DataView(buf), long = v.getUint8(2), count = v.getUint8(3), n = count === NONE ? 0 : count;
  if (n > MAX_NUMBERS || buf.byteLength !== 8 + long + n * 4) return null;
  let name = '';
  for (let i = 0; i < long; i++) name += String.fromCharCode(v.getUint8(8 + i));
  const pose = Array.from({ length: n }, (_, i) => v.getFloat32(8 + long + i * 4));
  if (!pose.every((x) => Math.abs(x) < LIMIT)) return null; // NaN fails it
  return { name, pilot: v.getUint8(1), time: v.getUint32(4), pose: count === NONE ? null : pose };
}

const moved = (a: VesselPose, b: VesselPose) => (!a || !b ? a !== b : a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]) > 0.002));

interface Peer { id: PlayerId; link: { rtt: number; every?: number; sendFast(buf: ArrayBuffer): void } }
/** `peers`: whom this browser is linked to and may tell, everyone for the leader and the leader for a friend. */
export function createVesselSync({ host, self, peers }: { host: boolean; self: () => PlayerId; peers: () => Iterable<Peer> }) {
  const heard = new Map<string, { track: PoseTrack; from: PlayerId }>();
  const said = new Map<string, { pose: VesselPose; at: number; movedAt: number }>();
  const toldAt = new Map<string, number>();

  // A page that draws a few frames a second is told less often, as it is of the players (net/play.ts broadcast).
  function send(name: string, buf: ArrayBuffer, now: number, but: PlayerId | null = null) {
    for (const { id, link } of peers()) {
      const key = `${id} ${name}`;
      if (id === but || now - (toldAt.get(key) ?? -Infinity) < Math.max(link.every ?? 0, Math.min(link.rtt / 4, SLOWEST_MS)) - 4) continue;
      toldAt.set(key, now);
      link.sendFast(buf);
    }
  }
  const pilotOf = (name: string) => sharedVessels().get(name)?.pilot?.() ?? 0;

  return {
    /** Once a frame, before the ships are drawn. */
    tick(now: number) {
      for (const [name, vessel] of sharedVessels()) {
        vessel.tend?.();
        const pilot = pilotOf(name);
        if (pilot === self()) {
          heard.delete(name);
          if (![...peers()].length) continue;
          const pose = vessel.read(), was = said.get(name) ?? { pose: null, at: -Infinity, movedAt: now };
          if (moved(pose, was.pose)) was.movedAt = now;
          const still = now - was.movedAt;
          if (now - was.at < (still < SETTLES_MS ? EVERY_MS : still < RESTS_MS || (pose && pilot !== 0) ? STILL_MS : pose ? MOORED_MS : Infinity) - 4) continue;
          said.set(name, { pose, at: now, movedAt: was.movedAt });
          send(name, encodeVessel(name, pilot, now, pose), now);
          continue;
        }
        said.delete(name);
        const h = heard.get(name);
        if (!h || h.from !== pilot) continue;
        const way = [...peers()].find((p) => p.id === (host ? pilot : 0))?.link.rtt ?? 0;
        const is = h.track.read(now, way / 2);
        if (is) vessel.put(is.pose, is.age);
      }
    },
    hear(from: PlayerId, buf: ArrayBuffer, now: number) {
      const m = decodeVessel(buf);
      if (!m || !sharedVessels().has(m.name)) return;
      // Only whoever has her may say where she is: a friend for themself, and the leader for whoever it is.
      const pilot = host ? from : m.pilot;
      if (pilot === self() || pilotOf(m.name) !== pilot) return;
      let h = heard.get(m.name);
      if (!h || h.from !== pilot) heard.set(m.name, (h = { track: poseTrack(), from: pilot }));
      h.track.push(m.time, m.pose, now);
      if (host) send(m.name, encodeVessel(m.name, pilot, m.time, m.pose), now, from);
    },
  };
}

// hurlChannel.ts — S2-B2-M3: the transient verb channel between the Components SM apply-site
// (producer, on a 'hurl'/'slam' SM action) and HurlSystem's useFrame (consumer). Module-level
// single-slot transients (GLI-clean:
// no React, no store, no per-frame allocation beyond the rare request object).

import type { Point } from '../types/place.ts';

export interface HurlRequest { origin: Point; dir: Point; color?: string }
export interface SlamRequest { center: Point; color?: string }
let _hurl: HurlRequest | null = null;
let _slam: SlamRequest | null = null;

export function requestHurl(origin: Point, dir: Point, color?: string) { _hurl = { origin, dir, color }; }
export function consumeHurlRequest(): HurlRequest | null { const r = _hurl; _hurl = null; return r; }
export function requestSlam(center: Point, color?: string) { _slam = { center, color }; }
export function consumeSlamRequest(): SlamRequest | null { const r = _slam; _slam = null; return r; }

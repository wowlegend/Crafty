/** Scales a buffer that peaks past `limit` down to it: a sum of random or overlapping parts now and then does. */
export function limitPeak(d: Float32Array, limit: number) {
    let peak = 0;
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    if (peak > limit) for (let i = 0; i < d.length; i++) d[i] *= limit / peak;
}

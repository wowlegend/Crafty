/** The valley's answer to the Isleback's call (world/islebackCall.ts): four seconds of soft echoes for each ear, darker as they die. Made off the page (render/ahead/makers.ts). */
export function valley(): Float32Array<ArrayBuffer>[] {
  return [0, 1].map(() => {
    const rate = 48_000, d = new Float32Array(rate * 4);
    let soft = 0;
    for (let i = 0; i < d.length; i++) { const t = i / d.length; soft += (Math.random() * 2 - 1 - soft) * (0.3 - 0.24 * t); d[i] = soft * (1 - t) ** 3 * Math.min(1, i / (rate * 0.12)); }
    return d;
  });
}

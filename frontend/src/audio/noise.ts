// noise.ts: noise that dies away, for the synth voices, and noise that does not, for what loops (the wind, the storm).
export const makeNoise = (ctx: BaseAudioContext, duration: number) => {
    if (!ctx) return null;

    const sampleRate = ctx.sampleRate;
    const frameCount = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const channelData = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i++) {
      const envelope = Math.exp(-i / frameCount * 10);
      channelData[i] = (Math.random() * 2 - 1) * envelope * 0.1;
    }

    return buffer;
};

/** White noise as loud at its end as at its start: a buffer that fades pulses when it loops. */
export function steadyNoise(ctx: BaseAudioContext, seconds: number) {
  const rate = ctx.sampleRate || 48000;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

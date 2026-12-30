/** White noise as loud at its end as at its start: a buffer that fades pulses when it loops. */
export function steadyNoise(ctx: BaseAudioContext, seconds: number) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

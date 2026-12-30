// audioBridge.ts: the shared AudioContext and where a sound goes into it, for what is no React component. SoundProvider sets
// the pair once it stands; until then both are null.
let _ctx: AudioContext | null = null;
let _busInput: AudioNode | null = null;

export function setAudioBridge(ctx: AudioContext | null, busInput: AudioNode | null) {
  _ctx = ctx;
  _busInput = busInput;
}

export function getAudioBridge() {
  return { ctx: _ctx, busInput: _busInput };
}

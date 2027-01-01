// snapshot.ts: a picture of the moment, without what is written over it. The words, the bars and the buttons are the page's, so the canvas has none
// of them; what the canvas itself writes for the player's eye alone steps out of the one frame that is kept (Shutter.tsx).
//
// The frame is copied off the card, not drawn from the canvas: a canvas shows its frame only until the task ends, and on some cards hands over black.
// In the boot chunk with the keys, so nothing here may ask for three.
import { atTheEar } from '../audio/atTheEar.ts';
import { getInput, setActive } from '../input/inputState.ts';
import { isInputLive } from '../input/inputLive.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Picture } from '../store/panels.ts';

const QUALITY = 0.95;
/** A slow machine draws one frame a second; a card that has gone draws none. */
const NO_FRAME_MS = 6000;

/** A frame as the card had it: rows of `row` pixels, blue before red where the card keeps it so. */
export interface Frame { bytes: ArrayBuffer; width: number; height: number; row: number; blueFirst: boolean }
let waiting: PromiseWithResolvers<Frame> | null = null;
let busy = false;

/** Whether the frame about to be drawn is the one to keep. */
export const pictureAsked = () => waiting !== null;

/** The frame that has just been drawn into `canvas`: to be called in the same task, while the canvas still has it. */
export function expose(canvas: HTMLCanvasElement, device: GPUDevice) {
  const asked = waiting;
  waiting = null;
  if (asked) copyOff(canvas, device).then(asked.resolve, asked.reject);
}

async function copyOff(canvas: HTMLCanvasElement, device: GPUDevice): Promise<Frame> {
  const frame = canvas.getContext('webgpu')!.getCurrentTexture(), { width, height } = frame;
  const wide = Math.ceil(width / 64) * 256; // a row starts on a multiple of 256 bytes
  const buffer = device.createBuffer({ size: wide * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  try {
    const commands = device.createCommandEncoder();
    commands.copyTextureToBuffer({ texture: frame }, { buffer, bytesPerRow: wide }, [width, height]);
    device.queue.submit([commands.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    return { bytes: buffer.getMappedRange().slice(0), width, height, row: wide / 4, blueFirst: frame.format.startsWith('bgra') };
  } finally { buffer.destroy(); }
}

/** PURE. `width` by `height` pixels out of rows of `row`: opaque, and red first whatever the card keeps first. */
export function unpacked(from: Uint32Array, width: number, height: number, row: number, blueFirst: boolean) {
  const image = new ImageData(width, height), to = new Uint32Array(image.data.buffer);
  for (let y = 0, i = 0; y < height; y++) {
    for (let at = y * row, end = at + width; at < end; at++, i++) {
      const c = from[at];
      to[i] = 0xff000000 | (blueFirst ? (c & 0xff00) | ((c & 0xff) << 16) | ((c >>> 16) & 0xff) : c & 0xffffff);
    }
  }
  return image;
}

/** PURE. The file's name, by the player's own clock. */
export function pictureName(at: Date) {
  const two = (n: number) => String(n).padStart(2, '0');
  return `crafty-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.jpg`;
}

async function developed(image: ImageData): Promise<Picture> {
  const sheet = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  sheet.getContext('2d')!.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => { sheet.toBlob(done, 'image/jpeg', QUALITY); });
  sheet.width = 0; // Safari keeps a canvas's memory long after the last hand has let go of it
  if (!blob) throw new Error('no picture came of the frame');
  const file = new File([blob], pictureName(new Date()), { type: blob.type });
  // As a `data:` address: held under a finger, that is what the browsers inside other apps save.
  const src = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });
  return { file, src, width: image.width, height: image.height };
}

/** Play, or the pause over it, where the world stands as it was: a phone's way to the moment it wants. */
function canTake() {
  const s = useGameStore.getState();
  return isInputLive(s, getInput().active) || (s.showSettings && s.gameStarted && s.isAlive);
}

/** The next frame. One at a time: null while another is asked for. */
export async function nextFrame(): Promise<Frame | null> {
  if (waiting) return null;
  const asked = waiting = Promise.withResolvers<Frame>(), late = setTimeout(() => asked.reject(new Error('no frame was drawn')), NO_FRAME_MS);
  try { return await asked.promise; } finally {
    clearTimeout(late);
    if (waiting === asked) waiting = null;
  }
}

/** The next frame, kept and shown on its own page (ui/PicturePage.tsx). */
export async function takePicture() {
  if (busy || !canTake()) return;
  busy = true;
  const coming = nextFrame();
  atTheEar('shutter');
  try {
    const frame = await coming;
    if (!frame) return; // the storybook takes one this very moment (book/moments.ts): a second press does it
    const picture = await developed(unpacked(new Uint32Array(frame.bytes), frame.width, frame.height, frame.row, frame.blueFirst));
    // Fallen, or another page came up, while it was being made: that has the player now.
    if (!canTake()) return;
    useGameStore.setState({ picture, showPicture: true, showSettings: false });
    if (isTouchDevice()) setActive(false); // the thumbs' buttons go, as for the bag
  } catch (error) {
    console.warn('[picture]', error);
    useGameStore.getState().addNotification?.('picture.failed', 'warn');
  } finally { busy = false; }
}

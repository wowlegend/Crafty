// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setActive } from '../input/inputState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { expose, pictureAsked, takePicture, unpacked } from './snapshot.ts';

class Image { width: number; height: number; data: Uint8ClampedArray; constructor(w: number, h: number) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } }
const said = vi.fn(), S = useGameStore.getState;
beforeEach(() => {
  vi.stubGlobal('ImageData', Image);
  vi.stubGlobal('GPUBufferUsage', { COPY_DST: 8, MAP_READ: 1 });
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  HTMLCanvasElement.prototype.getContext = (() => ({ putImageData() {} })) as never;
  HTMLCanvasElement.prototype.toBlob = (done: BlobCallback) => done(new Blob(['jpeg'], { type: 'image/jpeg' }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  useGameStore.setState({ gameStarted: true, isAlive: true, hearthLit: true, addNotification: said });
  setActive(true);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); said.mockReset(); S().setShowPicture(false); S().setShowSettings(false); setActive(false); });

/** A card whose frame is 3 by 2, blue first as most are. */
const canvas = { getContext: () => ({ getCurrentTexture: () => ({ width: 3, height: 2, format: 'bgra8unorm' }) }) } as unknown as HTMLCanvasElement;
const card = { createBuffer: ({ size }: { size: number }) => ({ mapAsync: async () => {}, getMappedRange: () => new ArrayBuffer(size), destroy() {} }),
  createCommandEncoder: () => ({ copyTextureToBuffer() {}, finish() {} }), queue: { submit() {} } } as unknown as GPUDevice;

it('the colours are the frame\'s, whichever the card keeps first, without what pads its rows and with nothing seen through', () => {
  const rows = new Uint32Array([0x00112233, 0x80445566, 9, 9, 0xff778899, 0x01aabbcc, 9, 9]);
  const bytes = (blueFirst: boolean) => [...unpacked(rows, 2, 2, 4, blueFirst).data];
  expect(bytes(true)).toEqual([0x11, 0x22, 0x33, 255, 0x44, 0x55, 0x66, 255, 0x77, 0x88, 0x99, 255, 0xaa, 0xbb, 0xcc, 255]);
  expect(bytes(false).slice(0, 4)).toEqual([0x33, 0x22, 0x11, 255]);
});

it('is taken in play and from the pause, whose place its page then has; never at the title, under another page or by the dead', async () => {
  const takes = async () => { const done = takePicture(), asked = pictureAsked(); expose(canvas, card); await done; const up = S().showPicture; S().setShowPicture(false); return [asked, up]; };
  expect(await takes()).toEqual([true, true]);
  setActive(false);
  expect(await takes(), 'the title').toEqual([false, false]);
  S().setShowInventory(true);
  expect(await takes(), 'the bag').toEqual([false, false]);
  S().setShowInventory(false); S().setShowSettings(true);
  expect(await takes(), 'the pause').toEqual([true, true]);
  expect(S().showSettings).toBe(false);
  S().setShowSettings(true); useGameStore.setState({ isAlive: false });
  expect(await takes(), 'the dead').toEqual([false, false]);
});

it('who falls while it is made is not shown it, and a frame that never comes is said, once, and does not end the taking', async () => {
  const falls = takePicture();
  expose(canvas, card);
  useGameStore.setState({ isAlive: false });
  await falls;
  expect([S().showPicture, said.mock.calls.length]).toEqual([false, 0]);
  useGameStore.setState({ isAlive: true });
  vi.useFakeTimers();
  const lost = takePicture();
  void takePicture(); // pressed again, meanwhile
  await vi.advanceTimersByTimeAsync(10_000);
  await lost;
  expect(said.mock.calls).toEqual([['picture.failed', 'warn']]);
  vi.useRealTimers();
  const next = takePicture();
  expose(canvas, card);
  await next;
  expect(S().picture?.file.name).toMatch(/^crafty-\d{4}-\d\d-\d\d-\d{6}\.jpg$/);
});

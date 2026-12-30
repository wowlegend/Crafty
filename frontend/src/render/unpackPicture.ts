// unpackPicture.ts: a picture's file as its pixels, on whichever thread asks (picturePixels.ts has a worker do it).
export interface Pixels { data: Uint8ClampedArray; width: number }

export async function unpackPicture(url: string): Promise<Pixels> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  const bitmap = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { width, height } = bitmap;
  // `npm run draw` hands its pixels over with the picture.
  let { data } = bitmap as ImageBitmap & { data?: Uint8ClampedArray };
  if (!data) {
    const to = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    to.drawImage(bitmap, 0, 0);
    data = to.getImageData(0, 0, width, height).data;
  }
  bitmap.close();
  return { data, width };
}

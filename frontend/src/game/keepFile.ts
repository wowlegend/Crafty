// keepFile.ts: a file handed to the player: down to where their downloads go, or to the sheet a phone asks "what with it?" on.

export function saveFile(file: File) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Whether this browser gives files to other apps. */
export const sharesFile = (file: File) => navigator.canShare?.({ files: [file] }) === true;

/** Call it inside a press. `left`: the player looked at the sheet and closed it. */
export async function shareFile(file: File): Promise<'shared' | 'left' | 'refused'> {
  try { await navigator.share({ files: [file] }); return 'shared'; } catch (why) { return (why as Error).name === 'AbortError' ? 'left' : 'refused'; }
}

/** `sheet` saves and shares in one, `hold` is a finger held on the picture itself. */
export type Way = 'sheet' | 'save' | 'share' | 'copy' | 'hold';
/** PURE. How a picture is kept here, the likeliest first. An iPhone puts a download among its files, where nobody looks for a picture, and a browser
 *  inside another app drops it without a word: there it is the sheet, or the finger. */
export function waysToKeep({ ios, inside, shares, copies }: { ios: boolean; inside: boolean; shares: boolean; copies: boolean }): Way[] {
  if (ios || inside) return [shares ? 'sheet' : 'hold'];
  return ['save', ...(shares ? ['share' as const] : []), ...(copies ? ['copy' as const] : [])];
}

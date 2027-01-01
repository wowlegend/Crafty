// pdf.ts: pages that were drawn, as one PDF to keep and to print: each is a JPEG, which a PDF holds as it is, and behind it the page's words, unseen, so that they can be searched and read
// aloud. PURE. The format: ISO 32000-1, of which a book of pictures needs six kinds of object.

export interface PdfPage { jpeg: Uint8Array; w: number; h: number; words: string }
/** A page's width in points: 8 inches, a picture book's. */
const WIDE = 576;

const hex = (text: string) => { let out = 'FEFF'; for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase(); return `<${out}>`; };
/** Words of the plain kind as the unseen line has them; what its font cannot say is left to the page's own description. */
const plain = (text: string) => `(${[...text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...')].filter((c) => c >= ' ' && c <= '~').join('').replace(/[\\()]/g, '\\$&')})`;

export function pdf(pages: readonly PdfPage[], title: string): Uint8Array<ArrayBuffer> {
  const say = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = [];
  let long = 0;
  const put = (p: string | Uint8Array) => { const b = typeof p === 'string' ? say.encode(p) : p; parts.push(b); long += b.length; };
  const object = (n: number, head: string, body?: Uint8Array) => {
    at[n] = long;
    put(`${n} 0 obj\n${body ? head.replace(/>>$/, ` /Length ${body.length} >>`) : head}\n`);
    if (body) { put('stream\n'); put(body); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.7\n'); put(Uint8Array.of(0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a)); // four bytes that say: not text
  const FIRST = 5, page = (i: number) => FIRST + i * 3;
  object(1, `<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> /PageLayout /TwoPageRight >>`);
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${page(i)} 0 R`).join(' ')}] >>`);
  object(3, `<< /Title ${hex(title)} >>`);
  object(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach(({ jpeg, w, h, words }, i) => {
    const high = Math.round(WIDE * h / w * 100) / 100, n = page(i);
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${WIDE} ${high}] /Resources << /XObject << /P ${n + 1} 0 R >> /Font << /F 4 0 R >> >> /Contents ${n + 2} 0 R >>`);
    object(n + 1, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Alt ${hex(words.slice(0, 2000))} >>`, jpeg);
    object(n + 2, '<< >>', say.encode(`BT 3 Tr /F 9 Tf 12 TL 40 ${high - 60} Td ${words.split('\n').map((l) => `${plain(l)} Tj T*`).join(' ')} ET\nq ${WIDE} 0 0 ${high} 0 0 cm /P Do Q`));
  });
  const from = long;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${at.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${from}\n%%EOF\n`);
  const all = new Uint8Array(long);
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

// device.ts: what a browser tells of the device it runs on. No browser names the model, and Safari no longer the system's
// version, so what it hides is left out rather than guessed.

export interface Browser { userAgent: string; touchPoints: number; screen: readonly [w: number, h: number, dpr: number] }
export interface Device { name: string; browser: string }

/** PURE. The kind of device and the browser, as far as the browser says. */
export function deviceOf({ userAgent: ua, touchPoints }: Pick<Browser, 'userAgent' | 'touchPoints'>): Device {
  // An iPad's Safari says that it is a Mac's; no Mac has a touch screen.
  const name = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac'
    : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : '?';
  const says = (kind: string, re: RegExp) => { const v = re.exec(ua)?.[1]; return v && `${kind} ${v}`; };
  const browser = says('Edge', /Edg(?:iOS|A)?\/([\d.]+)/) ?? says('Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/) ?? says('Chrome', /(?:Chrome|CriOS)\/([\d.]+)/) ?? says('Safari', /Version\/([\d.]+).*Safari/)
    ?? (/AppleWebKit/.test(ua) ? 'Safari' : '?');
  return { name, browser: browser.replace(/(\.0)+$/, '') };
}

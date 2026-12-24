/**
 * IN THE PAGE, before its own scripts: the mouse lock, kept by the page itself and granted when the browser would grant it (a press just
 * now, the element that holds it, or a page that let go of it by itself). It stands alone, since it is handed over as text.
 *
 * Chromium with no screen, on Linux, puts the pointer back in the middle of a page that holds the real lock, and tells the page of
 * that move, which puts it back again: some fifty thousand moves a second. The page was left one frame a second on the slower of
 * GitHub's machines, and one landing in five waited for that until its time was up. No player's browser does it.
 */
export function lendLock() {
  const proto = Document.prototype;
  if (!Element.prototype.requestPointerLock) return;
  let holder = null, released = false;
  const held = () => (holder?.isConnected ? holder : null);
  const tell = (name) => setTimeout(() => document.dispatchEvent(new Event(name)), 0);
  Object.defineProperty(proto, 'pointerLockElement', { configurable: true, get: held });
  Element.prototype.requestPointerLock = async function requestPointerLock() {
    if (!released && held() !== this && !navigator.userActivation.isActive) {
      tell('pointerlockerror');
      throw new DOMException('the lock asks for a press first', 'NotAllowedError');
    }
    holder = this;
    released = false;
    tell('pointerlockchange');
  };
  proto.exitPointerLock = function exitPointerLock() {
    if (!held()) return;
    holder = null;
    released = true;
    tell('pointerlockchange');
  };
}

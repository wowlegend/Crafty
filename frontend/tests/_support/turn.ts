/** A phone turned in the hand, as the page hears of it. */
export function turn() {
  const { innerWidth, innerHeight } = window;
  Object.assign(window, { innerWidth: innerHeight, innerHeight: innerWidth });
  window.dispatchEvent(new Event('resize'));
}

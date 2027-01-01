// smallNumbers.ts: which bones a corner follows is four whole numbers of one byte each, and stays so, in the page and on the card. three makes 32 bits of
// every such number, because a shader has no smaller kind; but the card itself widens what it reads of a corner. All a night's bodies together were 10 MB
// heavier for it, twice, and every corner of them took four times as long to fetch.
interface Numbers { array: ArrayLike<number> & { BYTES_PER_ELEMENT: number }; itemSize: number; normalized?: boolean | undefined; isInterleavedBufferAttribute?: boolean }
interface Backend { createAttribute(attribute: Numbers): void }

/** PURE. Whether the card can read `a` as it is: two or four whole numbers of 8 or 16 bits that fill out 4 bytes or 8. */
export const readsAsIs = ({ array, itemSize, normalized, isInterleavedBufferAttribute }: Numbers) => !isInterleavedBufferAttribute && normalized === false && itemSize > 1
  && [Uint8Array, Uint16Array, Int8Array, Int16Array].some((Kind) => array instanceof Kind) && (itemSize * array.BYTES_PER_ELEMENT) % 4 === 0;

/** Over three's own making of a corner's buffer, which widens what says that it is not `normalized`, and nothing that does not say. */
export function installSmallNumbers(backend: Backend) {
  const { createAttribute } = backend;
  backend.createAttribute = function createSmall(attribute) {
    if (!readsAsIs(attribute)) return createAttribute.call(this, attribute);
    attribute.normalized = undefined;
    try { createAttribute.call(this, attribute); } finally { attribute.normalized = false; }
  };
}

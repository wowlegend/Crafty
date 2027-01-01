/** Made at the first ask, and the same one ever after. */
export const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };

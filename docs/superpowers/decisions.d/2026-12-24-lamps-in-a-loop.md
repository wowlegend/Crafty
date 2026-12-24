# A shader reads only the lamps that are lit

three writes a light of its own into every lit shader for each mounted point light, dark or not. At high quality that was the
pool's six and the hearth's, added up at every point of the picture all day, and any lamp mounted outside the pool built every lit
shader again. `render/lampsNode.ts` puts them in one array and one loop: by day it runs no times, by night as often as lamps are lit,
and a lamp out of reach stops at its distance. The pool (`lightPool.tsx`) still chooses who gets a light, but its size no longer costs
a day anything. three's own `DynamicLighting` does this for every kind of light with three arrays to each; the sun with its
shadows and the sky here have nodes of their own, so only point lights moved.

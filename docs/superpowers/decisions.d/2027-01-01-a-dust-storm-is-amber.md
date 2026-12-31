# A dust storm is amber (1 January 2027)

A storm over the desert was asked to be the colour of sand, and came out grey: the country's own haze was laid over it afterwards and pulled the colour back out, and the
sky's blue light still fell on the ground under it. Its sand flew past as short pale bars, since a grain thinner than a pixel was drawn a pixel wide at full strength.

- What blown sand does to the light comes last (`inCountry`, render/countryAir.ts): sky, haze, the light from above and the ground's fill all go to one amber.
- A grain is fine and long, and fainter by as much as it is thinner than a pixel.
- Sand streams along the ground in long low sheets (`driven`, render/airNode.ts), ninety quads in one draw. Seen from its end a sheet is a line, and over a cliff's edge it is
  a string from one height to the other: neither is drawn.

# What grows in the village

- A new player's first minutes are in the village, and its flowers were coloured balls, its leaves paper kites, its thatch a smooth cushion. The models
  still hold those as marks; when they load, a ball becomes flowers on stalks, a leaf a sprig, a cone of the garden a tuft, the thatch gets its straw, and
  grass comes up where no paving stone lies (`render/villageGreen.ts`). Nothing more is downloaded, and nothing is drawn apart: it is the same mesh and material.
- It is 70,000 triangles on a computer and a third of that on a touch screen, so each house draws its own only within 40 metres of the eye (22 on a touch screen),
  and the old marks stand for it beyond. A merged geometry's index holds the marks, the model's own and what has grown in that order, and the range drawn picks two of them.

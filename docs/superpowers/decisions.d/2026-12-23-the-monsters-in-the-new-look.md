# The monsters in the new look (2026-12-23)

- **Bonepicker and Ember Husk** stand on the heroes' skeleton (`human.py`) and carry no keyed clips: every move of theirs is a recording. A bone
  thief is a whole skeleton (`cast/_bones.py`) in a hood and rags; the Ember Husk is a burnt body whose cracks are lit texel by texel.
- **Spider and Skitterling** keep their rigs and `motion/crawl.ts`: only the bodies are new. Each is a real animal now, a hunting spider and a carrion beetle.
- **Moss Brute, Silt Warden, the golem you turn into**: weather is in the clay itself (spalled faces, cracks), so the light finds it. The turf is
  the fur of the beasts, in green.
- **Colours:** nothing ordinary wears gold; metal is steel, iron or worn bronze. The wolf is the grey of dusk with violet in it.
- **Far copies:** a body in many small charts (ribs, rags, shards) could not come under 4,500 triangles while its seams held.
  `welded` in `bake.py` sews them shut first, and a face that then crosses two charts takes one spot of colour. From where it is drawn, that cannot be seen.
- What burns on a beast is drawn at 1.25 of its colour, not 2: at 2 every crystal was a white shape by day.

# Swamps hold water (2026-12-25)

A swamp was a dry meadow in olive: it stood anywhere from 29 to 75 m with not a pool in it. In a carved world (`isCarved`) its heart now lies
at the sea's own level, `sunkMarsh` in `src/world/heightAt.ts`: hummocks up to about two metres over the water, still pools and winding leads
between, a long slope down from the land about it, and any hill over 95 m left standing as an island.

- It goes by the climate without the frayed edge that biomes have, or the slopes would break into tongues.
- It has no beach: earth goes down into the water with its sedge, willows and snags stand in the shallows.
- The water there has duckweed and no foam (`src/render/waterMaterial.ts`): no wave breaks in a swamp.

It rides on the same mark as the carved mountains and must reach players with them: a world made between the two would shift under its player.

# Open water has its own air (2026-12-25)

A land's air (`src/render/countryAir.ts`) goes by climate, and climate knows nothing of water: the great lake lies in the jungle's climate, so whoever
sailed it stood in the jungle's haze, saw 200 m, and lost the great mountain. Water deeper than two metres is `sea` now, clear, whatever climate it
has (`countryAt`); a swamp keeps its pools down to five.

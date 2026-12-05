# Credits

Every third-party asset used by the game, with its author, source and license. The same list is
shown in the game's Credits menu (`src/data/credits.js`); models imported through
`npm run assets` are appended there automatically from their `.credits.json` sidecars.

| Asset | Author | Source | License |
|---|---|---|---|
| Three.js | three.js authors | https://github.com/mrdoob/three.js | MIT |
| Rapier physics (`@dimforge/rapier3d-compat`) | Dimforge | https://rapier.rs | Apache-2.0 |
| Basis Universal transcoder (`public/basis/`) | Binomial LLC | https://github.com/BinomialLLC/basis_universal | Apache-2.0 |
| Bebas Neue (font, loaded from Google Fonts) | Dharma Type | https://fonts.google.com/specimen/Bebas+Neue | SIL OFL 1.1 |
| Nunito (font, loaded from Google Fonts) | Vernon Adams et al. | https://fonts.google.com/specimen/Nunito | SIL OFL 1.1 |
| Vehicles, props, animals and NPCs (procedural, `src/world/props.js`, `src/vehicle/carModel.js`, `src/world/characters.js`) | Estradas do Brasil project | this repository | CC0 1.0 |
| Road, ground and sign textures (procedural, `src/gfx/textures.js`) | Estradas do Brasil project | this repository | CC0 1.0 |
| Music (three generative radio stations) and sound effects (`src/audio/audio.js`) | Estradas do Brasil project | this repository | CC0 1.0 |

## Imported models

None yet. Drop files in `assets/models/`, `assets/characters/` and `assets/animations/`, add a
`<file>.credits.json` with `{ "author", "url", "license" }`, run `npm run assets`, and add a row
here for each one.

| Asset | Author | Source | License |
|---|---|---|---|
| — | — | — | — |

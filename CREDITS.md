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
| Vehicles, props, animals and NPCs (procedural, `src/world/props.js`, `src/vehicle/carModel.js`, `src/world/characters.js`) | Brazilian Roads project | this repository | CC0 1.0 |
| Road marking and sign textures (procedural, `src/gfx/textures.js`) | Brazilian Roads project | this repository | CC0 1.0 |
| Scanned asphalt and ground textures: asphalt_02, aerial_grass_rock, red_laterite_soil_stones, forest_leaves_02 (`assets/textures/`, `public/assets/textures/`) | Poly Haven | https://polyhaven.com/textures | CC0 1.0 |
| Music (three generative radio stations) and sound effects (`src/audio/audio.js`) | Brazilian Roads project | this repository | CC0 1.0 |

## Imported models

Drop files in `assets/models/`, `assets/characters/` and `assets/animations/`, add a
`<file>.credits.json` with `{ "author", "url", "license", "title" }` (vehicles may add `"yaw": 180`
when the model faces backwards), run `npm run assets`, and add a row here for each one. The
optimised copies in `public/assets/vehicles/` are reduced (textures 1024 px, simplified LOD) and
logos are not altered.

| Asset | Author | Source | License |
|---|---|---|---|
| Fiat Uno 1994 (`uno`) | ARDmation | https://sketchfab.com/3d-models/e81d01b9513947ac9e223fff1e669eff | CC BY 4.0 |
| 2000 Volkswagen Gol (`gol`) | Car Simulator 2-Preview (playmode280513) | https://sketchfab.com/3d-models/3cea48f13077441d9102f3ed39d0fd03 | CC BY 4.0 |
| Beetle/Fusca (Version 1) (`fusca`) | soujagah | https://sketchfab.com/3d-models/cb6e82e73386448fb3b4e2dd25255a5e | CC BY 4.0 |
| Volkswagen Kombi Micro Bus (`kombi`) | winterborn | https://sketchfab.com/3d-models/d34fd744db1c4f84ad40c854ddbff9e9 | CC BY 4.0 |
| Toyota Hilux (`hilux`) | David_Holiday | https://sketchfab.com/3d-models/417915f419f945c8a424b2a7943eb25a | CC BY 4.0 |
| Ford KA (`ka`) | devPilot | https://sketchfab.com/3d-models/f0aa29d54c2a4a08822eaf4703dcbbf7 | CC BY 4.0 |

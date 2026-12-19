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
| Banana Plant (prop) | evolveduk | https://sketchfab.com/3d-models/85695b82c7ba4b3497a663616cc3bf25 | CC BY 4.0 |
| Old Scooter (biz) | Nadia Ribitis | https://sketchfab.com/3d-models/5e9b5072b2224ba982366490ad5f31d9 | CC BY 4.0 |
| LCT 3000 '95 - Low poly model (prop) | Daniel Zhabotinsky | https://sketchfab.com/3d-models/663a0953c038434a918cb85725c88ffa | CC BY 4.0 |
| Generic Town Bus (prop) | own.guest | https://sketchfab.com/3d-models/14fe03d792914d51b6c6250b393c44fd | CC BY 4.0 |
| Casa Comum Brasileira - Bairro - Grátis - (prop) | M4theus | https://sketchfab.com/3d-models/948325fbf7af48fa9891bd48f6d00922 | CC BY 4.0 |
| Fiat Palio 1997 (used for the Celta) (celta) | Fall0X | https://sketchfab.com/3d-models/8a3e71d4b4234110b59b09ef663e9448 | CC BY 4.0 |
| Honda CB 750 F Super Sport 1970💛 (cg160) | ᗩᒪE᙭. Kᗩ.🚗 | https://sketchfab.com/3d-models/f121301624174b179ca4d50158797b03 | CC BY 4.0 |
| Honda CB 750 F Super Sport 1970💛 (used for the Fazer) (fazer) | ᗩᒪE᙭. Kᗩ.🚗 | https://sketchfab.com/3d-models/f121301624174b179ca4d50158797b03 | CC BY 4.0 |
| Ford KA (ka) | devPilot | https://sketchfab.com/3d-models/f0aa29d54c2a4a08822eaf4703dcbbf7 | CC BY 4.0 |
| Beetle/Fusca (Version 1) (fusca) | soujagah | https://sketchfab.com/3d-models/cb6e82e73386448fb3b4e2dd25255a5e | CC BY 4.0 |
| 2000 Volkswagen Gol (gol) | Car Simulator 2-Preview (playmode280513) | https://sketchfab.com/3d-models/3cea48f13077441d9102f3ed39d0fd03 | CC BY 4.0 |
| Hyundai HB20 (hb20) | Nieve5677 | https://sketchfab.com/3d-models/30ae986eac7b4e7d8d4980d41c189735 | CC BY 4.0 |
| Toyota Hilux (hilux) | David_Holiday | https://sketchfab.com/3d-models/417915f419f945c8a424b2a7943eb25a | CC BY 4.0 |
| Jungle Tree (prop) | kobaltsecond6c7d6150917a4267 | https://sketchfab.com/3d-models/46f83ec5f6c04abf9d509c1070f67d1e | CC BY 4.0 |
| Volkswagen Kombi Micro Bus (kombi) | winterborn | https://sketchfab.com/3d-models/d34fd744db1c4f84ad40c854ddbff9e9 | CC BY 4.0 |
| Old House (prop) | iagoArt3D | https://sketchfab.com/3d-models/f6548caa15d04a3d987540ac2de486a1 | CC BY 4.0 |
| chevrolet onix (onix) | uzb_rx7 | https://sketchfab.com/3d-models/bfd798c2695847b28ab681d42abc7056 | CC BY 4.0 |
| Fiat Palio 1997 (palio) | Fall0X | https://sketchfab.com/3d-models/8a3e71d4b4234110b59b09ef663e9448 | CC BY 4.0 |
| Coconut Palm (prop) | evolveduk | https://sketchfab.com/3d-models/26e787f2ff2e4c0fb004c3b0210805a3 | CC BY 4.0 |
| barrel_03 (prop) | Poly Haven | https://polyhaven.com/a/barrel_03 | CC0 1.0 |
| concrete_road_barrier (prop) | Poly Haven | https://polyhaven.com/a/concrete_road_barrier | CC0 1.0 |
| old_tyre (prop) | Poly Haven | https://polyhaven.com/a/old_tyre | CC0 1.0 |
| propane_tank (prop) | Poly Haven | https://polyhaven.com/a/propane_tank | CC0 1.0 |
| street_lamp_01 (prop) | Poly Haven | https://polyhaven.com/a/street_lamp_01 | CC0 1.0 |
| utility_box_01 (prop) | Poly Haven | https://polyhaven.com/a/utility_box_01 | CC0 1.0 |
| wooden_crate_01 (prop) | Poly Haven | https://polyhaven.com/a/wooden_crate_01 | CC0 1.0 |
| 2000 Volkswagen Gol (used for the Gol rebaixado) (golrebaixado) | Car Simulator 2-Preview (playmode280513) | https://sketchfab.com/3d-models/3cea48f13077441d9102f3ed39d0fd03 | CC BY 4.0 |
| Rusty Abandoned Truck with Interior - Game Ready (prop) | Rashad Ibrahimli | https://sketchfab.com/3d-models/68f715c39c07464db59e099bb8dc2d4e | CC BY 4.0 |
| Fiat Uno 1994 (uno) | ARDmation | https://sketchfab.com/3d-models/e81d01b9513947ac9e223fff1e669eff | CC BY 4.0 |
| Boi Zebu/ bull Zebu (prop) | plinioranhel | https://sketchfab.com/3d-models/edcd0d2bd8ba4294b49cb9092c21a30e | CC BY 4.0 |
| Universal Base Characters (person_female) | Quaternius | https://quaternius.itch.io/universal-base-characters | CC0 1.0 |
| Universal Base Characters (person_male) | Quaternius | https://quaternius.itch.io/universal-base-characters | CC0 1.0 |
| Universal Animation Library | Quaternius | https://quaternius.itch.io/universal-animation-library | CC0 1.0 |
| Horse (Ultimate Animated Animals) | Quaternius | https://poly.pizza/m/qvTrSG9pZF | CC0 1.0 |
| Donkey (Ultimate Animated Animals) | Quaternius | https://poly.pizza/m/qmX6nhnvp7 | CC0 1.0 |
| Shiba Inu, used for the caramelo dog (Ultimate Animated Animals) | Quaternius | https://poly.pizza/m/y4wdQpg767 | CC0 1.0 |
| Casual Character (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/kZ3DmIoGip | CC0 1.0 |
| Woman Casual (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/jpKRgGDxhk | CC0 1.0 |
| Farmer (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/7pn3R6hPvE | CC0 1.0 |
| Man (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/HMnuH5geEG | CC0 1.0 |
| Punk (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/djXoqejw6w | CC0 1.0 |
| Woman (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/AQsd9ngvKU | CC0 1.0 |
| Woman in Dress (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/zMyPlQXBzq | CC0 1.0 |
| Worker (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/Yg2bQZO6Hj | CC0 1.0 |
| Worker (Ultimate Animated Character Pack) | Quaternius | https://poly.pizza/m/E8079Ahx7k | CC0 1.0 |

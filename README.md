# Brazilian Roads

A satirical browser racing game about Brazil's roads. **The winner is not the fastest driver: it is
whoever reaches the destination with the least damage.** There is a time limit, and an impatient
driver behind you, so you can't just crawl.

- 14 vehicles (cars and motorcycles) with durability, suspension, handling, speed and ground
  clearance. The Fiat Uno with a ladder on the roof is practically indestructible.
- 8 routes plus an unlockable Carnival route: Taubaté, Pindamonhangaba, Varginha, Itu, Xique-Xique,
  Quixeramobim, "Rumo ao Acre" (fog, endless "recalculando") and the BR-319 boss level.
- Potholes of every size (with fish, a banana tree, a family picnic), unmarked speed bumps, road
  studs, dirt, mud, floods, endless roadworks with stop/go control, animals, carts, overturned
  trucks, police checkpoints, speed cameras, tolls that charge damage, street sellers, jugglers,
  dancers and drunks who always dodge in time. Nobody ever gets hurt.
- Real-time damage counter with a repair bill in R$, visual damage (dents, broken lights, hanging
  bumper, smoke, flat tire, hubcap rolling away), an itemized mechanic's invoice at the end, and an
  instant replay of your worst hit.
- Six cameras: chase, far chase, hood, cockpit, front "reaction" cam and orbit.
- Synthesized sound: per-vehicle engine, pothole "tum-tum", horns, a shouting street seller, and a
  radio with three original generative stations (forró, brega, funk).
- Desktop (keyboard/gamepad) and mobile (touch controls, optional tilt steering), quality presets
  with auto-detection, Portuguese by default with an English toggle, installable as a PWA.

## Running locally

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Open the printed URL (default `http://localhost:5173`). To try it on a phone on the same network,
open the "Network" URL Vite prints.

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Accelerate / brake-reverse | W/S or ↑/↓ | RT / LT | ACELERA / FREIO |
| Steer | A/D or ←/→ | left stick | ◀ ▶ or tilt |
| Handbrake | Space | X | — |
| Camera | C (or 1–6) | Y | 🎥 |
| Horn | H | RB | 📯 |
| Radio | R | LB | 📻 |
| Pause | Esc / P | Start | ⏸ |

## Building and deploying

```bash
npm run build      # outputs a static site in dist/
npm run preview    # serves dist/ locally
```

The build uses relative paths, so `dist/` works from any sub-path.

- **GitHub Pages:** push to `main`; the workflow in `.github/workflows/pages.yml` builds and
  deploys. In the repository settings, set *Pages → Source* to *GitHub Actions*.
- **Netlify:** build command `npm run build`, publish directory `dist`.
- **Vercel:** framework preset *Vite* (build `npm run build`, output `dist`).

## 3D assets

The game ships with a consistent, stylized low-poly look built in code (vehicles, props, animals
and NPCs), so it runs with no downloads beyond the code itself. Real models replace these
placeholders automatically:

1. Put source files in:
   - `assets/models/` — vehicles and props (GLB, glTF or FBX). Vehicles are matched by file name,
     e.g. `fiat-uno.glb` → Uno, `kombi.fbx` → Kombi, `cg160.glb` → CG 160.
   - `assets/characters/` — Mixamo characters (FBX with skin).
   - `assets/animations/` — Mixamo animations exported *without skin*, named after the action
     (`drunk_walk.fbx`, `walking.fbx`, `waving.fbx`, `dancing.fbx`, `juggling.fbx`,
     `signal.fbx`, `jump.fbx`, `sitting.fbx`, `idle.fbx`...).
   - Optional: `<file>.credits.json` next to a model with `{ "author", "url", "license" }`.
2. Run `npm run assets`. The pipeline converts FBX (needs `npm i -D fbx2gltf`), deduplicates,
   welds, resamples animations, resizes textures (KTX2 when `toktx` is installed, WebP otherwise),
   compresses geometry with meshopt, writes a simplified `.lod1.glb`, and lists everything in
   `public/assets/manifest.json`. It also prints which models and animations are still missing.
3. At runtime, nodes named like `badge`, `logo` or `emblem` are hidden, models are scaled to the
   vehicle's physics size, Mixamo clips are shared across all characters on the same rig and
   tinted per NPC, and vehicles load lazily when a race starts.

Every asset and its license is listed in [CREDITS.md](CREDITS.md) and in the in-game Credits menu.

## Tests

```bash
npm test                                   # headless physics checks (acceleration, potholes)
node tests/e2e/smoke.mjs                   # browser smoke test (needs Playwright + a running dev server)
node tests/e2e/finish.mjs [--mobile]       # pothole damage, results screen, replay, records
node tests/e2e/tour.mjs br319              # screenshots in front of every obstacle type of a route
```

Set `CHROME=/path/to/chrome` if Playwright's bundled browser isn't installed.

## Project structure

```
src/
  main.js              app shell: renderer, settings, mode switching, main loop
  data/                vehicles, AI drivers, routes, UI strings, jokes, credits
  world/               terrain math, layout, track meshes, props, NPCs, obstacles, weather
  vehicle/             Rapier ray-cast vehicle, models and damage, AI drivers
  game/                race rules, cameras, replay recorder
  fx/ gfx/ audio/      particles, textures and post-processing, synthesized audio
  ui/                  HUD, menus, 3D showroom
scripts/optimize-assets.mjs   asset pipeline
scripts/make-facades.py       house fronts and walls, built from the facade photos
scripts/make-crops.py         crop textures, built from the plant photos
GAME_DESIGN.md                research, rules, stats, routes and obstacles
```

## Tech

Three.js (rendering), Rapier (physics, ray-cast vehicle suspension), Vite (build), Web Audio (all
sound), plain DOM/CSS for the UI.

Rendering, scaled by the quality preset: physically based sky (Rayleigh/Mie scattering) with
image-based lighting generated from it; wet asphalt with a procedural micro-relief normal map,
puddles that go mirror-flat in the rain and light streaks reflected on the road at night; street
lamps with light shafts; instanced wind-animated grass; HDR head and tail lights; and a
post-processing chain of depth-based camera motion blur, GTAO ambient occlusion, bloom, filmic
tone mapping, a film grade (contrast, vignette, grain) and SMAA.

This is satire. No real brands, people or potholes were harmed.

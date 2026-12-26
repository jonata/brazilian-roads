// What stands along the city avenue, and where: pure numbers, shared by the builder (avenue.js),
// the street lamps (lights.js), the physics (groundPhysics.js) and the tests.
import { mulberry32 } from './terrain.js';

export const KERB = 7.05;        // distance from the centreline to the kerb stone
export const WALK = 10.5;        // cars can climb the sidewalk up to here; trees and kiosks come after
export const FACADE = 13.4;      // the building fronts
export const LAMP_STEP = 26;

// Lamps on alternate sides, most of them old sodium, one in five already changed for LED.
export function avenueLamps(terrain) {
  const out = [];
  for (let z = 20, i = 0; z < terrain.end - 10; z += LAMP_STEP, i++) out.push({ z, side: i % 2 ? 1 : -1, led: (i * 7) % 5 === 0 });
  return out;
}

// Footbridges and road signs stand half way between two lamps.
const between = z => 20 + LAMP_STEP * (Math.round((z - 33) / LAMP_STEP) + 0.5);

export function planAvenue(terrain) {
  const rnd = mulberry32(terrain.route.length * 17 + 5), blocks = [], back = [];
  for (const side of [-1, 1]) {
    let z = terrain.start - 40, left = 5 + Math.floor(rnd() * 4), last = -1;
    while (z < terrain.end + 50) {
      if (left-- <= 0) { z += 8.5; left = 5 + Math.floor(rnd() * 5); } // a side street
      const w = 8 + 4 * Math.floor(rnd() * 3), r = rnd();
      // mostly two to four storeys, with an apartment tower now and then
      const floors = r < 0.62 ? 1 + Math.floor(rnd() * 3) : r < 0.9 ? 4 + Math.floor(rnd() * 3) : 8 + Math.floor(rnd() * 4);
      let style = floors > 6 ? Math.floor(rnd() * 2) : Math.floor(rnd() * 5);
      if (style === last) style = (style + 1) % (floors > 6 ? 2 : 5);
      last = style;
      blocks.push({ side, z0: z, z1: z + w, u: FACADE, depth: 11, floors, style, seed: Math.floor(rnd() * 1e6) });
      z += w;
    }
    // a second row behind, seen over the roofs and at the end of the side streets
    for (z = terrain.start - 40; z < terrain.end + 50;) {
      const w = 12 + 4 * Math.floor(rnd() * 3);
      if (rnd() < 0.86) back.push({ side, z0: z, z1: z + w, u: 31 + rnd() * 5, depth: 12, floors: 4 + Math.floor(rnd() * rnd() * 13), style: Math.floor(rnd() * 5), seed: Math.floor(rnd() * 1e6), back: true });
      z += w + rnd() * 3;
    }
  }
  return {
    blocks, back,
    bridges: [0.2, 0.6, 0.86].map(k => between(terrain.length * k)),
    gantries: [0.08, 0.42].map(k => between(terrain.length * k)),
  };
}

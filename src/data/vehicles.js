// Stats are 0–10, except the Uno, which breaks the scale on purpose.
// shape drives the procedural model; a GLB in assets/models/<id>.glb replaces it.
// grip (motorcycles): the right handlebar grip on the imported model, body space [x, y, z] in metres.
// foot: where the right ankle rests. stand: the model's lowered stand, [z from, z to, below y], removed.
// seat (cars): where the driver's hips are on the imported model, body space [x, z]; the height comes
// from the roof, less a third number where the roof is thick or the windows are low. seats: for a model that ships with an empty cab, true (front pair) or 'all' (rear bench
// and parcel shelf too).
// plate: number plate text, and how high it hangs at the back and, on cars, at the front (metres above
// ground; [height, metres to the left] when it is off centre). lamps: where the lamps are, [metres from the middle, above ground], when the model's
// materials do not name them and the usual spot misses.
export const VEHICLES = [
  {
    id: 'uno', name: 'Fiat Uno com escada', short: 'Uno', kind: 'car', seat: [0.34, -0.12], plate: ['UNO-1994', 0.6, 0.42], shape: 'uno',
    color: 0xe8e4da, durability: 99, suspension: 7, handling: 6, speed: 6, clearance: 7,
    repairBase: 1800, mass: 900, legendary: true,
    tag: { pt: 'Uno com escada é imortal.', en: 'An Uno with a ladder is immortal.' },
  },
  { id: 'gol', name: 'VW Gol', short: 'Gol', kind: 'car', lamps: { front: [0.47, 0.58] }, seat: [0.34, -0.1], plate: ['GOL-7171', 0.47, 0.45], shape: 'hatch', color: 0xc0262d,
    durability: 5, suspension: 5, handling: 6, speed: 7, clearance: 5, repairBase: 9000, mass: 950,
    tag: { pt: 'O carro mais vendido do país (de segunda mão).', en: "The country's best seller (second hand)." } },
  { id: 'golrebaixado', name: 'Gol rebaixado', short: 'Gol rebaixado', kind: 'car', lamps: { front: [0.47, 0.58] }, seat: [0.34, -0.1], plate: ['BXO-0001', 0.47, 0.45], shape: 'hatch', lowered: true,
    color: 0x111111, durability: 4, suspension: 2, handling: 7, speed: 7, clearance: 1, repairBase: 12000, mass: 950,
    tag: { pt: 'Raspa até em faixa de pedestre.', en: 'Scrapes even on zebra crossings.' } },
  { id: 'fusca', name: 'Fusca', short: 'Fusca', kind: 'car', lamps: { rear: [0.5, 0.63] }, seat: [0.3, -0.1, 0.06], plate: ['FUS-1968', 0.71, 0.4], shape: 'beetle', color: 0x3d7fc4,
    durability: 6, suspension: 6, handling: 4, speed: 3, clearance: 7, repairBase: 6000, mass: 820,
    tag: { pt: 'Motor a ar. Barulho de liquidificador.', en: 'Air-cooled. Sounds like a blender.' } },
  { id: 'celta', name: 'Chevrolet Celta', short: 'Celta', kind: 'car', lamps: { front: [0.48, 0.55], rear: [0.63, 0.88] }, seat: [0.36, -0.05], plate: ['CEL-2006', 0.42, 0.4], shape: 'hatch', color: 0x9aa3ad,
    durability: 4, suspension: 4, handling: 6, speed: 6, clearance: 5, repairBase: 8000, mass: 900,
    tag: { pt: 'Lataria de papel alumínio premium.', en: 'Premium tin-foil body.' } },
  { id: 'palio', name: 'Fiat Palio', short: 'Palio', kind: 'car', lamps: { front: [0.48, 0.55], rear: [0.63, 0.88] }, seat: [0.36, -0.05], plate: ['PAL-1997', 0.42, 0.4], shape: 'hatch', color: 0x2e8b57,
    durability: 5, suspension: 5, handling: 5, speed: 6, clearance: 5, repairBase: 8500, mass: 950,
    tag: { pt: 'Primo do Uno, mas sem a escada.', en: 'Cousin of the Uno, minus the ladder.' } },
  { id: 'kombi', name: 'VW Kombi', short: 'Kombi', kind: 'car', seat: [0.42, 1.0, 0.2], plate: ['KMB-1962', 0.69, 0.46], seats: true, shape: 'van', color: 0xf2f2f2, color2: 0x2b9b8e,
    durability: 6, suspension: 4, handling: 2, speed: 3, clearance: 6, repairBase: 15000, mass: 1200,
    tag: { pt: 'Faz curva por fé.', en: 'Turns by faith alone.' } },
  { id: 'hb20', name: 'Hyundai HB20', short: 'HB20', kind: 'car', seat: [0.36, 0.05], plate: ['APP4H20', 0.48, 0.38], shape: 'hatch', color: 0x1f4fa0,
    durability: 5, suspension: 5, handling: 7, speed: 7, clearance: 4, repairBase: 16000, mass: 1050,
    tag: { pt: 'Carro de aplicativo oficial.', en: 'Official ride-hailing car.' } },
  { id: 'onix', name: 'Chevrolet Onix', short: 'Onix', kind: 'car', seat: [0.36, 0.05], plate: ['APP5E99', 0.5, 0.45], shape: 'sedan', color: 0x7a1020,
    durability: 5, suspension: 5, handling: 7, speed: 8, clearance: 4, repairBase: 18000, mass: 1100,
    tag: { pt: 'Também de aplicativo, mas com porta-malas.', en: 'Also ride-hailing, with a trunk.' } },
  { id: 'hilux', name: 'Toyota Hilux', short: 'Hilux', kind: 'car', lamps: { front: [0.59, 0.94], rear: [0.75, 0.89] }, seat: [0.4, 0.35], plate: ['AGR-0800', 0.55, 0.58], seats: true, shape: 'pickup', color: 0x5b5f63,
    durability: 8, suspension: 9, handling: 4, speed: 7, clearance: 10, repairBase: 35000, mass: 1900,
    unlock: 3, tag: { pt: 'Desbloqueia com 3 rotas terminadas.', en: 'Unlocks after 3 routes.' } },
  { id: 'ka', name: 'Ford Ka', short: 'Ka', kind: 'car', seat: [0.34, -0.05], plate: ['FKA-1999', 0.47, 0.47], seats: 'all', shape: 'hatch', small: true, color: 0xf0b323,
    durability: 4, suspension: 4, handling: 7, speed: 6, clearance: 4, repairBase: 9500, mass: 880,
    tag: { pt: 'Saiu de linha, mas não da estrada.', en: 'Discontinued, but still on the road.' } },
  { id: 'cg160', name: 'Honda CG 160', short: 'CG 160', kind: 'moto', plate: ['CGE-0160', 0.6], shape: 'moto', color: 0xc8102e, grip: [0.3, 0.5, 0.1], foot: [0.21, -0.14, -0.06], stand: [-0.34, -0.03, -0.34],
    durability: 2, suspension: 6, handling: 9, speed: 6, clearance: 7, repairBase: 3000, mass: 260,
    tag: { pt: 'Ferramenta oficial do motoboy.', en: 'Official courier tool.' } },
  { id: 'biz', name: 'Honda Biz', short: 'Biz', kind: 'moto', plate: ['BIZ-2005', [0.445, 0.05]], lamps: { front: [0.15, 1.19], rear: [0.04, 0.66] }, shape: 'scooter', color: 0xff7aa8, grip: [0.25, 0.5, 0.32], foot: [0.15, -0.02, 0.1], stand: [0.02, 0.34, -0.2],
    durability: 1, suspension: 4, handling: 9, speed: 3, clearance: 6, repairBase: 2000, mass: 200,
    tag: { pt: 'Leva pão, criança e botijão.', en: 'Carries bread, kids and a gas tank.' } },
  { id: 'fazer', name: 'Yamaha Fazer', short: 'Fazer', kind: 'moto', plate: ['FZR-0250', 0.6], shape: 'moto', sport: true, color: 0x1d3f8f, grip: [0.3, 0.5, 0.1], foot: [0.21, -0.14, -0.06], stand: [-0.34, -0.03, -0.34],
    durability: 2, suspension: 6, handling: 10, speed: 9, clearance: 6, repairBase: 5000, mass: 280,
    tag: { pt: 'Rápida até o primeiro buraco.', en: 'Fast until the first pothole.' } },
];

export const AI_DRIVERS = [
  { name: 'Vô Ademir', vehicle: 'fusca', look: 'ademir', caution: 0.95, aggression: 0.2, skill: 0.75,
    line: { pt: 'Devagar se vai ao longe.', en: 'Slow and steady.' } },
  { name: 'Wesley Motoboy', vehicle: 'cg160', caution: 0.15, aggression: 1.0, skill: 0.7,
    line: { pt: 'Tô atrasado, chefe!', en: "I'm late, boss!" } },
  { name: 'Rafinha do Rebaixado', vehicle: 'golrebaixado', look: 'rafinha', caution: 0.35, aggression: 0.6, skill: 0.5,
    line: { pt: 'Ó o grave!', en: 'Feel the bass!' } },
  { name: 'Dona Cida da Kombi', vehicle: 'kombi', look: 'cida', caution: 0.6, aggression: 0.4, skill: 0.4,
    line: { pt: 'Tem lugar pra mais um!', en: 'Room for one more!' } },
  { name: 'Seu Jorge da Hilux', vehicle: 'hilux', look: 'jorge', caution: 0.3, aggression: 0.7, skill: 0.65,
    line: { pt: 'Buraco? Que buraco?', en: 'Pothole? What pothole?' } },
];

export function getVehicle(id) {
  return VEHICLES.find(v => v.id === id) || VEHICLES[0];
}

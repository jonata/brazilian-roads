// Writes a tiny GLB (a box named like a vehicle, with a "badge" node) to exercise the asset pipeline.
import { Document, NodeIO } from '@gltf-transform/core';
const doc = new Document();
const buf = doc.createBuffer();
const P = [-1,-0.5,-2, 1,-0.5,-2, 1,0.5,-2, -1,0.5,-2, -1,-0.5,2, 1,-0.5,2, 1,0.5,2, -1,0.5,2];
const I = [0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,3,2,6,3,6,7,1,5,6,1,6,2,0,3,7,0,7,4];
const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf);
const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(I)).setBuffer(buf);
const mat = doc.createMaterial('paint').setBaseColorFactor([0.9, 0.9, 0.85, 1]);
const mesh = doc.createMesh('body').addPrimitive(doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx).setMaterial(mat));
const body = doc.createNode('body').setMesh(mesh);
const badge = doc.createNode('Fiat_badge_logo').setMesh(mesh).setScale([0.05, 0.05, 0.01]).setTranslation([0, 0, 2.05]);
doc.createScene('car').addChild(body).addChild(badge);
await new NodeIO().write(process.argv[2], doc);

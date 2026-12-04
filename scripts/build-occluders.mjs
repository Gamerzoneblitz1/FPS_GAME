// build-occluders.mjs — erzeugt maps/<id>.occluders.json aus den GLB-Karten.
// Aufruf: npm run build:occluders
//
// Die Tabelle enthält Wandboxen, dünne Boden-/Deckenboxen und exakte Slope-Dreiecke
// (keine vier Außengrenzen). Format v2 trägt Quellhash und Generatorversion.
// server.js lädt sie beim Start/Kartenwechsel; das Spiel selbst parst keine GLB.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildOccluderBoxes, contentHash, FORMAT_VERSION, GENERATOR_VERSION } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
let built = 0;
for (const entry of manifest.maps || []) {
    if (!entry || entry.type !== 'glb' || !entry.file || !String(entry.file).endsWith('.glb')) continue;
    const outFile = path.join(ROOT, 'maps', entry.id + '.occluders.json');
    const t0 = Date.now();
    const data = buildOccluderBoxes(path.join(ROOT, entry.file), entry);
    const boxes = data.boxes.map(b => b.map(v => Math.round(v * 1000) / 1000));
    const payload = {
        formatVersion: FORMAT_VERSION,
        generatorVersion: GENERATOR_VERSION,
        sourceHash: data.sourceHash,
        map: entry.id,
        source: entry.file,
        scale: entry.scale || 1,
        voxel: Math.round(data.voxel * 1000) / 1000,
        wallSlope: data.wallSlope,
        stepHeight: data.stepHeight,
        floorSlope: data.floorSlope,
        floorThickness: data.floorThickness,
        floorVoxel: data.floorVoxel,
        wallCount: data.wallCount,
        floorCount: data.floorCount,
        slopeCount: data.slopeCount,
        size: data.size.map(v => Math.round(v * 1000) / 1000),
        bounds: {
            min: data.bounds.min.map(v => Math.round(v * 1000) / 1000),
            max: data.bounds.max.map(v => Math.round(v * 1000) / 1000)
        },
        count: boxes.length,
        boxes,
        slopes: data.slopes.map(s => s.map(v => Math.round(v * 1000) / 1000))
    };
    payload.contentHash = contentHash(payload);
    fs.writeFileSync(outFile, JSON.stringify(payload));
    built++;
    console.log(`${entry.id}: ${data.wallCount} Wandboxen + ${data.floorCount} Flächenboxen + ${data.slopeCount} Slope-Dreiecke (${boxes.length} Boxen gesamt), ${Math.round(fs.statSync(outFile).size / 1024)} KB, ${Date.now() - t0} ms -> ${path.relative(ROOT, outFile)}`);
}
if (!built) {
    console.error('Keine GLB-Karten in maps/index.json gefunden.');
    process.exitCode = 1;
}

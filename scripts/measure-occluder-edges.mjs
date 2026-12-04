// measure-occluder-edges.mjs — Diagnose der horizontalen Flächen-Occluder.
// Aufruf: node scripts/measure-occluder-edges.mjs
//
// Die Tabellen enthalten seit Format v3 exakte Boden-/Decken-Dreiecke statt
// eines 0,5-m-XZ-Rasters. Dieses Skript prüft für jede Karte:
// - ob die Tabelle frisch zur GLB ist (Quellhash),
// - ob jedes Flächen-Dreieck von einer senkrechten Sichtlinie durch seinen
//   Schwerpunkt geschnitten wird und die Sichtlinie blockiert,
// - ob die historischen Raster-Fehlpunkte und eine breite Stichprobe alter
//   Flächenboxen jetzt frei sind.
// Es schreibt JSON und beendet sich bei einer Abweichung mit Exit-Code 1.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadTable, losBlocked, segmentFloorTriangleT, sourceHash } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));

// Diese Punkte lagen in leeren Zellen der früheren 0,5-m-Flächenboxen.
// Der Regressionstest in test/occluders.test.mjs verwendet dieselben Fälle.
const historicalFalseBlocks = {
    italy: [{ x: -51.226333, z: 9.702667, top: 20.75, torso: 20.15 }],
    'mirage-cs2': [{ x: -77.515667, z: -31.137667, top: 6.95, torso: 6.35 }]
};
// Stichprobe aus den alten 0,5-m-Flächenboxen: Die Punkte lagen in einer alten Box,
// die exakte Tabelle hat dort aber kein Dreieck. Die Testsuite prüft dieselben Punkte.
const rasterFalseBlocks = {
    italy: [
        [-24.893, -39.714, 4.65, 3.55], [19.857, -11.214, 4.65, 3.55],
        [52.607, -70.714, 9.45, 8.35], [50.857, -76.214, 10.15, 9.05],
        [36.857, 24.786, 9.25, 8.15], [-19.643, -101.214, 9.75, 8.65],
        [-3.643, -93.214, 9.75, 8.65], [-3.643, -92.214, 9.75, 8.65],
        [-3.643, -84.714, 9.75, 8.65], [-3.393, -83.714, 9.75, 8.65],
        [-3.643, -119.214, 19.75, 18.65], [-0.643, -119.214, 19.75, 18.65]
    ],
    'mirage-cs2': [
        [-77.349, -30.971, 7.45, 6.35], [-77.349, -34.471, 7.65, 6.55],
        [46.651, 46.529, 7.65, 6.55], [-77.349, -36.471, 7.75, 6.65],
        [14.901, 32.529, 7.85, 6.75], [21.651, 0.029, 7.85, 6.75],
        [21.651, 1.529, 7.85, 6.75], [-77.349, -77.471, 8.65, 7.55],
        [-77.349, -81.471, 8.55, 7.45], [-40.599, 1.029, 8.55, 7.45],
        [-77.349, -85.971, 8.45, 7.35], [-77.349, -69.971, 8.45, 7.35]
    ]
};

const results = [];
let failed = false;
for (const entry of manifest.maps || []) {
    if (!entry || entry.type !== 'glb') continue;
    const glbPath = path.join(ROOT, entry.file);
    const tablePath = path.join(ROOT, 'maps', entry.id + '.occluders.json');
    const table = loadTable(tablePath, entry.id, sourceHash(glbPath, entry));
    if (!table) {
        console.error(`${entry.id}: keine gültige, zur GLB passende Occluder-Tabelle`);
        failed = true;
        continue;
    }

    let centroidHits = 0;
    let centroidBlocked = 0;
    let firstFailure = null;
    for (let j = 0; j < table.floorCount; j++) {
        const o = j * 9;
        const x = (table.floors[o] + table.floors[o + 3] + table.floors[o + 6]) / 3;
        const y = (table.floors[o + 1] + table.floors[o + 4] + table.floors[o + 7]) / 3;
        const z = (table.floors[o + 2] + table.floors[o + 5] + table.floors[o + 8]) / 3;
        const from = y + 1, to = y - 1;
        if (segmentFloorTriangleT(table, j, x, from, z, x, to, z) < 0) {
            if (!firstFailure) firstFailure = { kind: 'miss', triangle: j, x, y, z };
            continue;
        }
        centroidHits++;
        if (losBlocked(table, x, from, z, x, to, z, 0, -1, 0, 0.2, table.count + j)) centroidBlocked++;
        else if (!firstFailure) firstFailure = { kind: 'open', triangle: j, x, y, z };
    }

    const historical = (historicalFalseBlocks[entry.id] || []).map((p) => {
        const blocked = losBlocked(table, p.x, p.torso, p.z, p.x, p.top, p.z, 0, -1, 0, 0.2, -1);
        if (blocked) failed = true;
        return { ...p, blocked };
    });
    const raster = (rasterFalseBlocks[entry.id] || []).map(([x, z, from, to]) => {
        const blocked = losBlocked(table, x, from, z, x, to, z, 0, -1, 0, 0.2, -1);
        if (blocked) failed = true;
        return { x, z, from, to, blocked };
    });
    if (centroidHits !== table.floorCount || centroidBlocked !== table.floorCount) failed = true;

    results.push({
        map: entry.id,
        source: {
            glb: entry.file,
            table: 'maps/' + entry.id + '.occluders.json',
            wallCount: table.wallCount,
            floorCount: table.floorCount,
            slopeCount: table.slopeCount
        },
        floors: {
            centroidHits,
            centroidBlocked,
            firstFailure
        },
        historicalFalseBlocks: historical,
        rasterFalseBlocks: raster
    });
}

console.log(JSON.stringify(results, null, 2));
if (failed) process.exitCode = 1;

// bench-occluders.mjs — Regression-Gate für den Worst-Case-Scan von losBlocked.
// Aufruf: npm run bench:occluders
//
// Gemessen wird eine Sichtlinie oberhalb der Kartenbox: Sie trifft keinen Occluder, läuft aber
// durch die komplette Boxliste. Der Flächen-Exact-Scan nutzt einen senkrechten Strahl durch
// eine reine Flächentabelle ohne Broad-Phase, damit alle Dreiecke den echten Schnittpfad
// durchlaufen. Der Slope-Scan prüft ohne globale Abkürzung alle Slope-AABBs; der echte
// Slope-Trefferpfad wird separat in der Server-E2E-Suite an echten Rampen beider Karten geprüft.
//
// Damit einzelne Scheduling-Spikes auf CI-Runnern das Gate nicht flakig machen, werden
// standardmäßig drei Runden gemessen und der Median der Runden-p95-Werte geprüft. Eine echte
// Regression erhöht alle Runden; ein einzelner Ausreißer kippt das Gate nicht.
// Overrides: BENCH_ROUNDS, BENCH_ITERATIONS, BENCH_MAX_P95_MS, BENCH_FLOOR_EXACT_MAX_P95_MS,
// BENCH_SLOPE_MAX_P95_MS, BENCH_SLOPE_EXACT_MAX_P95_MS.
// Default-Budgets (Median-p95, ca. 2–8x Reserve gegenüber den lokalen Messwerten):
// Italy 0,30 ms, Mirage-CS2 0,75 ms; Flächen-Exact-Scan Italy 1,00 ms, Mirage-CS2 4,00 ms;
// Slope-Scan Italy 0,60 ms, Mirage-CS2 1,20 ms;
// Slope-Exact-Scan (alle Dreiecke) Italy 0,50 ms, Mirage-CS2 4,00 ms.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const { loadTable, losBlocked, sourceHash } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUNDS = Math.max(1, Math.floor(Number(process.env.BENCH_ROUNDS) || 3));
const ITERATIONS = Math.max(100, Math.floor(Number(process.env.BENCH_ITERATIONS) || 1200));
const WARMUP = Math.min(200, Math.floor(ITERATIONS / 5));
const P95_BUDGET_MS = { 'italy': 0.30, 'mirage-cs2': 0.75, 'foundry': 0.30, 'terminal': 0.30 };
const FLOOR_EXACT_P95_BUDGET_MS = { 'italy': 1.00, 'mirage-cs2': 4.00, 'foundry': 1.00, 'terminal': 1.00 };
const SLOPE_P95_BUDGET_MS = { 'italy': 0.60, 'mirage-cs2': 1.20, 'foundry': 0.60, 'terminal': 0.60 };
const SLOPE_EXACT_P95_BUDGET_MS = { 'italy': 0.50, 'mirage-cs2': 4.00, 'foundry': 0.50, 'terminal': 0.50 };
const DEFAULT_P95_MS = 1;
const GLOBAL_MAX_P95_MS = Number(process.env.BENCH_MAX_P95_MS);
const GLOBAL_FLOOR_EXACT_MAX_P95_MS = Number(process.env.BENCH_FLOOR_EXACT_MAX_P95_MS);
const GLOBAL_SLOPE_MAX_P95_MS = Number(process.env.BENCH_SLOPE_MAX_P95_MS);
const GLOBAL_SLOPE_EXACT_MAX_P95_MS = Number(process.env.BENCH_SLOPE_EXACT_MAX_P95_MS);
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));

function percentile(sorted, p) {
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}
function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

let sink = 0;
function benchRay(table, ax, ay, az, bx, by, bz) {
    for (let i = 0; i < WARMUP; i++) sink += losBlocked(table, ax, ay, az, bx, by, bz, 0, 0, 0, 0.2, -1) ? 1 : 0;
    const rounds = [];
    for (let r = 0; r < ROUNDS; r++) {
        const samples = new Array(ITERATIONS);
        for (let i = 0; i < ITERATIONS; i++) {
            const t0 = performance.now();
            sink += losBlocked(table, ax, ay, az, bx, by, bz, 0, 0, 0, 0.2, -1) ? 1 : 0;
            samples[i] = performance.now() - t0;
        }
        samples.sort((p, q) => p - q);
        rounds.push(samples);
    }
    const allSamples = rounds.flat();
    allSamples.sort((p, q) => p - q);
    const roundP95 = rounds.map(s => percentile(s, 95));
    return {
        p50: percentile(allSamples, 50),
        p95: median(roundP95),
        p99: percentile(allSamples, 99),
        max: allSamples[allSamples.length - 1],
        mean: allSamples.reduce((a, v) => a + v, 0) / allSamples.length,
        roundP95
    };
}
function format(name, stats, budget) {
    return `${name}: p50 ${stats.p50.toFixed(3)} ms, p95 ${stats.p95.toFixed(3)} ms ` +
        `(Runden ${stats.roundP95.map(v => v.toFixed(3)).join(', ')}), ` +
        `p99 ${stats.p99.toFixed(3)} ms, max ${stats.max.toFixed(3)} ms, mean ${stats.mean.toFixed(3)} ms, ` +
        `Gate ${stats.p95 <= budget ? 'OK' : 'FAIL'} (Median-p95 <= ${budget} ms)`;
}

console.log(`Occluder-Benchmark: ${ROUNDS} Runden x ${ITERATIONS} Iterationen, Gate: Median-p95 <= Kartenbudget`);
let failed = false;
for (const entry of manifest.maps || []) {
    if (!entry || entry.type !== 'glb') continue;
    const maxP95Ms = Math.max(0.01, GLOBAL_MAX_P95_MS || P95_BUDGET_MS[entry.id] || DEFAULT_P95_MS);
    const tablePath = path.join(ROOT, 'maps', entry.id + '.occluders.json');
    // Auch die Tabellenfrische prüfen: Ein reiner Performance-Scan würde eine
    // Tabelle mit veraltetem Quellhash sonst grün durchwinken.
    const expectedHash = sourceHash(path.join(ROOT, entry.file), entry);
    const table = loadTable(tablePath, entry.id, expectedHash);
    if (!table) {
        console.error(`${entry.id}: keine gültige oder zur GLB passende Occluder-Tabelle`);
        failed = true;
        continue;
    }
    const b = table.bounds;
    // Oberhalb der Kartenbox: keine Box wird getroffen, aber jede Box wird geprüft.
    const ax = b.min[0] - 5, ay = b.max[1] + 5, az = b.min[2] - 5;
    const bx = b.max[0] + 5, by = b.max[1] + 5, bz = b.max[2] + 5;
    const primary = benchRay(table, ax, ay, az, bx, by, bz);
    if (primary.p95 > maxP95Ms) failed = true;
    console.log(
        `${entry.id}: ${table.count} Wandboxen + ${table.floorCount} Flächen-Dreiecke + ${table.slopeCount} Slope-Dreiecke, ` +
        format('Box-Scan', primary, maxP95Ms)
    );

    // Senkrechter Strahl durch eine reine Flächentabelle ohne Broad-Phase: Alle
    // Flächen-Dreiecke laufen durch den echten Schnittpfad (det/u/v/t), nicht nur durch
    // die Broad-Phase. Der Strahl liegt außerhalb aller Flächen und trifft keinen Occluder.
    if (table.floorCount) {
        const floorBudget = Math.max(0.01, GLOBAL_FLOOR_EXACT_MAX_P95_MS || FLOOR_EXACT_P95_BUDGET_MS[entry.id] || DEFAULT_P95_MS);
        const floorTable = {
            ...table,
            count: 0,
            wallCount: 0,
            boxes: new Float64Array(0),
            floorBounds: null,
            floorWorld: null,
            slopeCount: 0,
            slopes: new Float64Array(0),
            slopeBounds: null,
            slopeWorld: null
        };
        const fx = b.min[0] - 5, fz = b.min[2] - 5;
        const floor = benchRay(floorTable, fx, b.max[1] + 5, fz, fx, b.min[1] - 5, fz);
        if (floor.p95 > floorBudget) failed = true;
        console.log(`  ↳ ${format('Flächen-Exact-Scan (senkrecht, alle Dreiecke)', floor, floorBudget)}`);
    }

    // Derselbe Strahl ohne globale Slope-Bounds: Er durchläuft alle Slope-AABBs und deren
    // Broad-Phase, trifft aber weiterhin keinen Occluder. Das ist der Slope-Scan-Stresstest.
    if (table.slopeCount) {
        const slopeBudget = Math.max(0.01, GLOBAL_SLOPE_MAX_P95_MS || SLOPE_P95_BUDGET_MS[entry.id] || DEFAULT_P95_MS);
        const slopeTable = { ...table, slopeWorld: null };
        const slope = benchRay(slopeTable, ax, ay, az, bx, by, bz);
        if (slope.p95 > slopeBudget) failed = true;
        console.log(`  ↳ ${format('Slope-Scan ohne globale Abkürzung', slope, slopeBudget)}`);

        // Härtester Pfad: keine AABB-Abkürzung; jedes Slope-Dreieck wird exakt geprüft.
        const exactBudget = Math.max(0.01, GLOBAL_SLOPE_EXACT_MAX_P95_MS || SLOPE_EXACT_P95_BUDGET_MS[entry.id] || DEFAULT_P95_MS);
        const exactTable = { ...table, slopeWorld: null, slopeBounds: null };
        const exact = benchRay(exactTable, ax, ay, az, bx, by, bz);
        if (exact.p95 > exactBudget) failed = true;
        console.log(`  ↳ ${format('Slope-Exact-Scan (alle Dreiecke)', exact, exactBudget)}`);
    }
}
if (sink !== 0) {
    console.error('Benchmark-Strahl traf unerwartet einen Occluder; der Scan ist kein reiner Worst-Case-Scan mehr.');
    failed = true;
}
if (failed) {
    console.error('Benchmark-Gate verfehlt (Median-p95 über dem Kartenbudget oder ungültige Tabelle/Geometrie).');
    process.exitCode = 1;
}

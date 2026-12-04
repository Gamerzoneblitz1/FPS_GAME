// measure-occluder-edges.mjs — reine Diagnose, keine Generator-/Serveränderung.
//
// Misst für die 0,5-m-Flächenboxen:
// 1. Wie viel der Boxfläche von echten horizontalen GLB-Dreiecken bedeckt ist
//    (Stichprobenraster je Box, inklusive Randpunkten).
// 2. Wie viele vertikale HE-Sichtlinien durch überdeckte Boxbereiche laufen,
//    obwohl die echte Dreiecksgeometrie dort keine Fläche hat.
//
// Ausführen: node scripts/measure-occluder-edges.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { loadTable, losBlocked, segmentBoxT } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRID_CELL = 2.0;                 // XZ-Zellen für schnelle Dreiecksabfragen
const AREA_N = 6;                     // 6x6 Flächenmittelpunkte je Box (flächengewichtet)
const EDGE_N = 6;                     // Randpunkte je Kante, Ecken inklusive

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function matMul(a, b) {
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
}
function nodeMatrix(n) {
    if (Array.isArray(n.matrix)) return n.matrix.slice();
    const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
    const [x, y, z, w] = q, [sx, sy, sz] = s;
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    return [
        (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
        2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
        2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
        t[0], t[1], t[2], 1
    ];
}
function scaledMatrix(scale, rotationY, world) {
    const r = (rotationY || 0) * Math.PI / 180;
    const c = Math.cos(r), s = Math.sin(r);
    const rot = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
    const sc = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1];
    return matMul(sc, matMul(rot, world));
}
function readGlb(file) {
    const b = fs.readFileSync(file);
    if (b.length < 12 || b.readUInt32LE(0) !== 0x46546C67) throw new Error('keine GLB-Datei: ' + file);
    const len = Math.min(b.length, b.readUInt32LE(8));
    let off = 12, json = null, bin = null;
    while (off + 8 <= len) {
        const cl = b.readUInt32LE(off), ct = b.readUInt32LE(off + 4);
        if (ct === 0x4E4F534A) json = JSON.parse(b.subarray(off + 8, off + 8 + cl).toString('utf8'));
        else if (ct === 0x004E4942) bin = b.subarray(off + 8, off + 8 + cl);
        off += 8 + cl;
    }
    if (!json) throw new Error('GLB ohne JSON-Chunk: ' + file);
    return { json, bin };
}
function readAccessor(json, bin, index) {
    const a = json.accessors && json.accessors[index];
    if (!a) throw new Error('Accessor fehlt: ' + index);
    const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const csize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    if (!ncomp || !csize) throw new Error('Unbekannter Accessor-Typ');
    if (a.bufferView === undefined) throw new Error('Accessor ohne bufferView');
    const bv = json.bufferViews[a.bufferView];
    const stride = bv.byteStride || ncomp * csize;
    const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const out = new Float64Array(a.count * ncomp);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < ncomp; c++) {
        const o = base + k * stride + c * csize;
        let v;
        switch (a.componentType) {
            case 5126: v = dv.getFloat32(o, true); break;
            case 5125: v = dv.getUint32(o, true); break;
            case 5123: v = dv.getUint16(o, true); break;
            case 5122: v = dv.getInt16(o, true); break;
            case 5121: v = dv.getUint8(o); break;
            case 5120: v = dv.getInt8(o); break;
            default: throw new Error('componentType ' + a.componentType);
        }
        out[k * ncomp + c] = v;
    }
    return out;
}
function collectPrimitives(json, bin) {
    const items = [];
    const scene = json.scenes && json.scenes[json.scene || 0];
    if (!scene || !Array.isArray(scene.nodes)) throw new Error('GLB ohne Szene');
    const walk = (nodeIndex, parent) => {
        const n = json.nodes && json.nodes[nodeIndex];
        if (!n) return;
        const world = matMul(parent, nodeMatrix(n));
        if (n.mesh !== undefined) {
            const mesh = json.meshes && json.meshes[n.mesh];
            if (mesh) for (const p of mesh.primitives || []) {
                if ((p.mode === undefined ? 4 : p.mode) !== 4) continue;
                if (!p.attributes || p.attributes.POSITION === undefined) continue;
                items.push({
                    pos: readAccessor(json, bin, p.attributes.POSITION),
                    idx: p.indices !== undefined ? readAccessor(json, bin, p.indices) : null,
                    world
                });
            }
        }
        for (const child of n.children || []) walk(child, world);
    };
    for (const root of scene.nodes) walk(root, IDENT);
    return items;
}
function transformItems(items, entry) {
    const scale = Number(entry.scale) || 1;
    const rotY = Number(entry.rotationY) || 0;
    for (const it of items) {
        it.n = it.pos.length / 3;
        it.t = it.idx ? it.idx.length : it.n;
        it.m = scaledMatrix(scale, rotY, it.world);
        it.wp = new Float64Array(it.n * 3);
        const m = it.m;
        for (let i = 0; i < it.n; i++) {
            const x = it.pos[i * 3], y = it.pos[i * 3 + 1], z = it.pos[i * 3 + 2];
            it.wp[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
            it.wp[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            it.wp[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
    }
    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (const it of items) for (let i = 0; i < it.n; i++) {
        const x = it.wp[i * 3], y = it.wp[i * 3 + 1], z = it.wp[i * 3 + 2];
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (z < minz) minz = z; if (z > maxz) maxz = z;
    }
    const off = Array.isArray(entry.offset) ? entry.offset : [0, 0, 0];
    const ox = Number(off[0]) || 0, oy = Number(off[1]) || 0, oz = Number(off[2]) || 0;
    const autoCenter = entry.autoCenter !== false;
    const cx = autoCenter ? (minx + maxx) / 2 : 0;
    const cz = autoCenter ? (minz + maxz) / 2 : 0;
    const dy = autoCenter ? -miny : 0;
    for (const it of items) for (let i = 0; i < it.n; i++) {
        it.wp[i * 3] += ox - cx;
        it.wp[i * 3 + 1] += oy + dy;
        it.wp[i * 3 + 2] += oz - cz;
    }
}
function triangleData(items) {
    const tris = [];
    for (const it of items) {
        for (let i = 0; i + 2 < it.t; i += 3) {
            const ia = it.idx ? it.idx[i] : i, ib = it.idx ? it.idx[i + 1] : i + 1, ic = it.idx ? it.idx[i + 2] : i + 2;
            const ax = it.wp[ia * 3], ay = it.wp[ia * 3 + 1], az = it.wp[ia * 3 + 2];
            const bx = it.wp[ib * 3], by = it.wp[ib * 3 + 1], bz = it.wp[ib * 3 + 2];
            const cx = it.wp[ic * 3], cy = it.wp[ic * 3 + 1], cz = it.wp[ic * 3 + 2];
            const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
            const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
            const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
            const len = Math.hypot(nx, ny, nz);
            if (len < 1e-9) continue;
            tris.push({
                ax, ay, az, bx, by, bz, cx, cy, cz,
                nx, ny, nz, len,
                horizontal: Math.abs(ny) / len >= 0.98,
                minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
                minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
                minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy)
            });
        }
    }
    return tris;
}
function gridKey(ix, iz) { return ix + ',' + iz; }
function buildTriangleGrid(tris) {
    const grid = new Map();
    for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        const ix0 = Math.floor(t.minX / GRID_CELL), ix1 = Math.floor(t.maxX / GRID_CELL);
        const iz0 = Math.floor(t.minZ / GRID_CELL), iz1 = Math.floor(t.maxZ / GRID_CELL);
        for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
            const k = gridKey(ix, iz);
            let list = grid.get(k);
            if (!list) { list = []; grid.set(k, list); }
            list.push(i);
        }
    }
    return grid;
}
function candidates(grid, x, z) {
    return grid.get(gridKey(Math.floor(x / GRID_CELL), Math.floor(z / GRID_CELL))) || [];
}
function pointInTri2D(px, pz, t) {
    const d1 = (px - t.bx) * (t.az - t.bz) - (t.ax - t.bx) * (pz - t.bz);
    const d2 = (px - t.cx) * (t.bz - t.cz) - (t.bx - t.cx) * (pz - t.cz);
    const d3 = (px - t.ax) * (t.cz - t.az) - (t.cx - t.ax) * (pz - t.az);
    const hasNeg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
    const hasPos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
    return !(hasNeg && hasPos);
}
function triYAt(px, pz, t) {
    const x1 = t.ax, z1 = t.az, x2 = t.bx, z2 = t.bz, x3 = t.cx, z3 = t.cz;
    const den = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
    if (Math.abs(den) < 1e-12) return null;
    const a = ((z2 - z3) * (px - x3) + (x3 - x2) * (pz - z3)) / den;
    const b = ((z3 - z1) * (px - x3) + (x1 - x3) * (pz - z3)) / den;
    const c = 1 - a - b;
    return a * t.ay + b * t.by + c * t.cy;
}
// Möller–Trumbore für echte 3D-Dreiecke. Wichtig für vertikale Wände, deren
// XZ-Projektion punktförmig ist und von triYAt() nicht erfasst würde.
function segmentTriangleT(ax, ay, az, bx, by, bz, t) {
    const e1x = t.bx - t.ax, e1y = t.by - t.ay, e1z = t.bz - t.az;
    const e2x = t.cx - t.ax, e2y = t.cy - t.ay, e2z = t.cz - t.az;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return -1;
    const inv = 1 / det;
    const tx = ax - t.ax, ty = ay - t.ay, tz = az - t.az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-9 || u > 1 + 1e-9) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -1e-9 || u + v > 1 + 1e-9) return -1;
    const hit = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return hit >= -1e-9 && hit <= 1 + 1e-9 ? hit : -1;
}
function exactBlocked(grid, tris, x, z, y0, y1) {
    const ay = y0, by = y1;
    for (const i of candidates(grid, x, z)) {
        const t = tris[i];
        if (x < t.minX - 1e-9 || x > t.maxX + 1e-9 || z < t.minZ - 1e-9 || z > t.maxZ + 1e-9) continue;
        if (segmentTriangleT(x, ay, z, x, by, z, t) >= 0) return true;
    }
    return false;
}
// Für die 0,5-m-Flächenboxen zählt die horizontale Grundfläche: Liegt der
// XZ-Punkt in irgendeinem horizontalen Dreieck, ist die Box an dieser Stelle
// geometrisch getragen. Die Y-Schicht wird hier bewusst nicht als Kante gewertet.
function horizontalFootprintCovered(grid, tris, x, z) {
    for (const i of candidates(grid, x, z)) {
        const t = tris[i];
        if (!t.horizontal) continue;
        if (x < t.minX - 1e-9 || x > t.maxX + 1e-9 || z < t.minZ - 1e-9 || z > t.maxZ + 1e-9) continue;
        if (pointInTri2D(x, z, t)) return true;
    }
    return false;
}

// 3D-Stützung: horizontale Fläche muss zusätzlich in der Y-Schicht der Box liegen.
function horizontalSurfaceYs(grid, tris, x, z) {
    const ys = [];
    for (const i of candidates(grid, x, z)) {
        const t = tris[i];
        if (!t.horizontal) continue;
        if (x < t.minX - 1e-9 || x > t.maxX + 1e-9 || z < t.minZ - 1e-9 || z > t.maxZ + 1e-9) continue;
        if (!pointInTri2D(x, z, t)) continue;
        const y = triYAt(x, z, t);
        if (y !== null) ys.push(y);
    }
    return ys;
}
function horizontalSurfaceInBox(grid, tris, x, z, y0, y1) {
    for (const y of horizontalSurfaceYs(grid, tris, x, z)) {
        if (y >= y0 - 0.011 && y <= y1 + 0.011) return true;
    }
    return false;
}
function edgePointHasDrop(grid, tris, x, z, y0, y1) {
    const ys = horizontalSurfaceYs(grid, tris, x, z);
    if (!ys.length) return true;                    // offene Kante / Ledge
    const same = ys.some(y => y >= y0 - 0.11 && y <= y1 + 0.11);
    if (same) return false;                          // gleiche Fläche setzt sich fort: interne Naht
    return ys.some(y => y < y0 - 0.11);             // niedrigere Fläche: Stufe/Ledge
}

function makeEdgePoints(x0, z0, x1, z1) {
    const pts = new Map();
    const add = (x, z, ox, oz) => {
        const key = x.toFixed(6) + ',' + z.toFixed(6);
        if (!pts.has(key)) pts.set(key, { x, z, edge: true, ox, oz });
    };
    for (let s = 0; s < EDGE_N; s++) {
        const u = s / (EDGE_N - 1);
        add(x0 + (x1 - x0) * u, z0, 0, -1);
        add(x0 + (x1 - x0) * u, z1, 0, 1);
        if (s > 0 && s < EDGE_N - 1) {
            add(x0, z0 + (z1 - z0) * u, -1, 0);
            add(x1, z0 + (z1 - z0) * u, 1, 0);
        }
    }
    return [...pts.values()];
}

// Kleiner Fixture-Test: fängt Fehler in Footprint, Grid und 3D-Segmentschnitt ab.
function selfTest() {
    const tri = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
        const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        const len = Math.hypot(nx, ny, nz);
        return {
            ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, len,
            horizontal: Math.abs(ny) / len >= 0.98,
            minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
            minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
            minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy)
        };
    };
    const floor = tri(0, 0, 0, 1, 0, 0, 0, 0, 1);
    const grid = buildTriangleGrid([floor]);
    assert.equal(horizontalFootprintCovered(grid, [floor], 0.2, 0.2), true);
    assert.equal(horizontalFootprintCovered(grid, [floor], 1.2, 0.2), false);
    assert.equal(exactBlocked(grid, [floor], 0.2, 0.2, -1, 1), true);
    assert.equal(exactBlocked(grid, [floor], 1.2, 0.2, -1, 1), false);
    // Bekannter Overhang: 1-m²-Boden, Punkt außerhalb des Dreiecks.
    assert.equal(horizontalFootprintCovered(grid, [floor], 0.25, 0.25), true);
    assert.equal(horizontalFootprintCovered(grid, [floor], 1.25, 0.75), false);
    // Ledge: außerhalb der Bodenfläche liegt keine gleiche Fläche; innen schon.
    assert.equal(edgePointHasDrop(grid, [floor], 0.25, 0.25, -0.05, 0.05), false);
    assert.equal(edgePointHasDrop(grid, [floor], 1.2, 0.5, -0.05, 0.05), true);
    // 1-m²-Boden unter einer 2-m²-Box: 9 von 36 Flächenmittelpunkten sind gedeckt.
    const square = [
        tri(0, 0, 0, 1, 0, 0, 1, 0, 1),
        tri(0, 0, 0, 1, 0, 1, 0, 0, 1)
    ];
    const squareGrid = buildTriangleGrid(square);
    let coveredCenters = 0;
    for (let sx = 0; sx < AREA_N; sx++) for (let sz = 0; sz < AREA_N; sz++) {
        const x = (sx + 0.5) / AREA_N * 2, z = (sz + 0.5) / AREA_N * 2;
        if (horizontalFootprintCovered(squareGrid, square, x, z)) coveredCenters++;
    }
    assert.equal(coveredCenters, 9);
    assert.equal(makeEdgePoints(0, 0, 2, 2).length, 20);
    const wall = tri(0, 0, 0, 0, 1, 0, 0, 0, 1);
    assert.ok(segmentTriangleT(-1, 0.5, 0.25, 1, 0.5, 0.25, wall) >= 0);
    assert.equal(segmentTriangleT(0.5, 0.5, 0.25, 1, 0.5, 0.25, wall), -1);
}
selfTest();

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
const results = [];
for (const entry of manifest.maps || []) {
    if (!entry || entry.type !== 'glb') continue;
    const table = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
    if (!table) throw new Error('Keine gültige Tabelle für ' + entry.id);
    const { json, bin } = readGlb(path.join(ROOT, entry.file));
    const items = collectPrimitives(json, bin);
    transformItems(items, entry);
    const tris = triangleData(items);
    const grid = buildTriangleGrid(tris);

    let floorBoxes = 0, footprintBoxes = 0, areaFootprintBoxes = 0, area3dBoxes = 0;
    let edgeFootprintBoxes = 0, edge3dBoxes = 0, ledgeBoxes = 0;
    let areaSamples = 0, areaFootprintUncovered = 0, area3dUncovered = 0, area3dLayerMismatch = 0;
    let edgeSamples = 0, edgeFootprintUncovered = 0, edge3dUncovered = 0, edge3dLayerMismatch = 0;
    let ledgeSamples = 0, ledgeFootprintUncovered = 0, seamSamples = 0, seamFootprintUncovered = 0;
    let boxArea = 0, estimatedFootprintArea = 0, estimated3dArea = 0;
    let raySamples = 0, exactBlockedRays = 0, falseBlockedRays = 0;
    let falseBlockedLedgeRays = 0, falseBlockedSeamRays = 0, falseBlockedInteriorRays = 0;
    let falseBlockedBySampledBox = 0, actualBlockedRays = 0, actualFalseBlockedRays = 0;

    for (let i = table.wallCount; i < table.count; i++) {
        floorBoxes++;
        const x0 = table.boxes[i * 6], y0 = table.boxes[i * 6 + 1], z0 = table.boxes[i * 6 + 2];
        const x1 = table.boxes[i * 6 + 3], y1 = table.boxes[i * 6 + 4], z1 = table.boxes[i * 6 + 5];
        const area = Math.max(0, x1 - x0) * Math.max(0, z1 - z0);
        boxArea += area;

        // Flächengewichtet: Mittelpunkte gleich großer Zellen, keine Randübergewichtung.
        const areaPts = [];
        for (let sx = 0; sx < AREA_N; sx++) for (let sz = 0; sz < AREA_N; sz++) {
            const x = x0 + (x1 - x0) * (sx + 0.5) / AREA_N;
            const z = z0 + (z1 - z0) * (sz + 0.5) / AREA_N;
            const covered = horizontalFootprintCovered(grid, tris, x, z);
            const supported3d = horizontalSurfaceInBox(grid, tris, x, z, y0, y1);
            areaPts.push({ x, z, edge: false, covered, supported3d });
            areaSamples++;
            if (!covered) areaFootprintUncovered++;
            if (!supported3d) area3dUncovered++;
            if (covered && !supported3d) area3dLayerMismatch++;
        }

        // Rand separat: Außenprobe 0,1 m hinter der Boxkante unterscheidet
        // eine echte Stufe/Ledge von einer internen Naht zwischen zwei Boxen.
        const edgePts = makeEdgePoints(x0, z0, x1, z1).map(p => {
            const covered = horizontalFootprintCovered(grid, tris, p.x, p.z);
            const supported3d = horizontalSurfaceInBox(grid, tris, p.x, p.z, y0, y1);
            const probeX = p.x + p.ox * 0.1, probeZ = p.z + p.oz * 0.1;
            const ledge = edgePointHasDrop(grid, tris, probeX, probeZ, y0, y1);
            return { ...p, covered, supported3d, ledge };
        });
        for (const p of edgePts) {
            edgeSamples++;
            if (!p.covered) edgeFootprintUncovered++;
            if (!p.supported3d) edge3dUncovered++;
            if (p.covered && !p.supported3d) edge3dLayerMismatch++;
            if (p.ledge) {
                ledgeSamples++;
                if (!p.covered) ledgeFootprintUncovered++;
            } else {
                seamSamples++;
                if (!p.covered) seamFootprintUncovered++;
            }
        }

        const uncoveredArea = areaPts.filter(p => !p.covered);
        const uncoveredEdge = edgePts.filter(p => !p.covered);
        const uncovered = uncoveredArea.concat(uncoveredEdge);
        if (uncovered.length) footprintBoxes++;
        if (uncoveredArea.length) areaFootprintBoxes++;
        if (areaPts.some(p => !p.supported3d)) area3dBoxes++;
        if (uncoveredEdge.length) edgeFootprintBoxes++;
        if (edgePts.some(p => !p.supported3d)) edge3dBoxes++;
        if (edgePts.some(p => p.ledge && !p.covered)) ledgeBoxes++;
        estimatedFootprintArea += area * (uncoveredArea.length / areaPts.length);
        estimated3dArea += area * (areaPts.filter(p => !p.supported3d).length / areaPts.length);

        // Uniformer Sweep: jeder überdeckte Flächen- und Randpunkt wird getestet.
        // HE-nahe Parameter: Explosion an der Boxoberkante, Opfer-Torso 0,5 m
        // unter der Unterkante, Wurfrichtung nach unten, Detonationsbox als hitBox.
        const rayPoints = uncoveredEdge.concat(uncoveredArea);
        for (const s of rayPoints) {
            raySamples++;
            const atY = y1, torsoY = y0 - 0.5;
            if (exactBlocked(grid, tris, s.x, s.z, torsoY, atY)) { exactBlockedRays++; continue; }
            actualBlockedRays++;
            if (losBlocked(table, s.x, torsoY, s.z, s.x, atY, s.z, 0, -1, 0, 0.2, i)) {
                actualFalseBlockedRays++;
                falseBlockedRays++;
                if (s.ledge) falseBlockedLedgeRays++; else if (s.edge) falseBlockedSeamRays++; else falseBlockedInteriorRays++;
                if (segmentBoxT(table, i, s.x, torsoY, s.z, s.x, atY, s.z) >= 0) falseBlockedBySampledBox++;
            }
        }
    }

    const tablePath = path.join(ROOT, 'maps', entry.id + '.occluders.json');
    const glbPath = path.join(ROOT, entry.file);
    const hash = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    results.push({
        map: entry.id,
        name: entry.name || entry.id,
        source: {
            glb: entry.file,
            glbSha256: hash(glbPath),
            table: 'maps/' + entry.id + '.occluders.json',
            tableSha256: hash(tablePath),
            wallCount: table.wallCount,
            floorCount: table.floorCount
        },
        triangles: tris.length,
        floorBoxes,
        method: {
            areaSamplesPerBox: AREA_N * AREA_N,
            edgeSamplesPerBox: 4 * EDGE_N - 4,
            edgeProbeM: 0.1,
            support3dToleranceM: 0.011,
            raySamplesPerBox: 'all uncovered area and edge samples',
            footprint: 'horizontal triangle XZ footprint, any Y',
            support3d: 'horizontal triangle plane within box Y range',
            exactRay: 'Möller–Trumbore against all triangles, torso→explosion',
            rayDefinition: 'explosion at box top, torso 0.5 m below box bottom, dir=(0,-1,0), hitBox=box'
        },
        coverage: {
            boxAreaM2: +boxArea.toFixed(1),
            footprint: {
                areaSamples,
                areaUncovered: areaFootprintUncovered,
                areaUncoveredPct: +(100 * areaFootprintUncovered / areaSamples).toFixed(2),
                edgeSamples,
                edgeUncovered: edgeFootprintUncovered,
                edgeUncoveredPct: +(100 * edgeFootprintUncovered / edgeSamples).toFixed(2),
                boxesWithAnyOverlap: footprintBoxes,
                boxesWithAnyOverlapPct: +(100 * footprintBoxes / floorBoxes).toFixed(2),
                areaBoxesWithOverlap: areaFootprintBoxes,
                edgeBoxesWithOverlap: edgeFootprintBoxes,
                estimatedOverlapAreaM2: +estimatedFootprintArea.toFixed(1),
                estimatedOverlapAreaPct: +(100 * estimatedFootprintArea / boxArea).toFixed(2)
            },
            support3d: {
                areaUnsupported: area3dUncovered,
                areaUnsupportedPct: +(100 * area3dUncovered / areaSamples).toFixed(2),
                edgeUnsupported: edge3dUncovered,
                edgeUnsupportedPct: +(100 * edge3dUncovered / edgeSamples).toFixed(2),
                areaLayerMismatch: area3dLayerMismatch,
                areaLayerMismatchPct: areaSamples - areaFootprintUncovered
                    ? +(100 * area3dLayerMismatch / (areaSamples - areaFootprintUncovered)).toFixed(2) : 0,
                edgeLayerMismatch: edge3dLayerMismatch,
                edgeLayerMismatchPct: edgeSamples - edgeFootprintUncovered
                    ? +(100 * edge3dLayerMismatch / (edgeSamples - edgeFootprintUncovered)).toFixed(2) : 0,
                boxesWithAnyUnsupported: area3dBoxes,
                boxesWithAnyUnsupportedPct: +(100 * area3dBoxes / floorBoxes).toFixed(2),
                edgeBoxesWithUnsupported: edge3dBoxes,
                estimatedUnsupportedAreaM2: +estimated3dArea.toFixed(1),
                estimatedUnsupportedAreaPct: +(100 * estimated3dArea / boxArea).toFixed(2)
            },
            ledges: {
                edgeSamples: ledgeSamples,
                footprintUncovered: ledgeFootprintUncovered,
                footprintUncoveredPct: ledgeSamples ? +(100 * ledgeFootprintUncovered / ledgeSamples).toFixed(2) : 0,
                boxesWithFootprintOverlap: ledgeBoxes
            },
            seams: {
                edgeSamples: seamSamples,
                footprintUncovered: seamFootprintUncovered,
                footprintUncoveredPct: seamSamples ? +(100 * seamFootprintUncovered / seamSamples).toFixed(2) : 0
            }
        },
        heRays: {
            sampledUncoveredRays: raySamples,
            exactBlocked: exactBlockedRays,
            falseBlockedSampled: falseBlockedRays,
            falseBlockedSampledPct: raySamples ? +(100 * falseBlockedRays / raySamples).toFixed(2) : 0,
            falseBlockedLedge: falseBlockedLedgeRays,
            falseBlockedSeam: falseBlockedSeamRays,
            falseBlockedInterior: falseBlockedInteriorRays,
            falseBlockedBySampledBox,
            actualNadeParams: {
                sampled: raySamples,
                sampledExactClear: actualBlockedRays,
                falseBlocked: actualFalseBlockedRays,
                falseBlockedPct: actualBlockedRays ? +(100 * actualFalseBlockedRays / actualBlockedRays).toFixed(2) : 0,
                falseBlockedPctOfAll: raySamples ? +(100 * actualFalseBlockedRays / raySamples).toFixed(2) : 0,
                note: 'explosion at box top, torso 0.5 m below box bottom, dir=(0,-1,0), hitBox=box'
            }
        }
    });
}

console.log(JSON.stringify(results, null, 2));

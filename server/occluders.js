'use strict';
// occluders.js — serverseitige Occluder für den gemeinsamen Granaten-Impact (HE, Blitz, Rauch).
// Die Impact-/Bounds-Geometrie ist für alle drei identisch; nur die Wirkung ist typabhängig.
// Für den HE-Schaden prüft losBlocked zusätzlich die Sichtlinie vom Explosionspunkt zum Opfer.
//
// Die Tabelle enthält Wandboxen (0,5-m-Voxel, steile Dreiecke) sowie exakte
// Boden-/Decken- und Slope-Dreiecke (horizontale Flächen bzw. Rampen/schräge
// Decken). Alle werden aus derselben .glb gebaut wie die Client-Kollision in
// js/glbmap.js (gleiche Skalierung/Zentrierung). Exakte Flächen-Dreiecke statt
// eines 0,5-m-Rasters verhindern, dass leere Zellen als Boden blockieren.
// Der Client fügt danach noch vier unsichtbare Außengrenzen hinzu; die gehören NICHT hierher.
//
// Erzeugung (einmalig, nicht im laufenden Spiel): scripts/build-occluders.mjs
// Laufzeit: server.js lädt nur noch maps/<id>.occluders.json über loadTable().

const fs = require('fs');
const crypto = require('crypto');

const FORMAT_VERSION = 3;
const GENERATOR_VERSION = 'occluders-3';

/**
 * Einzige Normalisierung der Parameter, die Boxen, Slope-Dreiecke und den
 * Quellhash bestimmen. Generator und Server müssen dieselbe Funktion nutzen.
 */
function normalizeOccluderConfig(entry = {}) {
    const offset = Array.isArray(entry.offset) ? entry.offset : [0, 0, 0];
    return {
        scale: Number(entry.scale) || 1,
        rotationY: Number(entry.rotationY) || 0,
        offset: [Number(offset[0]) || 0, Number(offset[1]) || 0, Number(offset[2]) || 0],
        autoCenter: entry.autoCenter !== false,
        voxel: Math.max(0.25, Number(entry.voxel) || 0.5),
        wallSlope: Number(entry.wallSlope) || 0.7,
        stepHeight: entry.stepHeight === undefined ? 0.5 : Number(entry.stepHeight),
        floorSlope: Math.max(0, Math.min(1, Number(entry.floorSlope) || 0.98))
    };
}

/**
 * Hash der Geometrie-Eingabe: GLB-Bytes plus alle Parameter, die die erzeugten
 * Boxen/Dreiecke verändern. Generator und Server benutzen exakt dieselbe
 * Funktion; eine veraltete Tabelle fällt damit fail-closed auf.
 */
function sourceHash(file, entry = {}) {
    const config = normalizeOccluderConfig(entry);
    const h = crypto.createHash('sha256');
    h.update(fs.readFileSync(file));
    h.update('\0');
    h.update(JSON.stringify(config));
    return h.digest('hex');
}

/**
 * Hash des Tabelleninhalts. Der Quellhash beweist nur, aus welcher GLB/Konfiguration
 * die Tabelle stammt; dieser Hash verhindert, dass eine kopierte oder abgeschnittene
 * Tabelle mit unverändertem Quellhash still weniger Occluder lädt.
 */
function contentHash(raw) {
    const h = crypto.createHash('sha256');
    h.update(JSON.stringify({
        formatVersion: raw.formatVersion,
        generatorVersion: raw.generatorVersion,
        sourceHash: raw.sourceHash,
        map: raw.map,
        source: raw.source,
        scale: raw.scale,
        voxel: raw.voxel,
        wallSlope: raw.wallSlope,
        stepHeight: raw.stepHeight,
        floorSlope: raw.floorSlope,
        wallCount: raw.wallCount,
        floorCount: raw.floorCount,
        slopeCount: raw.slopeCount,
        count: raw.count,
        size: raw.size ?? null,
        bounds: raw.bounds ?? null,
        boxes: raw.boxes,
        floors: raw.floors,
        slopes: raw.slopes
    }));
    return h.digest('hex');
}

// ---------- kleine Matrizen (column-major wie glTF/three.js) ----------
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

// ---------- GLB lesen ----------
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
    if ((json.extensionsRequired || []).includes('KHR_draco_mesh_compression')) throw new Error('Draco-GLB wird nicht unterstützt: ' + file);
    return { json, bin };
}

function readAccessor(json, bin, index) {
    const a = json.accessors && json.accessors[index];
    if (!a) throw new Error('Accessor fehlt: ' + index);
    if (a.sparse) throw new Error('Sparse-Accessor wird nicht unterstützt');
    const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const csize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    if (!ncomp || !csize) throw new Error('Unbekannter Accessor-Typ: ' + a.type + '/' + a.componentType);
    if (a.bufferView === undefined) throw new Error('Accessor ohne bufferView');
    const bv = json.bufferViews[a.bufferView];
    if (!bv) throw new Error('bufferView fehlt');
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
                if ((p.mode === undefined ? 4 : p.mode) !== 4) continue;   // nur Dreiecke
                if (!p.attributes || p.attributes.POSITION === undefined) continue;
                if (p.extensions && p.extensions.KHR_draco_mesh_compression) throw new Error('Draco-Primitive wird nicht unterstützt');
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

// ---------- Boxen bauen (Port von js/glbmap.js buildColliders) ----------
function transformItems(items, entry) {
    const scale = Number(entry.scale) || 1;
    const rotY = Number(entry.rotationY) || 0;
    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (const it of items) {
        it.n = it.pos.length / 3;
        it.t = it.idx ? it.idx.length : it.n;
        it.m = scaledMatrix(scale, rotY, it.world);
        it.wp = new Float64Array(it.n * 3);
        const m = it.m;
        for (let i = 0; i < it.n; i++) {
            const x = it.pos[i * 3], y = it.pos[i * 3 + 1], z = it.pos[i * 3 + 2];
            const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
            const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
            const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
            it.wp[i * 3] = wx; it.wp[i * 3 + 1] = wy; it.wp[i * 3 + 2] = wz;
            if (wx < minx) minx = wx; if (wx > maxx) maxx = wx;
            if (wy < miny) miny = wy; if (wy > maxy) maxy = wy;
            if (wz < minz) minz = wz; if (wz > maxz) maxz = wz;
        }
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
    return { size: [maxx - minx, maxy - miny, maxz - minz] };
}

function mergeVoxels(voxels, ox, oy, oz, size, DX, DY) {
    // 1) Läufe entlang X, 2) Läufe entlang Z zu Platten, 3) Platten entlang Y zu Boxen
    const rows = new Map();
    for (const k of voxels) {
        const ix = k % DX, rest = (k - ix) / DX, iy = rest % DY, iz = (rest - iy) / DY;
        const rk = iy + ',' + iz;
        let r = rows.get(rk);
        if (!r) { r = []; rows.set(rk, r); }
        r.push(ix);
    }
    const slabsByY = new Map();
    for (const [rk, xs] of rows) {
        const [iy, iz] = rk.split(',').map(Number);
        xs.sort((p, q) => p - q);
        let x0 = xs[0], prev = xs[0];
        const flush = (x1) => {
            let ym = slabsByY.get(iy);
            if (!ym) { ym = new Map(); slabsByY.set(iy, ym); }
            const key = x0 + ',' + x1;
            let list = ym.get(key);
            if (!list) { list = []; ym.set(key, list); }
            list.push(iz);
        };
        for (let i = 1; i < xs.length; i++) { if (xs[i] !== prev + 1) { flush(prev); x0 = xs[i]; } prev = xs[i]; }
        flush(prev);
    }
    const rectsByY = new Map();
    for (const [iy, ym] of slabsByY) {
        const rects = [];
        for (const [key, zs] of ym) {
            const [x0, x1] = key.split(',').map(Number);
            zs.sort((p, q) => p - q);
            let z0 = zs[0], prev = zs[0];
            for (let i = 1; i <= zs.length; i++) {
                if (i === zs.length || zs[i] !== prev + 1) { rects.push({ x0, x1, z0, z1: prev }); if (i < zs.length) z0 = zs[i]; }
                if (i < zs.length) prev = zs[i];
            }
        }
        rectsByY.set(iy, rects);
    }
    const boxes = [];
    const open = new Map();
    const ys = [...rectsByY.keys()].sort((p, q) => p - q);
    const pad = 0.03;
    const emit = (key, o) => {
        const [x0, x1, z0, z1] = key.split(',').map(Number);
        boxes.push([
            ox + x0 * size - pad, oy + o.y0 * size, oz + z0 * size - pad,
            ox + (x1 + 1) * size + pad, oy + (o.y1 + 1) * size, oz + (z1 + 1) * size + pad
        ]);
    };
    let prevY = null;
    for (const iy of ys) {
        const keysNow = new Set();
        for (const r of rectsByY.get(iy)) {
            const key = r.x0 + ',' + r.x1 + ',' + r.z0 + ',' + r.z1;
            keysNow.add(key);
            const o = open.get(key);
            if (o && prevY === iy - 1) o.y1 = iy; else { if (o) emit(key, o); open.set(key, { y0: iy, y1: iy }); }
        }
        for (const [key, o] of open) if (!keysNow.has(key)) { emit(key, o); open.delete(key); }
        prevY = iy;
    }
    for (const [key, o] of open) emit(key, o);
    return boxes;
}

/**
 * Baut die Boxliste aus einer .glb. Ohne options.floors nur Wände; mit floors:true
 * kommen exakte horizontale Boden-/Decken-Dreiecke dazu. options.slopes (öffentlicher
 * Einstieg: buildOccluderBoxes) sammelt zusätzlich Rampen/schräge Decken als Dreiecke.
 */
function buildWallBoxes(file, entry, options = {}) {
    const { json, bin } = readGlb(file);
    const items = collectPrimitives(json, bin);
    const placed = transformItems(items, entry);
    const config = normalizeOccluderConfig(entry);
    const size = config.voxel;
    const wallNy = config.wallSlope;
    const stepH = config.stepHeight;
    const includeFloors = !!(options && options.floors);
    const includeSlopes = !!(options && options.slopes);
    const floorSlope = config.floorSlope;
    let floorTris = null;
    let slopeTris = null;

    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (const it of items) for (let i = 0; i < it.n; i++) {
        const x = it.wp[i * 3], y = it.wp[i * 3 + 1], z = it.wp[i * 3 + 2];
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (z < minz) minz = z; if (z > maxz) maxz = z;
    }
    const bbox = { min: { x: minx, y: miny, z: minz }, max: { x: maxx, y: maxy, z: maxz } };

    let voxelSize = size;
    let boxes;
    for (;;) {
        floorTris = includeFloors ? [] : null;   // bei einem Voxel-Retry nicht doppelt sammeln
        slopeTris = includeSlopes ? [] : null;
        const ox = bbox.min.x - 1, oy = bbox.min.y - 1, oz = bbox.min.z - 1;
        const DX = Math.ceil((bbox.max.x - bbox.min.x + 2) / voxelSize) + 2;
        const DY = Math.ceil((bbox.max.y - bbox.min.y + 2) / voxelSize) + 2;
        const voxels = new Set();
        const step = voxelSize * 0.5;
        for (const it of items) {
            const n = it.t;
            for (let i = 0; i + 2 < n; i += 3) {
                const ia = it.idx ? it.idx[i] : i, ib = it.idx ? it.idx[i + 1] : i + 1, ic = it.idx ? it.idx[i + 2] : i + 2;
                const ax = it.wp[ia * 3], ay = it.wp[ia * 3 + 1], az = it.wp[ia * 3 + 2];
                const bx = it.wp[ib * 3], by = it.wp[ib * 3 + 1], bz = it.wp[ib * 3 + 2];
                const cx = it.wp[ic * 3], cy = it.wp[ic * 3 + 1], cz = it.wp[ic * 3 + 2];
                const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
                const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
                const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
                if (len < 1e-9) continue;
                const longest = Math.max(Math.hypot(e1x, e1y, e1z), Math.hypot(e2x, e2y, e2z),
                    Math.hypot(bx - cx, by - cy, bz - cz));
                // Sehr schmale Splitter (Höhe < 1 mm) haben keine verlässliche Normale, können
                // eine HE-Welle nicht sinnvoll trennen und würden als exaktes Flächen-/Slope-
                // Dreieck nur Rundungsrauschen abbilden.
                const degenerate = len < longest * 1e-3;
                const slopeRatio = Math.abs(ny) / len;
                if (floorTris && slopeRatio >= floorSlope && !degenerate) {
                    floorTris.push([ax, ay, az, bx, by, bz, cx, cy, cz]);
                }
                if (slopeTris && slopeRatio > wallNy && slopeRatio < floorSlope && !degenerate) {
                    slopeTris.push([ax, ay, az, bx, by, bz, cx, cy, cz]);
                }
                if (slopeRatio > wallNy) continue;                         // Boden/Dach/Slope
                if (stepH > 0 && Math.max(ay, by, cy) - Math.min(ay, by, cy) <= stepH) continue;   // Stufe/Kante
                const steps = Math.min(400, Math.max(1, Math.ceil(longest / step)));
                for (let s = 0; s <= steps; s++) for (let t = 0; t <= steps - s; t++) {
                    const fs = s / steps, ft = t / steps;
                    const x = ax + e1x * fs + e2x * ft, y = ay + e1y * fs + e2y * ft, z = az + e1z * fs + e2z * ft;
                    const ix = Math.floor((x - ox) / voxelSize), iy = Math.floor((y - oy) / voxelSize), iz = Math.floor((z - oz) / voxelSize);
                    voxels.add(ix + iy * DX + iz * DX * DY);
                }
            }
        }
        if (voxels.size > 2500000 && voxelSize < 2) { voxelSize *= 1.5; continue; }
        boxes = mergeVoxels(voxels, ox, oy, oz, voxelSize, DX, DY);
        break;
    }
    const wallBoxes = boxes;
    const floors = floorTris || [];
    const slopes = slopeTris || [];
    return {
        boxes: wallBoxes,
        wallBoxes,
        floors,
        slopes,
        count: wallBoxes.length,
        wallCount: wallBoxes.length,
        floorCount: floors.length,
        slopeCount: slopes.length,
        formatVersion: FORMAT_VERSION,
        generatorVersion: GENERATOR_VERSION,
        sourceHash: sourceHash(file, entry),
        size: [placed.size[0], placed.size[1], placed.size[2]],
        // Weltkoordinaten der GLB-Bounding-Box nach Skalierung/Zentrierung. Dient dem Server als
        // Kartenrand: Ziele außerhalb werden abgelehnt (die vier Außengrenzen sind keine Wände).
        bounds: { min: [minx, miny, minz], max: [maxx, maxy, maxz] },
        voxel: voxelSize,
        wallSlope: wallNy,
        stepHeight: stepH,
        floorSlope
    };
}

/** Baut die kombinierte Tabelle aus Wandboxen sowie Flächen- und Slope-Dreiecken. */
function buildOccluderBoxes(file, entry) {
    return buildWallBoxes(file, entry, { floors: true, slopes: true });
}

// ---------- Tabelle laden (nur Laufzeit) ----------
/**
 * Rohdreiecke einer JSON-Tabelle in flache Puffer. Prüft nur die Form der
 * Einträge; Zählwerte, Pufferlängen und Kartenrand prüft isUsableImpactTable.
 */
function parseTriangles(list) {
    if (!Array.isArray(list)) return null;
    const count = list.length;
    const coords = new Float64Array(count * 9);
    const bounds = new Float64Array(count * 6);
    const world = count ? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] : null;
    for (let i = 0; i < count; i++) {
        const s = list[i];
        if (!Array.isArray(s) || s.length !== 9) return null;
        for (let k = 0; k < 9; k++) {
            const v = s[k];
            if (typeof v !== 'number' || !Number.isFinite(v)) return null;
            coords[i * 9 + k] = v;
        }
        for (let k = 0; k < 3; k++) {
            const a = coords[i * 9 + k], b = coords[i * 9 + 3 + k], c = coords[i * 9 + 6 + k];
            const mn = Math.min(a, b, c), mx = Math.max(a, b, c);
            bounds[i * 6 + k] = mn;
            bounds[i * 6 + 3 + k] = mx;
            if (mn < world[k]) world[k] = mn;
            if (mx > world[3 + k]) world[3 + k] = mx;
        }
    }
    return { coords, bounds, world };
}

/** Rohboxen ([minX,minY,minZ,maxX,maxY,maxZ]) in einen flachen Puffer. */
function parseBoxes(list) {
    if (!Array.isArray(list)) return null;
    const boxes = new Float64Array(list.length * 6);
    for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!Array.isArray(b) || b.length !== 6) return null;
        for (let k = 0; k < 6; k++) {
            const v = b[k];
            if (typeof v !== 'number' || !Number.isFinite(v)) return null;
            boxes[i * 6 + k] = v;
        }
        if (boxes[i * 6] > boxes[i * 6 + 3] || boxes[i * 6 + 1] > boxes[i * 6 + 4] || boxes[i * 6 + 2] > boxes[i * 6 + 5]) return null;
    }
    return boxes;
}

/** Kartenrand aus Boxen und Dreiecken ableiten (Tabellen ohne Randangabe, z. B. Test-Fixtures). */
function derivedBounds(boxes, floorData, slopeData) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 5 < boxes.length; i += 6) for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], boxes[i + k]);
        max[k] = Math.max(max[k], boxes[i + 3 + k]);
    }
    for (const data of [floorData, slopeData]) {
        if (!data.world) continue;
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], data.world[k]);
            max[k] = Math.max(max[k], data.world[3 + k]);
        }
    }
    return { min, max };
}

/**
 * Parst die Rohtabelle in genau die Form, die resolveNadeImpact zur Laufzeit
 * prüft. Ob die Geometrie tragfähig ist (Zählwerte, Pufferlängen, Kartenrand),
 * entscheidet ausschließlich isUsableImpactTable – dieselbe Prüfung für Loader
 * und Laufzeit. Hier steht nur, was sich aus dem JSON selbst ergibt.
 */
function parseTableGeometry(raw) {
    const boxes = parseBoxes(raw.boxes);
    if (!boxes) return null;
    const floorData = parseTriangles(raw.floors);
    const slopeData = parseTriangles(raw.slopes);
    if (!floorData || !slopeData) return null;
    let bounds;
    if (raw.bounds === undefined) {
        bounds = derivedBounds(boxes, floorData, slopeData);
    } else {
        if (!raw.bounds || typeof raw.bounds !== 'object') return null;
        // Inhalt (Arrays, Längen, endliche Zahlen, min <= max) prüft isUsableImpactTable.
        bounds = { min: raw.bounds.min, max: raw.bounds.max };
    }
    return {
        count: raw.count, boxes, bounds,
        floorCount: raw.floorCount, floors: floorData.coords,
        floorBounds: floorData.bounds, floorWorld: floorData.world,
        slopeCount: raw.slopeCount, slopes: slopeData.coords,
        slopeBounds: slopeData.bounds, slopeWorld: slopeData.world
    };
}

function loadTable(file, expectedMap, expectedSourceHash = null) {
    try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        // Eine Tabelle ohne (oder mit falschem) Kartennamen ist nicht vertrauenswürdig; sonst könnte
        // eine falsche Datei die Abschirmung einer anderen Karte still ersetzen.
        if (!raw || typeof raw !== 'object') return null;
        if (expectedMap && raw.map !== expectedMap) return null;
        if (raw.map !== undefined && typeof raw.map !== 'string') return null;
        // Alte Tabellen (vor Slope + Quellhash) sind fail-closed: Sie würden Rampen
        // und schräge Decken stillschweigend wieder öffnen.
        if (raw.formatVersion !== FORMAT_VERSION) return null;
        if (raw.generatorVersion !== GENERATOR_VERSION) return null;
        if (typeof raw.sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(raw.sourceHash)) return null;
        if (typeof raw.contentHash !== 'string' || !/^[a-f0-9]{64}$/.test(raw.contentHash)) return null;
        if (expectedSourceHash !== null && expectedSourceHash !== undefined && raw.sourceHash !== expectedSourceHash) return null;
        if (contentHash(raw) !== raw.contentHash) return null;
        // Geometrie in Laufzeitform bringen und mit genau der Prüfung abnehmen, die
        // resolveNadeImpact später benutzt.
        const geometry = parseTableGeometry(raw);
        if (!geometry || !isUsableImpactTable(geometry)) return null;
        // Wandboxen sind die einzigen Boxen; Flächen und Slopes sind exakte Dreiecke.
        if (!Number.isInteger(raw.wallCount) || raw.wallCount !== raw.count) return null;
        const floorSlope = raw.floorSlope;
        if (typeof floorSlope !== 'number' || !Number.isFinite(floorSlope) || floorSlope < 0 || floorSlope > 1) return null;
        return {
            map: raw.map, count: raw.count, boxes: geometry.boxes, size: raw.size || null,
            bounds: geometry.bounds, voxel: raw.voxel || null,
            formatVersion: raw.formatVersion,
            generatorVersion: raw.generatorVersion,
            sourceHash: raw.sourceHash,
            contentHash: raw.contentHash,
            wallCount: raw.wallCount,
            floorCount: raw.floorCount,
            floors: geometry.floors,
            floorBounds: geometry.floorBounds,
            floorWorld: geometry.floorWorld,
            floorSlope,
            slopeCount: raw.slopeCount,
            slopes: geometry.slopes,
            slopeBounds: geometry.slopeBounds,
            slopeWorld: geometry.slopeWorld
        };
    } catch (err) {
        return null;
    }
}

// ---------- Geometrie ----------
/** Eintritts-t eines Segments in Box i (0..1), oder -1. */
function segmentBoxT(table, i, ax, ay, az, bx, by, bz) {
    const t = table.boxes;
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    // Bewusst ohne Array-Allokation: eine HE prüft bis zu 20.000 Boxen pro Opfer.
    for (let k = 0; k < 3; k++) {
        const o = k === 0 ? ax : k === 1 ? ay : az;
        const d = k === 0 ? dx : k === 1 ? dy : dz;
        const mn = t[i * 6 + k], mx = t[i * 6 + 3 + k];
        if (Math.abs(d) < 1e-9) {
            if (o < mn || o > mx) return -1;
        } else {
            let a = (mn - o) / d, b = (mx - o) / d;
            if (a > b) { const tmp = a; a = b; b = tmp; }
            if (a > t0) t0 = a;
            if (b < t1) t1 = b;
            if (t0 > t1) return -1;
        }
    }
    return t0;
}

/** Broad-Phase: Segment gegen die AABB eines Dreiecks. */
function segmentBoundsT(bounds, j, ax, ay, az, bx, by, bz) {
    if (!bounds) return 0;                     // synthetische Testtabelle ohne Bounds
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    for (let k = 0; k < 3; k++) {
        const o = k === 0 ? ax : k === 1 ? ay : az;
        const d = k === 0 ? dx : k === 1 ? dy : dz;
        const mn = bounds[j * 6 + k], mx = bounds[j * 6 + 3 + k];
        if (Math.abs(d) < 1e-9) {
            if (o < mn || o > mx) return -1;
        } else {
            let a = (mn - o) / d, e = (mx - o) / d;
            if (a > e) { const tmp = a; a = e; e = tmp; }
            if (a > t0) t0 = a;
            if (e < t1) t1 = e;
            if (t0 > t1) return -1;
        }
    }
    return t0;
}
function segmentSlopeBoundsT(table, j, ax, ay, az, bx, by, bz) {
    return segmentBoundsT(table.slopeBounds, j, ax, ay, az, bx, by, bz);
}
function segmentFloorBoundsT(table, j, ax, ay, az, bx, by, bz) {
    return segmentBoundsT(table.floorBounds, j, ax, ay, az, bx, by, bz);
}

/** Globaler Bereich einer Dreiecksliste: spart den Scan bei Strahlen außerhalb. */
function segmentTriangleWorldT(b, ax, ay, az, bx, by, bz) {
    if (!b) return 0;
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    for (let k = 0; k < 3; k++) {
        const o = k === 0 ? ax : k === 1 ? ay : az;
        const d = k === 0 ? dx : k === 1 ? dy : dz;
        const mn = b[k], mx = b[3 + k];
        if (Math.abs(d) < 1e-9) {
            if (o < mn || o > mx) return -1;
        } else {
            let a = (mn - o) / d, e = (mx - o) / d;
            if (a > e) { const tmp = a; a = e; e = tmp; }
            if (a > t0) t0 = a;
            if (e < t1) t1 = e;
            if (t0 > t1) return -1;
        }
    }
    return t0;
}
function segmentSlopeWorldT(table, ax, ay, az, bx, by, bz) {
    return segmentTriangleWorldT(table.slopeWorld, ax, ay, az, bx, by, bz);
}
function segmentFloorWorldT(table, ax, ay, az, bx, by, bz) {
    return segmentTriangleWorldT(table.floorWorld, ax, ay, az, bx, by, bz);
}

/** Eintritts-t eines Segments in ein Dreieck einer 9er-Liste (0..1), oder -1. */
function segmentTriangleDataT(tris, j, ax, ay, az, bx, by, bz) {
    if (!tris) return -1;
    const o = j * 9;
    const ax0 = tris[o], ay0 = tris[o + 1], az0 = tris[o + 2];
    const bx0 = tris[o + 3], by0 = tris[o + 4], bz0 = tris[o + 5];
    const cx0 = tris[o + 6], cy0 = tris[o + 7], cz0 = tris[o + 8];
    const e1x = bx0 - ax0, e1y = by0 - ay0, e1z = bz0 - az0;
    const e2x = cx0 - ax0, e2y = cy0 - ay0, e2z = cz0 - az0;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) return -1;
    const inv = 1 / det;
    const tx = ax - ax0, ty = ay - ay0, tz = az - az0;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-9 || u > 1 + 1e-9) return -1;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -1e-9 || u + v > 1 + 1e-9) return -1;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    return t >= -1e-9 && t <= 1 + 1e-9 ? Math.max(0, t) : -1;
}
function segmentTriangleT(table, j, ax, ay, az, bx, by, bz) {
    if (!table || j < 0 || j >= table.slopeCount) return -1;
    return segmentTriangleDataT(table.slopes, j, ax, ay, az, bx, by, bz);
}
function segmentFloorTriangleT(table, j, ax, ay, az, bx, by, bz) {
    if (!table || j < 0 || j >= table.floorCount) return -1;
    return segmentTriangleDataT(table.floors, j, ax, ay, az, bx, by, bz);
}

/** Erster Wandtreffer auf a→b: {t (0..1), index} oder {-1, -1}. */
function firstHitBox(table, ax, ay, az, bx, by, bz) {
    if (!table || (!table.count && !table.floorCount && !table.slopeCount)) return { t: -1, index: -1 };
    let best = Infinity, bestI = -1;
    for (let i = 0; i < table.count; i++) {
        const t = segmentBoxT(table, i, ax, ay, az, bx, by, bz);
        if (t >= 0 && t < best) { best = t; bestI = i; }
    }
    // Flächen- und Slope-Dreiecke folgen als eigene Indexbereiche nach den Wandboxen.
    if (table.floorCount && segmentFloorWorldT(table, ax, ay, az, bx, by, bz) >= 0) {
        for (let j = 0; j < table.floorCount; j++) {
            if (segmentFloorBoundsT(table, j, ax, ay, az, bx, by, bz) < 0) continue;
            const t = segmentFloorTriangleT(table, j, ax, ay, az, bx, by, bz);
            if (t >= 0 && t < best) { best = t; bestI = table.count + j; }
        }
    }
    if (table.slopeCount && segmentSlopeWorldT(table, ax, ay, az, bx, by, bz) >= 0) {
        const base = table.count + (table.floorCount || 0);
        for (let j = 0; j < table.slopeCount; j++) {
            if (segmentSlopeBoundsT(table, j, ax, ay, az, bx, by, bz) < 0) continue;
            const t = segmentTriangleT(table, j, ax, ay, az, bx, by, bz);
            if (t >= 0 && t < best) { best = t; bestI = base + j; }
        }
    }
    return best === Infinity ? { t: -1, index: -1 } : { t: best, index: bestI };
}

/** Erster Wandtreffer auf a→b: t (0..1) oder -1. */
function firstHit(table, ax, ay, az, bx, by, bz) {
    return firstHitBox(table, ax, ay, az, bx, by, bz).t;
}

/** Kappt b am ersten Wandtreffer (Auge→Ziel); index nennt die getroffene Box. */
function clampToFirstHit(table, ax, ay, az, bx, by, bz) {
    const hit = firstHitBox(table, ax, ay, az, bx, by, bz);
    if (hit.t < 0) return { x: bx, y: by, z: bz, t: 1, hit: false, index: -1 };
    const k = Math.max(0.001, Math.min(1, hit.t));
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, z: az + (bz - az) * k, t: k, hit: true, index: hit.index };
}

/** Liegt ein Punkt innerhalb der Kartenbox? Kleine Toleranz für den Client-Hilfsboden (y=-0.015). */
function inMapBounds(bounds, x, y, z, eps = 0.05) {
    if (!bounds) return false;
    return x >= bounds.min[0] - eps && x <= bounds.max[0] + eps
        && y >= bounds.min[1] - eps && y <= bounds.max[1] + eps
        && z >= bounds.min[2] - eps && z <= bounds.max[2] + eps;
}

/** Strenger Punkttest: echte endliche Zahlen, keine Koerzierung. */
function isFinitePoint(p) {
    return !!p && typeof p.x === 'number' && Number.isFinite(p.x)
        && typeof p.y === 'number' && Number.isFinite(p.y)
        && typeof p.z === 'number' && Number.isFinite(p.z);
}

/**
 * Reicht die Tabelle für den gemeinsamen Impact-Pfad? Bewusst streng: Zählwerte,
 * Pufferlängen und der Kartenrand müssen zusammenpassen. Eine unvollständige
 * Tabelle darf niemals als "kein Treffer" durchgehen und den Strahl öffnen.
 * Einzige Prüfung dieser Art: loadTable wendet sie auf die geparste Tabelle an,
 * resolveNadeImpact auf die geladene – Loader und Laufzeit prüfen dasselbe.
 */
function isCoordBuffer(buf) {
    return Array.isArray(buf) || (ArrayBuffer.isView(buf) && !(buf instanceof DataView));
}

/** Puffer muss fehlen dürfen (leerer Zählwert) oder exakt zur Zählung passen. */
function validCoordBuffer(buf, expectedLength, required) {
    if (buf === undefined || buf === null) return !required;
    return isCoordBuffer(buf) && buf.length === expectedLength;
}

function isUsableImpactTable(table) {
    if (!table || typeof table !== 'object') return false;
    const count = table.count;
    if (!Number.isInteger(count) || count < 0) return false;
    // Auch bei Zählwert 0 muss ein vorhandener Puffer leer sein: Sonst könnte versteckte
    // Geometrie im Speicher liegen, die der Zählwert angeblich nicht hat.
    if (!validCoordBuffer(table.boxes, count * 6, count > 0)) return false;
    const floorCount = table.floorCount === undefined ? 0 : table.floorCount;
    if (!Number.isInteger(floorCount) || floorCount < 0) return false;
    if (!validCoordBuffer(table.floors, floorCount * 9, floorCount > 0)) return false;
    const slopeCount = table.slopeCount === undefined ? 0 : table.slopeCount;
    if (!Number.isInteger(slopeCount) || slopeCount < 0) return false;
    if (!validCoordBuffer(table.slopes, slopeCount * 9, slopeCount > 0)) return false;
    if (count + floorCount + slopeCount < 1) return false;
    const b = table.bounds;
    if (!b || !Array.isArray(b.min) || !Array.isArray(b.max) || b.min.length !== 3 || b.max.length !== 3) return false;
    for (let k = 0; k < 3; k++) {
        const mn = b.min[k], mx = b.max[k];
        if (typeof mn !== 'number' || !Number.isFinite(mn)) return false;
        if (typeof mx !== 'number' || !Number.isFinite(mx)) return false;
        if (mn > mx) return false;
    }
    return true;
}

/**
 * Gemeinsamer, strikt fail-closed Impact-/Bounds-Pfad für alle Granaten
 * (HE, Blitz, Rauch). Die Wirkung bleibt typabhängig, die Geometrie nicht:
 * - ohne vollständige Tabelle und Kartenbox: kein Wurf (`occluders`)
 * - nicht endliche Punkte: kein Wurf (`invalid`)
 * - Ziel außerhalb der Kartenbox: kein Wurf (`bounds`)
 * - sonst: Bahn Auge→Ziel am ersten Wand-/Flächen-/Slope-Treffer kappen,
 *   inklusive normalisierter Wurfrichtung und Detonationsindex.
 *
 * @returns {{ok:true,x:number,y:number,z:number,hit:boolean,index:number,dir:{x:number,y:number,z:number}}|{ok:false,reason:'occluders'|'invalid'|'bounds'}}
 */
function resolveNadeImpact(table, eye, target) {
    if (!isUsableImpactTable(table)) return { ok: false, reason: 'occluders' };
    if (!isFinitePoint(eye) || !isFinitePoint(target)) return { ok: false, reason: 'invalid' };
    if (!inMapBounds(table.bounds, target.x, target.y, target.z)) return { ok: false, reason: 'bounds' };
    const c = clampToFirstHit(table, eye.x, eye.y, eye.z, target.x, target.y, target.z);
    const dx = c.x - eye.x, dy = c.y - eye.y, dz = c.z - eye.z;
    const len = Math.hypot(dx, dy, dz);
    if (![c.x, c.y, c.z, c.t, len].every(Number.isFinite) || !(len > 0)) return { ok: false, reason: 'invalid' };
    return {
        ok: true, x: c.x, y: c.y, z: c.z, hit: c.hit, index: c.index,
        dir: { x: dx / len, y: dy / len, z: dz / len }
    };
}

/**
 * Sichtlinie Opfer→Explosion. Ein Treffer direkt am Explosionspunkt (< near)
 * zählt nicht, wenn das Opfer auf der Werferseite liegt (dot(Opfer−Explosion, dir) ≤ 0):
 * Dann ist es die Wand/Fläche, an der die Granate detoniert ist, und blockiert
 * die eigene Seite nicht. Alles andere blockiert.
 */
function losBlocked(table, ax, ay, az, bx, by, bz, dx, dy, dz, near = 0.2, ignoreBox = -1) {
    if (!table || (!table.count && !table.floorCount && !table.slopeCount)) return false;
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 1e-6) return false;
    const side = Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-9
        && ((ax - bx) * dx + (ay - by) * dy + (az - bz) * dz) <= 0;
    // Benachbarte Dreiecke teilen sich an Fugen eine Kante. Detoniert die Granate genau
    // darauf, meldet der erste Treffer nur eines der Dreiecke; die Sichtlinie darf dann nicht
    // am zweiten, flächengleichen Nachbarn hängen bleiben. Das gilt auch am Wand/Boden-Knoten,
    // wenn die Wandbox den Treffer gewinnt. Dafür merken wir uns den Detonationspunkt des
    // ignorierbaren Occluders und überspringen nahe Flächen-/Slope-Treffer am selben Punkt.
    let ignoredPoint = null;
    if (side && ignoreBox >= 0) {
        const floorBase = table.count;
        const slopeBase = floorBase + (table.floorCount || 0);
        let tIgn = -1;
        if (ignoreBox < floorBase) {
            tIgn = segmentBoxT(table, ignoreBox, ax, ay, az, bx, by, bz);
        } else if (ignoreBox >= floorBase && ignoreBox < slopeBase) {
            tIgn = segmentFloorTriangleT(table, ignoreBox - floorBase, ax, ay, az, bx, by, bz);
        } else if (ignoreBox >= slopeBase && ignoreBox < slopeBase + (table.slopeCount || 0)) {
            tIgn = segmentTriangleT(table, ignoreBox - slopeBase, ax, ay, az, bx, by, bz);
        }
        if (tIgn >= 0) ignoredPoint = [
            ax + (bx - ax) * tIgn, ay + (by - ay) * tIgn, az + (bz - az) * tIgn
        ];
    }
    const nearHit = (t) => side && (1 - t) * len <= near;
    const samePoint = (t) => ignoredPoint !== null
        && Math.hypot(ax + (bx - ax) * t - ignoredPoint[0], ay + (by - ay) * t - ignoredPoint[1],
            az + (bz - az) * t - ignoredPoint[2]) <= 1e-4;
    for (let i = 0; i < table.count; i++) {
        const t = segmentBoxT(table, i, ax, ay, az, bx, by, bz);
        if (t < 0) continue;
        // Nur der Occluder, an dem die Granate detoniert ist, wird in Explosionsnähe ignoriert -
        // eine zweite Wand in der Ecke blockiert weiterhin. Flächen am selben Punkt werden
        // weiter unten über ignoredPoint abgedeckt.
        if (i === ignoreBox && nearHit(t)) continue;
        return true;
    }
    if (table.floorCount && segmentFloorWorldT(table, ax, ay, az, bx, by, bz) >= 0) {
        for (let j = 0; j < table.floorCount; j++) {
            if (segmentFloorBoundsT(table, j, ax, ay, az, bx, by, bz) < 0) continue;
            const t = segmentFloorTriangleT(table, j, ax, ay, az, bx, by, bz);
            if (t < 0) continue;
            const index = table.count + j;
            if (index === ignoreBox && nearHit(t)) continue;
            if (nearHit(t) && samePoint(t)) continue;
            return true;
        }
    }
    if (table.slopeCount && segmentSlopeWorldT(table, ax, ay, az, bx, by, bz) >= 0) {
        const base = table.count + (table.floorCount || 0);
        for (let j = 0; j < table.slopeCount; j++) {
            if (segmentSlopeBoundsT(table, j, ax, ay, az, bx, by, bz) < 0) continue;
            const t = segmentTriangleT(table, j, ax, ay, az, bx, by, bz);
            if (t < 0) continue;
            const index = base + j;
            if (index === ignoreBox && nearHit(t)) continue;
            if (nearHit(t) && samePoint(t)) continue;
            return true;
        }
    }
    return false;
}

module.exports = {
    buildWallBoxes, buildOccluderBoxes, loadTable, segmentBoxT, segmentTriangleT, segmentFloorTriangleT,
    firstHit, clampToFirstHit, resolveNadeImpact, losBlocked, inMapBounds,
    sourceHash, contentHash, FORMAT_VERSION, GENERATOR_VERSION
};

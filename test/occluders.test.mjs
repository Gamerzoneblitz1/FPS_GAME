// Permanente Node-Tests für den gemeinsamen Granaten-Impact (HE, Blitz, Rauch). Start: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildOccluderBoxes, loadTable, segmentBoxT, segmentTriangleT, segmentFloorTriangleT, firstHit, clampToFirstHit, resolveNadeImpact, losBlocked, inMapBounds, sourceHash, contentHash, GENERATOR_VERSION } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Synthetische Tabellen brauchen für den strengen Impact-Pfad einen Kartenrand.
const WIDE_BOUNDS = { min: [-100, -100, -100], max: [100, 100, 100] };
function table(boxes, bounds = WIDE_BOUNDS) {
    const flat = new Float64Array(boxes.length * 6);
    boxes.forEach((b, i) => { for (let k = 0; k < 6; k++) flat[i * 6 + k] = b[k]; });
    return { count: boxes.length, boxes: flat, bounds };
}
const WALL = table([[0, -1, -1, 1, 1, 1]]);   // 1 m dicke Wand, Explosion auf x=0
function withSlopes(base, slopes) {
    const flat = new Float64Array(slopes.length * 9);
    slopes.forEach((s, i) => { for (let k = 0; k < 9; k++) flat[i * 9 + k] = s[k]; });
    return { ...base, slopeCount: slopes.length, slopes: flat };
}
function withFloors(base, floors) {
    const flat = new Float64Array(floors.length * 9);
    floors.forEach((s, i) => { for (let k = 0; k < 9; k++) flat[i * 9 + k] = s[k]; });
    return { ...base, floorCount: floors.length, floors: flat };
}

test('Segment gegen Box: Eintritt, Treffer und Fehlschlag', () => {
    const box = table([[-1, -1, -1, 1, 1, 1]]);
    assert.equal(segmentBoxT(box, 0, -2, 0, 0, 2, 0, 0), 0.25);
    assert.equal(segmentBoxT(box, 0, 2, 0, 0, -2, 0, 0), 0.25);
    assert.equal(segmentBoxT(box, 0, -2, 2, 0, 2, 2, 0), -1, 'oberhalb der Box vorbei');
    assert.equal(segmentBoxT(box, 0, -0.5, 0, 0, 2, 0, 0), 0, 'Start in der Box');
    assert.equal(segmentBoxT(box, 0, 2, 0, 0, 3, 0, 0), -1, 'hinter der Box');
});

test('firstHit nimmt den ersten Treffer, clampToFirstHit kappt am Auge→Ziel-Strahl', () => {
    const boxes = table([[0, -1, -1, 1, 1, 1], [3, -1, -1, 4, 1, 1]]);
    assert.equal(firstHit(boxes, -2, 0, 0, 5, 0, 0), 0.2857142857142857);
    const noWall = clampToFirstHit(boxes, -2, 0, 0, -1, 0, 0);
    assert.deepEqual([noWall.x, noWall.y, noWall.z, noWall.hit], [-1, 0, 0, false]);
    const clamped = clampToFirstHit(boxes, -2, 0, 0, 5, 0, 0);
    assert.equal(clamped.hit, true);
    assert.equal(clamped.index, 0, 'erste Wand wird als Detonationsbox gemeldet');
    assert.ok(Math.abs(clamped.x) < 1e-9, 'Explosion liegt an der ersten Wand (x=0)');
    assert.ok(clamped.t > 0.28 && clamped.t < 0.29);
});

test('resolveNadeImpact liefert gekapptes Ziel, Wurfrichtung und Detonationsbox', () => {
    const boxes = table([[0, -1, -1, 1, 1, 1], [3, -1, -1, 4, 1, 1]]);
    const hit = resolveNadeImpact(boxes, { x: -2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    assert.equal(hit.ok, true);
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 0);
    assert.ok(Math.abs(hit.x) < 1e-9);
    assert.ok(Math.abs(hit.dir.x - 1) < 1e-9);
    assert.equal(hit.dir.y, 0);
    const free = resolveNadeImpact(table([[20, -1, -1, 21, 1, 1]]), { x: -2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    assert.equal(free.ok, true);
    assert.equal(free.hit, false);
    assert.equal(free.index, -1);
    assert.deepEqual([free.x, free.y, free.z], [5, 0, 0]);
    assert.ok(Math.abs(free.dir.x - 1) < 1e-9);
});

test('gemeinsamer Granaten-Impact ist strikt fail-closed', () => {
    const eye = { x: -2, y: 0, z: 0 }, target = { x: 5, y: 0, z: 0 };
    const boxes = table([[0, -1, -1, 1, 1, 1]]);
    const tooSmall = { min: [0, 0, 0], max: [1, 1, 1] };
    const withFloor = withFloors(table([[0, -1, -1, 1, 1, 1]]), [[0, 0, 0, 0, 0, 1, 1, 0, 0]]);
    const withSlope = withSlopes(table([[0, -1, -1, 1, 1, 1]]), [[0, 1, 0, 1, 1, 0, 0, 1, 1]]);
    const cases = [
        ['ohne Tabelle', null, 'occluders'],
        ['leere Tabelle', table([]), 'occluders'],
        ['Tabelle ohne Rand', { count: boxes.count, boxes: boxes.boxes }, 'occluders'],
        ['Rand mit falscher Länge', { ...boxes, bounds: { min: [0, 0], max: [1, 1] } }, 'occluders'],
        ['Rand mit nicht endlicher Zahl', { ...boxes, bounds: { min: [0, 0, 0], max: [1, Infinity, 1] } }, 'occluders'],
        ['zu kurze Boxliste', { ...boxes, boxes: new Float64Array(3) }, 'occluders'],
        ['Boxpuffer mit falschem Typ', { ...boxes, boxes: '000000' }, 'occluders'],
        ['versteckte Boxgeometrie bei count 0', { ...withFloor, count: 0, boxes: new Float64Array(6) }, 'occluders'],
        ['versteckte Flächengeometrie bei floorCount 0', { ...withFloor, floorCount: 0, floors: new Float64Array(9) }, 'occluders'],
        ['versteckte Slope-Geometrie bei slopeCount 0', { ...withSlope, slopeCount: 0, slopes: new Float64Array(9) }, 'occluders'],
        ['nicht endliches Auge', boxes, 'invalid', { x: NaN, y: 0, z: 0 }, target],
        ['nicht endliches Ziel', boxes, 'invalid', eye, { x: 5, y: 0, z: NaN }],
        ['Ziel außerhalb', { ...boxes, bounds: tooSmall }, 'bounds']
    ];
    for (const [label, t, reason, e = eye, z = target] of cases) {
        const res = resolveNadeImpact(t, e, z);
        assert.equal(res.ok, false, label + ' muss abgelehnt werden');
        assert.equal(res.reason, reason, label + ' liefert den falschen Grund');
    }
});

test('Dreiecks-Occluder blockiert, wird als Index nach den Boxen erkannt und bei Detonation ignoriert', () => {
    const slope = withSlopes(table([[5, -1, -1, 6, 1, 1]]), [[0, 0, 0, 0, 2, 0, 0, 0, 2]]);
    assert.equal(segmentTriangleT(slope, 0, -1, 1, 1, 1, 1, 1), 0.5);
    assert.equal(losBlocked(slope, -1, 1, 1, 1, 1, 1, 0, 0, 0), true, 'Slope blockiert die Sichtlinie');
    const hit = resolveNadeImpact(slope, { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 });
    assert.equal(hit.ok, true);
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 1, 'Slope-Index folgt nach den Boxen');
    assert.ok(Math.abs(hit.x) < 1e-9, 'Kappung liegt am Slope-Dreieck');
    assert.equal(losBlocked(slope, -1, 1, 1, 0, 1, 1, 1, 0, 0, 0.6, 1), false,
        'Detonations-Slope wird in Explosionsnähe ignoriert');
});

test('Flächen-Dreiecke blockieren exakt und folgen als Index nach den Wandboxen', () => {
    const floor = withFloors(table([[5, -1, -1, 6, 1, 1]]), [[0, 0, 0, 0, 0, 2, 2, 0, 0]]);
    assert.equal(segmentFloorTriangleT(floor, 0, 0.5, 1, 0.5, 0.5, -1, 0.5), 0.5);
    assert.equal(losBlocked(floor, 0.5, 1, 0.5, 0.5, -1, 0.5, 0, -1, 0), true, 'Fläche blockiert die Sichtlinie');
    const hit = resolveNadeImpact(floor, { x: 0.5, y: 1, z: 0.5 }, { x: 0.5, y: -1, z: 0.5 });
    assert.equal(hit.ok, true);
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 1, 'Flächen-Index folgt nach den Wandboxen');
    assert.ok(Math.abs(hit.y) < 1e-9, 'Kappung liegt am Flächen-Dreieck');
});

test('angrenzende coplanare Flächen blockieren die Detonationsseite an der gemeinsamen Kante nicht', () => {
    const floorTris = [
        [0, 0, 0, 2, 0, 0, 0, 0, 2],
        [2, 0, 0, 2, 0, 2, 0, 0, 2]
    ];
    const t = withFloors(table([[20, -1, -1, 21, 1, 1]]), floorTris);
    // Explosion exakt auf der gemeinsamen Diagonale, Opfer darüber; der Strahl endet im
    // Detonationspunkt und trifft beide Dreiecke. Das ignorierte Dreieck allein reicht nicht.
    assert.equal(losBlocked(t, 1, 1, 1, 1, 0, 1, 0, -1, 0, 0.2, 1), false, 'Kante mit erster Fläche als Detonationsfläche');
    assert.equal(losBlocked(t, 1, 1, 1, 1, 0, 1, 0, -1, 0, 0.2, 2), false, 'Kante mit zweiter Fläche als Detonationsfläche');
    assert.equal(losBlocked(t, 1, 1, 1, 1, 0, 1, 0, -1, 0), true, 'ohne Detonationsfläche blockiert die Fläche');

    // Eine echte zweite Fläche 0,1 m über der Detonation bleibt eine Abschirmung.
    const withCeiling = withFloors(table([[20, -1, -1, 21, 1, 1]]), [
        ...floorTris,
        [0.5, 0.1, 0.5, 1.5, 0.1, 0.5, 1, 0.1, 1.5]
    ]);
    assert.equal(losBlocked(withCeiling, 1, 1, 1, 1, 0, 1, 0, -1, 0, 0.2, 1), true,
        'eine andere nahe Fläche wird nicht mit ignoriert');

    // Wandbox und Fläche treffen sich am selben Knoten; die Box gewinnt den ersten Treffer.
    const corner = withFloors(table([[-1, -1, -1, 1, 0, 1]]), [[-1, 0, -1, 1, 0, -1, 0, 0, 1]]);
    const impact = resolveNadeImpact(corner, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 });
    assert.equal(impact.ok, true);
    assert.equal(impact.index, 0, 'Wandbox gewinnt am gemeinsamen Knoten');
    assert.equal(losBlocked(corner, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0.2, impact.index), false,
        'Bodenfläche am Wandknoten blockiert die Detonationsseite nicht');
});

test('echte Floor-Dreiecke sind geladen und schneidbar', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t && t.floorCount > 0, 'Flächen-Dreiecke fehlen: ' + entry.id);
        const s = t.floors;
        const ax = s[0], ay = s[1], az = s[2];
        const bx = s[3], by = s[4], bz = s[5];
        const cx = s[6], cy = s[7], cz = s[8];
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        assert.ok(nl > 1e-9, 'Flächen-Dreieck ist degeneriert: ' + entry.id);
        const px = (ax + bx + cx) / 3, py = (ay + by + cy) / 3, pz = (az + bz + cz) / 3;
        const tHit = segmentFloorTriangleT(t, 0,
            px + nx / nl * 2, py + ny / nl * 2, pz + nz / nl * 2,
            px - nx / nl * 2, py - ny / nl * 2, pz - nz / nl * 2);
        assert.ok(tHit >= 0, 'echtes Flächen-Dreieck wird nicht geschnitten: ' + entry.id);
        // Splitter mit praktisch verschwindender Höhe haben keine stabile Normale und
        // würden die zentrale Senkrechte nur scheinbar verfehlen.
        for (let i = 0; i < t.floorCount; i++) {
            const o = i * 9;
            const ux = t.floors[o + 3] - t.floors[o], uy = t.floors[o + 4] - t.floors[o + 1], uz = t.floors[o + 5] - t.floors[o + 2];
            const vx = t.floors[o + 6] - t.floors[o], vy = t.floors[o + 7] - t.floors[o + 1], vz = t.floors[o + 8] - t.floors[o + 2];
            const wx = t.floors[o + 6] - t.floors[o + 3], wy = t.floors[o + 7] - t.floors[o + 4], wz = t.floors[o + 8] - t.floors[o + 5];
            const cross = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(wx, wy, wz));
            assert.ok(cross > longest * 1e-4, `${entry.id}: degeneriertes Flächen-Dreieck ${i}`);
        }
    }
});

test('echte Slope-Dreiecke sind geladen und schneidbar', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t && t.slopeCount > 0, 'Slope fehlen: ' + entry.id);
        const s = t.slopes;
        const ax = s[0], ay = s[1], az = s[2];
        const bx = s[3], by = s[4], bz = s[5];
        const cx = s[6], cy = s[7], cz = s[8];
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        assert.ok(nl > 1e-9, 'Slope-Dreieck ist degeneriert: ' + entry.id);
        const px = (ax + bx + cx) / 3, py = (ay + by + cy) / 3, pz = (az + bz + cz) / 3;
        const tHit = segmentTriangleT(t, 0,
            px + nx / nl * 2, py + ny / nl * 2, pz + nz / nl * 2,
            px - nx / nl * 2, py - ny / nl * 2, pz - nz / nl * 2);
        assert.ok(tHit >= 0, 'echtes Slope-Dreieck wird nicht geschnitten: ' + entry.id);
    }
});

// Höhe des Dreiecks an (x, z) über Baryzentren; null außerhalb.
function triYAt(t, o, x, z) {
    const ax = t[o], ay = t[o + 1], az = t[o + 2];
    const bx = t[o + 3], by = t[o + 4], bz = t[o + 5];
    const cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
    const v0x = cx - ax, v0z = cz - az, v1x = bx - ax, v1z = bz - az;
    const den = v0x * v1z - v1x * v0z;
    if (Math.abs(den) < 1e-9) return null;
    const v2x = x - ax, v2z = z - az;
    const u = (v2x * v1z - v1x * v2z) / den;
    const v = (v0x * v2z - v2x * v0z) / den;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return null;
    return ay + u * (cy - ay) + v * (by - ay);
}

function surfaceAt(t, x, z, yMin, yMax) {
    for (const [arr, n] of [[t.floors, t.floorCount], [t.slopes, t.slopeCount]]) {
        for (let i = 0; i < n; i++) {
            const y = triYAt(arr, i * 9, x, z);
            if (y !== null && y >= yMin && y <= yMax) return true;
        }
    }
    return false;
}

function floorAt(t, x, z, yMin, yMax) {
    for (let i = 0; i < t.floorCount; i++) {
        const f = t.floors, o = i * 9;
        if (f[o + 1] < yMin || f[o + 4] < yMin || f[o + 7] < yMin) continue;
        if (f[o + 1] > yMax || f[o + 4] > yMax || f[o + 7] > yMax) continue;
        if (triYAt(f, o, x, z) !== null) return true;
    }
    return false;
}

// Alle begehbaren Flächen an (x, z), höchste zuerst.
function floorsAt(t, x, z) {
    const out = [];
    for (const [arr, n] of [[t.floors, t.floorCount], [t.slopes, t.slopeCount]]) {
        for (let i = 0; i < n; i++) {
            const y = triYAt(arr, i * 9, x, z);
            if (y !== null) out.push(y);
        }
    }
    out.sort((a, b) => b - a);
    return out.filter((y, i) => i === 0 || Math.abs(out[i - 1] - y) > 0.2);
}

// Grobe Erreichbarkeit auf einem 1-m-Raster. Prüft T→A/B/CT, nicht die Feinheiten der Rampe.
function reachable(t, from, to) {
    const startY = floorsAt(t, from.x, from.z).find(y => Math.abs(y - from.y) < 1.6);
    if (startY === undefined) return false;
    const key = (x, y, z) => x + '|' + y.toFixed(1) + '|' + z;
    const q = [[from.x, startY, from.z]];
    const seen = new Set([key(from.x, startY, from.z)]);
    for (let head = 0; head < q.length && head < 120000; head++) {
        const [x, y, z] = q[head];
        if (Math.hypot(x - to.x, z - to.z) <= 2.2 && Math.abs(y - to.y) <= 1.2) return true;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const nx = x + dx, nz = z + dz;
            const fs = floorsAt(t, nx, nz);
            for (const ny of fs) {
                if (ny < y - 0.85 || ny > y + 0.85 || bodyBlock(t, nx, nz, ny)) continue;
                // Kopfraum: eine Fläche zwischen Körperunterkante und Kopfhöhe blockiert.
                if (fs.some(f => f > ny + 0.35 && f < ny + 1.7)) continue;
                const k = key(nx, ny, nz);
                if (seen.has(k)) continue;
                seen.add(k);
                q.push([nx, ny, nz]);
            }
        }
    }
    return false;
}

// Volle Spielerfigur (Radius 0,45 m, Körper 0,35–1,70 m über dem Boden) gegen die Wandboxen.
function bodyBlock(t, x, z, feetY = 0) {
    const R = 0.45, lo = feetY + 0.35, hi = feetY + 1.7;
    for (let i = 0; i < t.count; i++) {
        const o = i * 6;
        if (x + R > t.boxes[o] && x - R < t.boxes[o + 3] && z + R > t.boxes[o + 2] && z - R < t.boxes[o + 5] && lo < t.boxes[o + 4] && hi > t.boxes[o + 1]) {
            return [t.boxes[o], t.boxes[o + 1], t.boxes[o + 2], t.boxes[o + 3], t.boxes[o + 4], t.boxes[o + 5]].map(v => +v.toFixed(2));
        }
    }
    return null;
}

test('Arena-Spawns stehen frei auf Boden (alle GLB-Karten)', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb' || !Array.isArray(entry.spawns)) continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        for (const [x, y, z] of entry.spawns) {
            const feet = y - 2;   // Manifest-Spawns sind Augenhöhe (2 m über dem Boden).
            assert.ok(floorAt(t, x, z, feet - 0.15, feet + 0.15), `${entry.id}: Spawn (${x}, ${y}, ${z}) hat keinen Boden bei y = ${feet}`);
            const hit = bodyBlock(t, x, z, feet);
            assert.equal(hit, null, `${entry.id}: Spawn (${x}, ${y}, ${z}) steckt in einer Box ${JSON.stringify(hit)}`);
        }
    }
});

test('Bombplant-Karten: Autoren-Layout steht frei und hält 30 m Abstand', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const id of ['dust2', 'vertigo', 'arid']) {
        const entry = manifest.maps.find(e => e.id === id);
        assert.ok(entry, 'Karte fehlt: ' + id);
        assert.ok(entry.modes.includes('bomb'), 'Bombplant fehlt bei ' + id);
        const L = entry.bombLayout;
        assert.ok(L && L.t && L.ct && Array.isArray(L.sites) && L.sites.length === 2, 'bombLayout fehlt: ' + id);
        const t = loadTable(path.join(ROOT, 'maps', id + '.occluders.json'), id);
        assert.ok(t, 'Tabelle fehlt: ' + id);
        const points = [L.t, L.ct, ...L.sites, ...(L.tSpawns || []), ...(L.ctSpawns || [])];
        for (const p of points) {
            assert.ok(floorAt(t, p.x, p.z, p.y - 0.15, p.y + 0.15), `${id}: kein Boden bei (${p.x}, ${p.y}, ${p.z})`);
            const hit = bodyBlock(t, p.x, p.z, p.y);
            assert.equal(hit, null, `${id}: Punkt (${p.x}, ${p.y}, ${p.z}) steckt in einer Box ${JSON.stringify(hit)}`);
        }
        assert.ok(Math.hypot(L.t.x - L.ct.x, L.t.z - L.ct.z) >= 30, id + ': T/CT liegen unter 30 m auseinander');
        assert.ok(Math.hypot(L.sites[0].x - L.sites[1].x, L.sites[0].z - L.sites[1].z) >= 30, id + ': A/B liegen unter 30 m auseinander');
        assert.ok((L.tSpawns || []).length >= 2 && (L.ctSpawns || []).length >= 2, id + ': Teams-Spawns fehlen');
        for (const [name, target] of [['A', L.sites[0]], ['B', L.sites[1]], ['CT', L.ct]]) {
            assert.ok(reachable(t, L.t, target), `${id}: kein Weg von T nach ${name}`);
        }
        for (const [name, target] of [['A', L.sites[0]], ['B', L.sites[1]]]) {
            assert.ok(reachable(t, L.ct, target), `${id}: kein Weg von CT nach ${name}`);
        }
    }
});

test('Vertigo: Brücke und Absturzkanten sind dicht', () => {
    const t = loadTable(path.join(ROOT, 'maps', 'vertigo.occluders.json'), 'vertigo');
    assert.ok(t, 'Vertigo-Tabelle fehlt');
    // CT über die schmale Brücke bis zur Südlandung.
    assert.ok(reachable(t, { x: 0, y: 12, z: -28 }, { x: 0, y: 12, z: -5 }), 'kein Weg von CT über die Brücke zur Südlandung');
    assert.equal(bodyBlock(t, 0, -16, 12), null, 'Brückenmitte ist blockiert');
    // Die Lücken neben dem Lift-Ausgang (z=-4) sind mit einer Brüstung geschlossen.
    assert.ok(bodyBlock(t, 5, -4, 12), 'Südsteg bei x=5 ist offen');
    assert.ok(bodyBlock(t, -5, -4, 12), 'Südsteg bei x=-5 ist offen');
    // Die Glasflächen an x=±14 haben jetzt eine massive Brüstung als Occluder.
    assert.ok(bodyBlock(t, 14, -17, 12), 'A-Glas ist offen');
    assert.ok(bodyBlock(t, -14, -17, 12), 'B-Glas ist offen');
    // Die Brückenseiten halten den Spieler auf dem 4-m-Steg.
    assert.ok(bodyBlock(t, 2.1, -16, 12), 'Brückenseite ist offen');
    assert.equal(bodyBlock(t, 0, -5, 12), null, 'Südlandung ist blockiert');
});

test('Foundry und Terminal: neue Flügel sind über offene Durchgänge erreichbar', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const wallAt = (t, x, z, y = 1.5) => {
        for (let i = 0; i < t.count; i++) {
            const o = i * 6;
            if (x > t.boxes[o] && x < t.boxes[o + 3] && z > t.boxes[o + 2] && z < t.boxes[o + 5] && y > t.boxes[o + 1] && y < t.boxes[o + 4]) return true;
        }
        return false;
    };
    const foundry = manifest.maps.find(e => e.id === 'foundry');
    const terminal = manifest.maps.find(e => e.id === 'terminal');
    assert.ok(foundry && terminal);
    const ft = loadTable(path.join(ROOT, 'maps', 'foundry.occluders.json'), 'foundry');
    const tt = loadTable(path.join(ROOT, 'maps', 'terminal.occluders.json'), 'terminal');
    assert.ok(ft && tt);

    // Foundry: beide Durchgänge sind an beiden Wandseiten offen, die Trennwand dazwischen bleibt zu.
    // Nach dem Zentrieren liegt die Trennwand bei x = -16,7 (Außenkanten -17,0 und -16,4).
    for (const z of [-10, 12]) {
        for (const x of [-17.0, -16.4]) assert.equal(wallAt(ft, x, z), false, `Foundry-Durchgang bei (${x}, ${z}) ist zu`);
    }
    assert.ok(wallAt(ft, -17.0, 0) || wallAt(ft, -16.4, 0), 'Foundry-Trennwand bei z = 0 fehlt');
    // Terminal: je zwei Durchgänge pro Seite; die Wandmitte bleibt zu.
    for (const x of [-36.0, -35.4, 35.4, 36.0]) {
        for (const z of [-13, 13]) assert.equal(wallAt(tt, x, z), false, `Terminal-Durchgang bei (${x}, ${z}) ist zu`);
        assert.ok(wallAt(tt, x, 0), `Terminal-Trennwand bei (${x}, 0) fehlt`);
    }
    // Flügelböden liegen auf y = 0.
    for (const [x, z] of [[-37, -20], [-22, 22]]) assert.ok(floorAt(ft, x, z, -0.05, 0.1), `Foundry-Flügelboden fehlt bei (${x}, ${z})`);
    for (const [x, z] of [[-48, -17], [48, 17]]) assert.ok(floorAt(tt, x, z, -0.05, 0.1), `Terminal-Flügelboden fehlt bei (${x}, ${z})`);
});

test('Terminal: Rampe und Treppe schließen lückenlos an das Mezzanin an', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const entry = manifest.maps.find(e => e.id === 'terminal');
    const t = loadTable(path.join(ROOT, 'maps', 'terminal.occluders.json'), 'terminal');
    assert.ok(entry && t);
    // Der Weg nach oben darf vor der Deckkante (z = -9,4) nicht ins Leere laufen.
    for (const x of [-10, 13.5]) {
        for (const z of [-9.3, -9.15]) {
            assert.ok(surfaceAt(t, x, z, 3.8, 4.1), `Terminal: kein Boden am oberen Ende (x = ${x}, z = ${z})`);
        }
    }
});

test('sourceHash reagiert auf jede platzierungsrelevante Einstellung', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const entry = manifest.maps.find(e => e.type === 'glb');
    const file = path.join(ROOT, entry.file);
    const base = sourceHash(file, entry);
    assert.equal(sourceHash(file, entry), base, 'gleiche Eingabe ergibt gleichen Hash');
    const variants = {
        scale: 1.01,
        rotationY: 1,
        offset: [1, 0, 0],
        autoCenter: false,
        voxel: 0.6,
        wallSlope: 0.6,
        stepHeight: 0.4,
        floorSlope: 0.9
    };
    for (const [key, value] of Object.entries(variants)) {
        assert.notEqual(sourceHash(file, { ...entry, [key]: value }), base, 'Hash ignoriert ' + key);
    }
});

test('Slope-Klassifikation nutzt wallSlope/floorSlope und enthält echte Rampen- und Deckennormalen', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const entry = manifest.maps.find(e => e.type === 'glb');
    const file = path.join(ROOT, entry.file);
    const built = buildOccluderBoxes(file, entry);
    assert.ok(built.slopeCount > 0);
    const wallNy = Number(entry.wallSlope) || 0.7;
    const floorSlope = Math.max(0, Math.min(1, Number(entry.floorSlope) || 0.98));
    for (let j = 0; j < built.slopeCount; j++) {
        const o = j * 9, s = built.slopes[j];
        const ux = s[3] - s[0], uy = s[4] - s[1], uz = s[5] - s[2];
        const vx = s[6] - s[0], vy = s[7] - s[1], vz = s[8] - s[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const ratio = Math.abs(ny) / Math.hypot(nx, ny, nz);
        assert.ok(ratio > wallNy && ratio < floorSlope, `Slope ${j} liegt außerhalb der Klassifikation`);
    }
    // Mit floorSlope == wallSlope gibt es keinen Zwischenbereich mehr.
    const noSlopes = buildOccluderBoxes(file, { ...entry, floorSlope: wallNy });
        assert.equal(noSlopes.slopeCount, 0, 'keine Slope-Dreiecke bei leerem Zwischenbereich');
        assert.ok(noSlopes.count > 0, 'Wandboxen bleiben erhalten');
});

test('Sichtlinie: Wand am Explosionspunkt blockiert nur die Rückseite', () => {
    // Explosion auf der Vorderseite (x=0), Wurfrichtung +x; Box 0 ist die Detonationsfläche.
    assert.equal(losBlocked(WALL, -1, 1, 0, 0, 0, 0, 1, 0, 0, 0.2, 0), false, 'Opfer davor bleibt frei');
    assert.equal(losBlocked(WALL, -1, 1, 0, 0, 0, 0, 1, 0, 0), true, 'ohne Detonationsbox blockiert die Wand');
    assert.equal(losBlocked(WALL, 1, 1, 0, 0, 0, 0, 1, 0, 0), true, 'Opfer dahinter wird abgeschirmt');
    assert.equal(losBlocked(WALL, 1, 0.8, 0.2, 0, 0, 0, 1, 0, 0, 0.2, 0), true, 'auch schräg dahinter');
    // Eine Wand zwischen Opfer und Explosion blockiert unabhängig von der Werferseite.
    const between = table([[1, -1, -1, 2, 1, 1]]);
    assert.equal(losBlocked(between, 3, 1, 0, 0, 0, 0, 1, 0, 0), true);
    assert.equal(losBlocked(table([]), -1, 1, 0, 0, 0, 0, 1, 0, 0), false);
    // In der Ecke darf die Near-Hit-Ausnahme nur die Detonationsbox treffen, nicht die zweite Wand.
    const corner = table([[0, -1, -1, 1, 1, 1], [-1, -1, -1, -0.5, 1, 1]]);
    assert.equal(losBlocked(corner, -2, 1, 0, 0, 0, 0, 1, 0, 0, 0.2, 0), true, 'zweite Wand blockiert');
});

test('Sichtlinie ohne Wurfrichtung blockiert jede Wand (konservativer Fallback)', () => {
    assert.equal(losBlocked(WALL, -1, 1, 0, 0, 0, 0, 0, 0, 0, 0.2, 0), true);
});

test('echte Flächen-Dreiecke trennen beide Seiten', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        let checked = 0;
        // Ein freies Dreieck pro Karte genügt als Platten-/Deckennachweis; weitere
        // Flächen werden vom Sweep unten geprüft.
        for (let j = 0; j < t.floorCount && !checked; j++) {
            const o = j * 9;
            const x = (t.floors[o] + t.floors[o + 3] + t.floors[o + 6]) / 3;
            const z = (t.floors[o + 2] + t.floors[o + 5] + t.floors[o + 8]) / 3;
            const y = (t.floors[o + 1] + t.floors[o + 4] + t.floors[o + 7]) / 3;
            const index = t.count + j;
            const topFree = !losBlocked(t, x, y + 1, z, x, y + 0.001, z, 0, -1, 0, 0.2, index);
            const belowBlocked = losBlocked(t, x, y - 1, z, x, y + 0.001, z, 0, -1, 0, 0.2, index);
            const bottomFree = !losBlocked(t, x, y - 1, z, x, y - 0.001, z, 0, 1, 0, 0.2, index);
            const aboveBlocked = losBlocked(t, x, y + 1, z, x, y - 0.001, z, 0, 1, 0, 0.2, index);
            if (topFree && belowBlocked && bottomFree && aboveBlocked) checked = 1;
        }
        assert.equal(checked, 1, 'keine freie echte Fläche: ' + entry.id);
    }
});

test('Flächen-Sweep: repräsentative echte Dreiecke trennen beide Seiten', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        const stride = Math.max(1, Math.floor(t.floorCount / 160));
        let clean = 0;
        for (let j = 0; j < t.floorCount; j += stride) {
            const o = j * 9;
            const x = (t.floors[o] + t.floors[o + 3] + t.floors[o + 6]) / 3;
            const z = (t.floors[o + 2] + t.floors[o + 5] + t.floors[o + 8]) / 3;
            const y = (t.floors[o + 1] + t.floors[o + 4] + t.floors[o + 7]) / 3;
            const index = t.count + j;
            if (losBlocked(t, x, y + 2, z, x, y + 0.001, z, 0, -1, 0, 0.2, index)) continue;
            if (losBlocked(t, x, y - 2, z, x, y - 0.001, z, 0, 1, 0, 0.2, index)) continue;
            clean++;
            const topFree = !losBlocked(t, x, y + 1, z, x, y + 0.001, z, 0, -1, 0, 0.2, index);
            const belowBlocked = losBlocked(t, x, y - 1, z, x, y + 0.001, z, 0, -1, 0, 0.2, index);
            const bottomFree = !losBlocked(t, x, y - 1, z, x, y - 0.001, z, 0, 1, 0, 0.2, index);
            const aboveBlocked = losBlocked(t, x, y + 1, z, x, y - 0.001, z, 0, 1, 0, 0.2, index);
            assert.ok(topFree && belowBlocked && bottomFree && aboveBlocked,
                `${entry.id} Fläche ${j} trennt die Seiten nicht korrekt`);
        }
        assert.ok(clean >= 8, `zu wenige freie Flächen im Sweep: ${entry.id} (${clean})`);
    }
});

test('dünne Platte schirmt HE über und unter der Fläche ab', () => {
    const PLATE = table([[-1, -0.05, -1, 1, 0.05, 1]]);
    // Explosion auf der Oberseite, Wurfrichtung nach unten: oben frei, unten blockiert.
    assert.equal(losBlocked(PLATE, 0, 1, 0, 0, 0.051, 0, 0, -1, 0, 0.2, 0), false, 'Opfer über der Platte bleibt frei');
    assert.equal(losBlocked(PLATE, 0, -1, 0, 0, 0.051, 0, 0, -1, 0, 0.2, 0), true, 'Opfer unter der Platte wird abgeschirmt');
    // Explosion auf der Unterseite, Wurfrichtung nach oben: unten frei, oben blockiert.
    assert.equal(losBlocked(PLATE, 0, -1, 0, 0, -0.051, 0, 0, 1, 0, 0.2, 0), false, 'Opfer unter der Platte bleibt frei');
    assert.equal(losBlocked(PLATE, 0, 1, 0, 0, -0.051, 0, 0, 1, 0, 0.2, 0), true, 'Opfer über der Platte wird abgeschirmt');
    // Ein Wurf von oben nach unten wird an der Oberseite gekappt.
    const hit = resolveNadeImpact(PLATE, { x: 0, y: 2, z: 0 }, { x: 0, y: -2, z: 0 });
    assert.equal(hit.ok, true);
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 0);
    assert.ok(Math.abs(hit.y - 0.05) < 1e-9, 'Detonation liegt an der Plattenoberseite');
});

test('Regression: freie Bodenflächen werden nicht durch das grobe Flächenraster blockiert', () => {
    // Die zwei historischen Diagnosepunkte lagen in leeren Zellen der früheren
    // 0,5-m-Flächenboxen. Der HE-Strahl darf dort keine Fläche treffen.
    const cases = [
        { map: 'italy', x: -51.226333, z: 9.702667, top: 20.75, torso: 20.15 }
    ];
    for (const c of cases) {
        const t = loadTable(path.join(ROOT, 'maps', c.map + '.occluders.json'), c.map);
        assert.ok(t, 'Tabelle fehlt: ' + c.map);
        assert.equal(
            losBlocked(t, c.x, c.torso, c.z, c.x, c.top, c.z, 0, -1, 0, 0.2, -1),
            false,
            `${c.map}: freier Bodenpunkt (${c.x}, ${c.z}) wird blockiert`
        );
    }

    // Breite Stichprobe aus den alten Flächenboxen: Jeder Punkt lag in einer Box, die
    // exakte Tabelle hat dort aber kein Dreieck. Die 24 Punkte wurden gegen die alten
    // v2-Tabellen erzeugt und decken beide Karten und mehrere Höhen ab.
    const rasterCases = {
        italy: [
            [-24.893, -39.714, 4.65, 3.55], [19.857, -11.214, 4.65, 3.55],
            [52.607, -70.714, 9.45, 8.35], [50.857, -76.214, 10.15, 9.05],
            [36.857, 24.786, 9.25, 8.15], [-19.643, -101.214, 9.75, 8.65],
            [-3.643, -93.214, 9.75, 8.65], [-3.643, -92.214, 9.75, 8.65],
            [-3.643, -84.714, 9.75, 8.65], [-3.393, -83.714, 9.75, 8.65],
            [-3.643, -119.214, 19.75, 18.65], [-0.643, -119.214, 19.75, 18.65]
        ]
    };
    for (const [map, points] of Object.entries(rasterCases)) {
        const t = loadTable(path.join(ROOT, 'maps', map + '.occluders.json'), map);
        assert.ok(t, 'Tabelle fehlt: ' + map);
        for (const [x, z, from, to] of points) {
            assert.equal(
                losBlocked(t, x, from, z, x, to, z, 0, -1, 0, 0.2, -1),
                false,
                `${map}: alte Flächenbox bei (${x}, ${z}) blockiert noch`
            );
        }
    }
});

test('committete Occluder-Tabellen sind vollständig und passen zur Karte', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const expected = {
        italy: { wall: 2635, floor: 6532, slope: 4033, total: 2635 },
        foundry: { wall: 1077, floor: 10176, slope: 868, total: 1077 },
        terminal: { wall: 709, floor: 10920, slope: 614, total: 709 },
        dust2: { wall: 318, floor: 4304, slope: 212, total: 318 },
        vertigo: { wall: 364, floor: 5074, slope: 24, total: 364 },
        arid: { wall: 446, floor: 3260, slope: 182, total: 446 }
    };
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const file = path.join(ROOT, 'maps', entry.id + '.occluders.json');
        const t = loadTable(file, entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        // Neue GLB-Karte? Dann hier die erwarteten Wand-/Flächenzahlen ergänzen.
        assert.deepEqual({ wall: t.wallCount, floor: t.floorCount, slope: t.slopeCount, total: t.count }, expected[entry.id], 'Occluderzahlen weichen ab: ' + entry.id);
        assert.equal(t.wallCount, t.count, 'count zählt nur Wandboxen: ' + entry.id);
        assert.equal(t.floorCount * 9, t.floors.length, 'Flächen sind exakte Dreiecke: ' + entry.id);
        assert.ok(t.floorCount > 0, 'Flächen-Dreiecke fehlen: ' + entry.id);
        assert.ok(t.slopeCount > 0, 'Slope-Occluder fehlen: ' + entry.id);
        assert.equal(t.formatVersion, 3, 'Tabellenformat v3: ' + entry.id);
        assert.equal(t.generatorVersion, GENERATOR_VERSION, 'Generatorversion passt: ' + entry.id);
        assert.match(t.sourceHash, /^[a-f0-9]{64}$/, 'Quellhash fehlt: ' + entry.id);
        assert.equal(t.sourceHash, sourceHash(path.join(ROOT, entry.file), entry), 'Quellhash passt zur GLB: ' + entry.id);
        assert.match(t.contentHash, /^[a-f0-9]{64}$/, 'Content-Hash fehlt: ' + entry.id);
        for (const value of t.floors) assert.ok(Number.isFinite(value), 'endliche Flächenkoordinaten in ' + entry.id);
        assert.ok(t.bounds, 'Kartenrand fehlt: ' + entry.id);
        for (const v of [...t.bounds.min, ...t.bounds.max]) assert.ok(Number.isFinite(v), 'endlicher Kartenrand: ' + entry.id);
        for (let k = 0; k < 3; k++) assert.ok(t.bounds.min[k] <= t.bounds.max[k], 'Kartenrand min <= max: ' + entry.id);
        assert.equal(t.boxes.length, t.count * 6);
        for (const v of t.boxes) assert.ok(Number.isFinite(v), 'endliche Koordinaten in ' + entry.id);
        for (let i = 0; i < t.count; i++) {
            assert.ok(t.boxes[i * 6] <= t.boxes[i * 6 + 3], 'min.x <= max.x');
            assert.ok(t.boxes[i * 6 + 1] <= t.boxes[i * 6 + 4], 'min.y <= max.y');
            assert.ok(t.boxes[i * 6 + 2] <= t.boxes[i * 6 + 5], 'min.z <= max.z');
        }
    }
});

test('Kartenrand akzeptiert den Client-Hilfsboden und lehnt echte Ausreißer ab', () => {
    const b = { min: [-10, 0, -10], max: [10, 20, 10] };
    assert.equal(inMapBounds(b, 0, -0.015, 0), true, 'Client-Boden liegt 15 mm unter y=0');
    assert.equal(inMapBounds(b, -10.04, 0, 10.04), true, 'kleine Toleranz an der Kante');
    assert.equal(inMapBounds(b, 0, -0.2, 0), false);
    assert.equal(inMapBounds(b, -95, 1, 0), false);
    assert.equal(inMapBounds(null, 0, 0, 0), false, 'ohne Rand fail closed');
});

test('Occluder-Tabelle wird aus der GLB reproduziert (kein Drift)', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const built = buildOccluderBoxes(path.join(ROOT, entry.file), entry);
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t);
        assert.equal(built.wallCount, t.wallCount, 'Wandzahl weicht ab: ' + entry.id);
        assert.equal(built.floorCount, t.floorCount, 'Flächenzahl weicht ab: ' + entry.id);
        assert.equal(built.slopeCount, t.slopeCount, 'Slope-Zahl weicht ab: ' + entry.id);
        assert.equal(built.count, t.count, 'Neuberechnung und Tabelle weichen ab: ' + entry.id);
        for (let i = 0; i < built.count; i++) {
            for (let k = 0; k < 6; k++) {
                assert.equal(Math.round(built.boxes[i][k] * 1000) / 1000, t.boxes[i * 6 + k],
                    `${entry.id} Box ${i} Koordinate ${k} weicht ab`);
            }
        }
        for (let i = 0; i < built.floorCount; i++) {
            for (let k = 0; k < 9; k++) {
                assert.ok(Math.abs(Math.round(built.floors[i][k] * 1000) / 1000 - t.floors[i * 9 + k]) < 1e-9,
                    `${entry.id} Fläche ${i} Koordinate ${k} weicht ab`);
            }
        }
        for (let i = 0; i < built.slopeCount; i++) {
            for (let k = 0; k < 9; k++) {
                assert.ok(Math.abs(Math.round(built.slopes[i][k] * 1000) / 1000 - t.slopes[i * 9 + k]) < 1e-9,
                    `${entry.id} Slope ${i} Koordinate ${k} weicht ab`);
            }
        }
        assert.equal(built.sourceHash, t.sourceHash, 'Quellhash weicht ab: ' + entry.id);
        assert.ok(Math.abs(built.size[0] - t.size[0]) < 0.01, 'Breite passt');
        assert.ok(Math.abs(built.size[1] - t.size[1]) < 0.01, 'Höhe passt');
        assert.ok(Math.abs(built.size[2] - t.size[2]) < 0.01, 'Tiefe passt');
        for (let k = 0; k < 3; k++) {
            assert.ok(Math.abs(built.bounds.min[k] - t.bounds.min[k]) < 0.01, 'Rand min passt');
            assert.ok(Math.abs(built.bounds.max[k] - t.bounds.max[k]) < 0.01, 'Rand max passt');
        }
    }
});

test('loadTable lehnt fehlende, falsche und beschädigte Tabellen ab', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'occluders-'));
    try {
        const file = path.join(dir, 'x.occluders.json');
        const payload = { map: 'x', count: 1, boxes: [[0, 0, 0, 1, 1, 1]] };
        const combined = {
            ...payload,
            formatVersion: 3,
            generatorVersion: GENERATOR_VERSION,
            sourceHash: 'a'.repeat(64),
            wallCount: 1,
            floorCount: 0,
            floors: [],
            floorSlope: 0.98,
            slopeCount: 0,
            slopes: []
        };
        combined.contentHash = contentHash(combined);
        const withHash = (changes) => {
            const t = { ...combined, ...changes };
            t.contentHash = contentHash(t);
            return t;
        };
        fs.writeFileSync(file, JSON.stringify(payload));
        assert.equal(loadTable(file, 'x'), null, 'alte reine Wandtabelle wird fail-closed abgelehnt');
        fs.writeFileSync(file, JSON.stringify(combined));
        const ok = loadTable(file, 'x');
        assert.ok(ok);
        assert.equal(ok.count, 1);
        assert.equal(ok.wallCount, 1);
        assert.equal(ok.floorCount, 0);
        assert.equal(ok.floors.length, 0);
        assert.equal(ok.slopeCount, 0);
        assert.equal(ok.floorSlope, 0.98);
        assert.match(ok.sourceHash, /^[a-f0-9]{64}$/);
        assert.deepEqual(ok.bounds, { min: [0, 0, 0], max: [1, 1, 1] }, 'Rand aus Boxen abgeleitet');
        fs.writeFileSync(file, JSON.stringify(combined));
        assert.ok(loadTable(file, 'x', 'a'.repeat(64)), 'passender Quellhash wird akzeptiert');
        assert.equal(loadTable(file, 'x', 'b'.repeat(64)), null, 'falscher Quellhash wird abgelehnt');
        const withFloor = withHash({ floorCount: 1, floors: [[0, 0, 0, 0, 0, 1, 1, 0, 0]] });
        fs.writeFileSync(file, JSON.stringify(withFloor));
        const floorOk = loadTable(file, 'x');
        assert.ok(floorOk, 'Tabelle mit gültigem Flächen-Dreieck wird akzeptiert');
        assert.equal(floorOk.floorCount, 1);
        assert.equal(floorOk.floors.length, 9);
        assert.equal(floorOk.count, 1, 'Flächen zählen nicht als Boxen');
        fs.writeFileSync(file, JSON.stringify(withHash({ wallCount: 0, count: 0, boxes: [], floorCount: 1, floors: [[0, 0, 0, 0, 0, 1, 1, 0, 0]] })));
        assert.ok(loadTable(file, 'x'), 'flächen-only-Tabelle mit abgeleitetem Rand wird akzeptiert');
        fs.writeFileSync(file, JSON.stringify(withHash({ wallCount: 0, floorCount: 1, floors: withFloor.floors })));
        assert.equal(loadTable(file, 'x'), null, 'wallCount muss count entsprechen (mit gültigem Hash)');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorCount: 2, floors: [] })));
        assert.equal(loadTable(file, 'x'), null, 'Flächenzahl und Dreiecksliste müssen zusammenpassen');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorCount: 1, floors: [[0, 0, 0, 0, 0, 1, 1, 0]] })));
        assert.equal(loadTable(file, 'x'), null, 'unvollständiges Flächen-Dreieck');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorCount: 1, floors: [[0, 0, 0, 0, 0, 1, 1, 0, null]] })));
        assert.equal(loadTable(file, 'x'), null, 'nicht-numerische Flächenkoordinate');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorCount: 1, floors: [['0', 0, 0, 0, 0, 1, 1, 0, 0]] })));
        assert.equal(loadTable(file, 'x'), null, 'Flächenkoordinate als String');
        fs.writeFileSync(file, JSON.stringify(withHash({ boxes: [[0, 0, 0, 1, 1, null]] })));
        assert.equal(loadTable(file, 'x'), null, 'Boxkoordinate null');
        fs.writeFileSync(file, JSON.stringify(withHash({ boxes: [[0, 0, 0, 1, 1, '1']] })));
        assert.equal(loadTable(file, 'x'), null, 'Boxkoordinate als String');
        fs.writeFileSync(file, JSON.stringify(withHash({ bounds: { min: ['0', 0, 0], max: [1, 1, 1] } })));
        assert.equal(loadTable(file, 'x'), null, 'Randkoordinate als String');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorSlope: '0.98' })));
        assert.equal(loadTable(file, 'x'), null, 'floorSlope als String');
        fs.writeFileSync(file, JSON.stringify(withHash({ floorSlope: 2 })));
        assert.equal(loadTable(file, 'x'), null, 'ungültige floorSlope');
        fs.writeFileSync(file, JSON.stringify(withHash({ slopeCount: 1, slopes: [] })));
        assert.equal(loadTable(file, 'x'), null, 'Slope-Zahl passt nicht');
        const withSlope = withHash({ slopeCount: 1, slopes: [[0, 0, 0, 0, 1, 0, 0, 0, 1]] });
        fs.writeFileSync(file, JSON.stringify(withSlope));
        assert.ok(loadTable(file, 'x'), 'Tabelle mit gültigem Slope-Content-Hash wird akzeptiert');
        fs.writeFileSync(file, JSON.stringify({ ...withSlope, slopeCount: 0, slopes: [] }));
        assert.equal(loadTable(file, 'x'), null, 'abgeschnittene Slopes mit altem Content-Hash werden abgelehnt');
        fs.writeFileSync(file, JSON.stringify(withHash({ slopeCount: 1, slopes: [] })));
        assert.equal(loadTable(file, 'x'), null, 'Slope-Zahl und Liste müssen zusammenpassen');
        fs.writeFileSync(file, JSON.stringify({ ...combined, formatVersion: 1 }));
        assert.equal(loadTable(file, 'x'), null, 'falsche Formatversion');
        fs.writeFileSync(file, JSON.stringify({ ...combined, generatorVersion: 'occluders-1' }));
        assert.equal(loadTable(file, 'x'), null, 'falsche Generatorversion');
        fs.writeFileSync(file, JSON.stringify({ ...combined, sourceHash: 'x' }));
        assert.equal(loadTable(file, 'x'), null, 'ungültiger Quellhash');
        fs.writeFileSync(file, JSON.stringify(combined));
        assert.equal(loadTable(file, 'y'), null, 'falsche Karte');
        assert.equal(loadTable(path.join(dir, 'fehlt.json'), 'x'), null, 'fehlende Datei');
        fs.writeFileSync(file, '{ kaputt');
        assert.equal(loadTable(file, 'x'), null, 'kaputtes JSON');
        fs.writeFileSync(file, JSON.stringify(withHash({ count: 2 })));
        assert.equal(loadTable(file, 'x'), null, 'count passt nicht');
        fs.writeFileSync(file, JSON.stringify({ map: 'x', count: 0, boxes: [] }));
        assert.equal(loadTable(file, 'x'), null, 'leere Tabelle');
        fs.writeFileSync(file, JSON.stringify(withHash({ boxes: [[0, 0, 0, 1, 1]] })));
        assert.equal(loadTable(file, 'x'), null, 'falsche Boxlänge');
        fs.writeFileSync(file, JSON.stringify(withHash({ boxes: [[2, 0, 0, 1, 1, 1]] })));
        assert.equal(loadTable(file, 'x'), null, 'min > max');
        fs.writeFileSync(file, JSON.stringify({ ...combined, map: undefined }));
        assert.equal(loadTable(file, 'x'), null, 'Kartenname fehlt');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

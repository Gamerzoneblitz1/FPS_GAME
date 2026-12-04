// Permanente Node-Tests für die serverseitige HE-Abschirmung. Start: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildOccluderBoxes, loadTable, segmentBoxT, segmentTriangleT, firstHit, clampToFirstHit, resolveHeImpact, losBlocked, inMapBounds, sourceHash, contentHash, GENERATOR_VERSION } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function table(boxes) {
    const flat = new Float64Array(boxes.length * 6);
    boxes.forEach((b, i) => { for (let k = 0; k < 6; k++) flat[i * 6 + k] = b[k]; });
    return { count: boxes.length, boxes: flat };
}
const WALL = table([[0, -1, -1, 1, 1, 1]]);   // 1 m dicke Wand, Explosion auf x=0
function withSlopes(base, slopes) {
    const flat = new Float64Array(slopes.length * 9);
    slopes.forEach((s, i) => { for (let k = 0; k < 9; k++) flat[i * 9 + k] = s[k]; });
    return { ...base, slopeCount: slopes.length, slopes: flat };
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

test('resolveHeImpact liefert gekapptes Ziel, Wurfrichtung und Detonationsbox', () => {
    const boxes = table([[0, -1, -1, 1, 1, 1], [3, -1, -1, 4, 1, 1]]);
    const hit = resolveHeImpact(boxes, { x: -2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 0);
    assert.ok(Math.abs(hit.x) < 1e-9);
    assert.ok(Math.abs(hit.dir.x - 1) < 1e-9);
    assert.equal(hit.dir.y, 0);
    const free = resolveHeImpact(table([]), { x: -2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    assert.equal(free.hit, false);
    assert.equal(free.index, -1);
    assert.deepEqual([free.x, free.y, free.z], [5, 0, 0]);
    assert.ok(Math.abs(free.dir.x - 1) < 1e-9);
});

test('Dreiecks-Occluder blockiert, wird als Index nach den Boxen erkannt und bei Detonation ignoriert', () => {
    const slope = withSlopes(table([[5, -1, -1, 6, 1, 1]]), [[0, 0, 0, 0, 2, 0, 0, 0, 2]]);
    assert.equal(segmentTriangleT(slope, 0, -1, 1, 1, 1, 1, 1), 0.5);
    assert.equal(losBlocked(slope, -1, 1, 1, 1, 1, 1, 0, 0, 0), true, 'Slope blockiert die Sichtlinie');
    const hit = resolveHeImpact(slope, { x: -1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 });
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 1, 'Slope-Index folgt nach den Boxen');
    assert.ok(Math.abs(hit.x) < 1e-9, 'Kappung liegt am Slope-Dreieck');
    assert.equal(losBlocked(slope, -1, 1, 1, 0, 1, 1, 1, 0, 0, 0.6, 1), false,
        'Detonations-Slope wird in Explosionsnähe ignoriert');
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
        floorSlope: 0.9,
        floorThickness: 0.2,
        floorVoxel: 0.6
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
    assert.ok(noSlopes.count > 0, 'Wand-/Flächenboxen bleiben erhalten');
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

test('echte 0,1-m-Fläche der kombinierten Tabelle trennt beide Seiten', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        let checked = 0;
        // Die ersten Flächenboxen reichen: mindestens eine freie Platte pro Karte.
        for (let i = t.wallCount; i < Math.min(t.count, t.wallCount + 80) && !checked; i++) {
            const x = (t.boxes[i * 6] + t.boxes[i * 6 + 3]) / 2;
            const z = (t.boxes[i * 6 + 2] + t.boxes[i * 6 + 5]) / 2;
            const top = t.boxes[i * 6 + 4], bottom = t.boxes[i * 6 + 1];
            const te = top + 0.001, be = bottom - 0.001;
            const topFree = !losBlocked(t, x, top + 1, z, x, te, z, 0, -1, 0, 0.2, i);
            const belowBlocked = losBlocked(t, x, bottom - 1, z, x, te, z, 0, -1, 0, 0.2, i);
            const bottomFree = !losBlocked(t, x, bottom - 1, z, x, be, z, 0, 1, 0, 0.2, i);
            const aboveBlocked = losBlocked(t, x, top + 1, z, x, be, z, 0, 1, 0, 0.2, i);
            if (topFree && belowBlocked && bottomFree && aboveBlocked) checked = 1;
        }
        assert.equal(checked, 1, 'keine freie 0,1-m-Fläche in den ersten 80 Boxen: ' + entry.id);
    }
});

test('Flächen-Sweep: repräsentative echte Platten trennen beide Seiten', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const t = loadTable(path.join(ROOT, 'maps', entry.id + '.occluders.json'), entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        const stride = Math.max(1, Math.floor(t.floorCount / 160));
        let clean = 0;
        for (let i = t.wallCount; i < t.count; i += stride) {
            const x = (t.boxes[i * 6] + t.boxes[i * 6 + 3]) / 2;
            const z = (t.boxes[i * 6 + 2] + t.boxes[i * 6 + 5]) / 2;
            const top = t.boxes[i * 6 + 4], bottom = t.boxes[i * 6 + 1];
            if (losBlocked(t, x, top + 2, z, x, top + 0.001, z, 0, -1, 0, 0.2, i)) continue;
            if (losBlocked(t, x, bottom - 2, z, x, bottom - 0.001, z, 0, 1, 0, 0.2, i)) continue;
            clean++;
            const topFree = !losBlocked(t, x, top + 1, z, x, top + 0.001, z, 0, -1, 0, 0.2, i);
            const belowBlocked = losBlocked(t, x, bottom - 1, z, x, top + 0.001, z, 0, -1, 0, 0.2, i);
            const bottomFree = !losBlocked(t, x, bottom - 1, z, x, bottom - 0.001, z, 0, 1, 0, 0.2, i);
            const aboveBlocked = losBlocked(t, x, top + 1, z, x, bottom - 0.001, z, 0, 1, 0, 0.2, i);
            assert.ok(topFree && belowBlocked && bottomFree && aboveBlocked,
                `${entry.id} Fläche ${i} trennt die Seiten nicht korrekt`);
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
    const hit = resolveHeImpact(PLATE, { x: 0, y: 2, z: 0 }, { x: 0, y: -2, z: 0 });
    assert.equal(hit.hit, true);
    assert.equal(hit.index, 0);
    assert.ok(Math.abs(hit.y - 0.05) < 1e-9, 'Detonation liegt an der Plattenoberseite');
});

test('committete Occluder-Tabellen sind vollständig und passen zur Karte', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const expected = {
        'mirage-cs2': { wall: 7114, floor: 13192, slope: 25933, total: 20306 },
        italy: { wall: 2635, floor: 2398, slope: 4041, total: 5033 }
    };
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const file = path.join(ROOT, 'maps', entry.id + '.occluders.json');
        const t = loadTable(file, entry.id);
        assert.ok(t, 'Tabelle fehlt: ' + entry.id);
        // Neue GLB-Karte? Dann hier die erwarteten Wand-/Flächenzahlen ergänzen.
        assert.deepEqual({ wall: t.wallCount, floor: t.floorCount, slope: t.slopeCount, total: t.count }, expected[entry.id], 'Occluderzahlen weichen ab: ' + entry.id);
        assert.equal(t.floorThickness, 0.1, 'Flächendicke ist 0,1 m: ' + entry.id);
        assert.equal(t.floorVoxel, 0.5, 'Flächenraster ist 0,5 m: ' + entry.id);
        assert.equal(t.wallCount + t.floorCount, t.count, 'Wand- und Flächenboxen ergeben die Gesamtzahl: ' + entry.id);
        assert.ok(t.slopeCount > 0, 'Slope-Occluder fehlen: ' + entry.id);
        assert.equal(t.formatVersion, 2, 'Tabellenformat v2: ' + entry.id);
        assert.equal(t.generatorVersion, GENERATOR_VERSION, 'Generatorversion passt: ' + entry.id);
        assert.match(t.sourceHash, /^[a-f0-9]{64}$/, 'Quellhash fehlt: ' + entry.id);
        assert.equal(t.sourceHash, sourceHash(path.join(ROOT, entry.file), entry), 'Quellhash passt zur GLB: ' + entry.id);
        assert.match(t.contentHash, /^[a-f0-9]{64}$/, 'Content-Hash fehlt: ' + entry.id);
        for (let i = t.wallCount; i < t.count; i++) {
            const h = t.boxes[i * 6 + 4] - t.boxes[i * 6 + 1];
            assert.ok(h > 0.099 && h < 0.101, 'Flächenbox ist 0,1 m dick: ' + entry.id + ' #' + i);
        }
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
            formatVersion: 2,
            generatorVersion: GENERATOR_VERSION,
            sourceHash: 'a'.repeat(64),
            wallCount: 1,
            floorCount: 0,
            floorThickness: 0.1,
            floorVoxel: 0.5,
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
        assert.equal(ok.slopeCount, 0);
        assert.equal(ok.floorThickness, 0.1);
        assert.match(ok.sourceHash, /^[a-f0-9]{64}$/);
        assert.deepEqual(ok.bounds, { min: [0, 0, 0], max: [1, 1, 1] }, 'Rand aus Boxen abgeleitet');
        fs.writeFileSync(file, JSON.stringify(combined));
        assert.ok(loadTable(file, 'x', 'a'.repeat(64)), 'passender Quellhash wird akzeptiert');
        assert.equal(loadTable(file, 'x', 'b'.repeat(64)), null, 'falscher Quellhash wird abgelehnt');
        fs.writeFileSync(file, JSON.stringify(withHash({ wallCount: 0, floorCount: 1 })));
        assert.ok(loadTable(file, 'x'), 'kombinierte Metadaten passen zur Gesamtzahl');
        fs.writeFileSync(file, JSON.stringify({ ...combined, wallCount: 1, floorCount: 1 }));
        assert.equal(loadTable(file, 'x'), null, 'Wand-/Flächenzahl passt nicht zur Gesamtzahl');
        fs.writeFileSync(file, JSON.stringify({ ...combined, floorThickness: 0 }));
        assert.equal(loadTable(file, 'x'), null, 'ungültige Flächendicke');
        fs.writeFileSync(file, JSON.stringify({ ...combined, slopeCount: 1, slopes: [] }));
        assert.equal(loadTable(file, 'x'), null, 'Slope-Zahl passt nicht');
        const withSlope = withHash({ slopeCount: 1, slopes: [[0, 0, 0, 0, 1, 0, 0, 0, 1]] });
        fs.writeFileSync(file, JSON.stringify(withSlope));
        assert.ok(loadTable(file, 'x'), 'Tabelle mit gültigem Slope-Content-Hash wird akzeptiert');
        fs.writeFileSync(file, JSON.stringify({ ...withSlope, slopeCount: 0, slopes: [] }));
        assert.equal(loadTable(file, 'x'), null, 'abgeschnittene Slopes mit altem Content-Hash werden abgelehnt');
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
        fs.writeFileSync(file, JSON.stringify({ ...combined, count: 2 }));
        assert.equal(loadTable(file, 'x'), null, 'count passt nicht');
        fs.writeFileSync(file, JSON.stringify({ map: 'x', count: 0, boxes: [] }));
        assert.equal(loadTable(file, 'x'), null, 'leere Tabelle');
        fs.writeFileSync(file, JSON.stringify({ ...combined, boxes: [[0, 0, 0, 1, 1]] }));
        assert.equal(loadTable(file, 'x'), null, 'falsche Boxlänge');
        fs.writeFileSync(file, JSON.stringify({ ...combined, boxes: [[2, 0, 0, 1, 1, 1]] }));
        assert.equal(loadTable(file, 'x'), null, 'min > max');
        fs.writeFileSync(file, JSON.stringify({ ...combined, map: undefined }));
        assert.equal(loadTable(file, 'x'), null, 'Kartenname fehlt');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

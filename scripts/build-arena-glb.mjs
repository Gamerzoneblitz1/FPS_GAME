// build-arena-glb.mjs — baut die beiden Arena-Karten maps/foundry.glb und maps/terminal.glb.
// Aufruf: npm run build:arena
//
// Die Karten sind reine Boxen und Rampen (keine Texturen, kein Download). Der Server baut daraus
// über scripts/build-occluders.mjs die Granaten-Occluder; der Client lädt sie wie jede andere GLB.
// Farben sind sRGB (0xRRGGBB); die GLB-Materialien sind KHR_materials_unlit, damit glbmap.js
// denselben CS2-Look (Wandtextur + Beleuchtung) erzeugt wie bei Italy und Mirage.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- Geometrie sammeln ----------
function createBuilder() {
    const parts = new Map(); // Farbe -> { pos: [], nrm: [], idx: [], count }

    function part(hex) {
        let p = parts.get(hex);
        if (!p) { p = { pos: [], nrm: [], idx: [], count: 0 }; parts.set(hex, p); }
        return p;
    }
    function tri(hex, a, b, c, n) {
        const p = part(hex);
        for (const v of [a, b, c]) p.pos.push(v[0], v[1], v[2]);
        for (let i = 0; i < 3; i++) p.nrm.push(n[0], n[1], n[2]);
        p.idx.push(p.count, p.count + 1, p.count + 2);
        p.count += 3;
    }
    // Viereck mit Außenrichtung als Hinweis für die Windung (b/c tauschen, wenn sie falsch steht).
    function quad(hex, a, b, c, d, hint) {
        let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
            const t = b; b = d; d = t;
            nx = -nx; ny = -ny; nz = -nz;
        }
        const n = [nx, ny, nz];
        tri(hex, a, b, c, n);
        tri(hex, a, c, d, n);
    }

    // Achsenparallele Box. Große Flächen werden in ≤ 4-m-Stücke geteilt: Der Server tastet
    // Wanddreiecke in 0,5-m-Schritten ab, ein 60-m-Dreieck wäre dafür zu teuer.
    function box(hex, cx, cy, cz, sx, sy, sz) {
        const x0 = cx - sx / 2, x1 = cx + sx / 2;
        const y0 = cy - sy / 2, y1 = cy + sy / 2;
        const z0 = cz - sz / 2, z1 = cz + sz / 2;
        const step = 4;
        const seg = (n) => Math.max(1, Math.ceil(n / step));
        const grid = (origin, u, v, nu, nv, hint) => {
            for (let i = 0; i < nu; i++) {
                for (let j = 0; j < nv; j++) {
                    const p = (ci, cj) => [
                        origin[0] + u[0] * (ci / nu) + v[0] * (cj / nv),
                        origin[1] + u[1] * (ci / nu) + v[1] * (cj / nv),
                        origin[2] + u[2] * (ci / nu) + v[2] * (cj / nv)
                    ];
                    quad(hex, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), hint);
                }
            }
        };
        grid([x0, y0, z1], [sx, 0, 0], [0, 0, -sz], seg(sx), seg(sz), [0, -1, 0]);
        grid([x0, y1, z0], [sx, 0, 0], [0, 0, sz], seg(sx), seg(sz), [0, 1, 0]);
        grid([x0, y0, z0], [sx, 0, 0], [0, sy, 0], seg(sx), seg(sy), [0, 0, -1]);
        grid([x0, y1, z1], [sx, 0, 0], [0, -sy, 0], seg(sx), seg(sy), [0, 0, 1]);
        grid([x0, y0, z0], [0, 0, sz], [0, sy, 0], seg(sz), seg(sy), [-1, 0, 0]);
        grid([x1, y0, z1], [0, 0, -sz], [0, sy, 0], seg(sz), seg(sy), [1, 0, 0]);
    }

    // Dreieck mit Außenrichtung als Windungshinweis (Rampenseiten).
    function side(hex, a, b, c, hint) {
        let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
            const t = b; b = c; c = t;
            nx = -nx; ny = -ny; nz = -nz;
        }
        tri(hex, a, b, c, [nx, ny, nz]);
    }

    // Boden: eine flache Fläche ohne Unterseite (keine Decke darunter).
    function floor(hex, cx, cz, sx, sz, y = 0) {
        const seg = (n) => Math.max(1, Math.ceil(n / 4));
        const x0 = cx - sx / 2, z0 = cz - sz / 2;
        const nx = seg(sx), nz = seg(sz);
        const at = (i, j) => [x0 + (sx * i) / nx, y, z0 + (sz * j) / nz];
        for (let i = 0; i < nx; i++) {
            for (let j = 0; j < nz; j++) {
                quad(hex, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [0, 1, 0]);
            }
        }
    }

    // Rampe: Keil, der von der Fußkante (Höhe 0) zur Oberkante (Höhe h) ansteigt.
    // dir = '+x' | '-x' | '+z' | '-z' (Richtung des Anstiegs), Fuß liegt bei (cx, cz).
    function ramp(hex, cx, cz, width, run, h, dir) {
        const axis = dir[1];
        const sign = dir[0] === '+' ? 1 : -1;
        const lateral = axis === 'x' ? [0, 0, 1] : [1, 0, 0];
        const along = axis === 'x' ? [sign, 0, 0] : [0, 0, sign];
        const at = (s, t, y) => [cx + lateral[0] * s + along[0] * t, y, cz + lateral[2] * s + along[2] * t];
        const w = width / 2;
        // Fußkante (t=0), Oberkante (t=run)
        const A = at(-w, 0, 0), B = at(w, 0, 0);
        const C = at(-w, run, h), D = at(w, run, h);
        const E = at(-w, run, 0), F = at(w, run, 0);
        const segW = Math.max(1, Math.ceil(width / 4));
        const segR = Math.max(1, Math.ceil(run / 4));
        // Schräge in kleinen Vierecken, damit der Server sie günstig abtastet.
        // Jedes Segment startet auf der Höhe des vorigen Segments (sonst entsteht eine Sägezahn-Rampe).
        for (let i = 0; i < segW; i++) {
            for (let j = 0; j < segR; j++) {
                const t0 = (run * j) / segR, t1 = (run * (j + 1)) / segR;
                const y0 = (h * j) / segR, y1 = (h * (j + 1)) / segR;
                const s0 = -w + (width * i) / segW, s1 = -w + (width * (i + 1)) / segW;
                quad(hex, at(s0, t0, y0), at(s1, t0, y0), at(s1, t1, y1), at(s0, t1, y1), [0, 1, 0]);
            }
        }
        // Rückwand unter dem oberen Rand: 0,1 m niedriger als die Rampe. Der 0,5-m-Kollisionsvoxel
        // rundet sie damit auf Deckhöhe auf; eine Wand bis zur vollen Höhe würde als Lippe
        // 0,5 m über das Deck ragen und den Ausstieg sperren. Die Deckplatte deckt die 0,1 m ab.
        const wallH = Math.max(0, h - 0.1);
        if (wallH > 0) quad(hex, E, F, at(w, run, wallH), at(-w, run, wallH), [0, 0, sign]);
        // Seiten (Dreiecke), Unten
        side(hex, A, E, C, [-lateral[0], 0, -lateral[2]]);
        side(hex, B, F, D, [lateral[0], 0, lateral[2]]);
        quad(hex, A, E, F, B, [0, -1, 0]);
    }

    function build() {
        const out = [];
        for (const [hex, p] of parts) {
            out.push({
                hex,
                positions: new Float32Array(p.pos),
                normals: new Float32Array(p.nrm),
                indices: new Uint32Array(p.idx),
                vertexCount: p.count
            });
        }
        return out;
    }
    return { box, floor, ramp, build };
}

// ---------- GLB schreiben ----------
function srgbToLinear(v) {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function colorFactor(hex) {
    return [srgbToLinear((hex >> 16) & 255), srgbToLinear((hex >> 8) & 255), srgbToLinear(hex & 255), 1];
}

function writeGlb(file, parts) {
    const gltf = {
        asset: { version: '2.0', generator: 'fps-game arena builder' },
        extensionsUsed: ['KHR_materials_unlit'],
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, name: 'arena' }],
        meshes: [{ name: 'arena', primitives: [] }],
        materials: [],
        buffers: [{ byteLength: 0 }],
        bufferViews: [],
        accessors: []
    };
    const chunks = [];
    let byteLength = 0;
    const addBufferView = (buffer, target) => {
        while (byteLength % 4) { chunks.push(Buffer.alloc(1)); byteLength++; }
        gltf.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buffer.length, target });
        chunks.push(buffer);
        byteLength += buffer.length;
        return gltf.bufferViews.length - 1;
    };
    const addVec = (array, components, withBounds) => {
        const buffer = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
        const bufferView = addBufferView(buffer, 34962);
        const accessor = { bufferView, componentType: 5126, count: array.length / components, type: components === 2 ? 'VEC2' : 'VEC3' };
        if (withBounds) {
            const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < array.length; i += components) {
                for (let k = 0; k < components; k++) {
                    min[k] = Math.min(min[k], array[i + k]);
                    max[k] = Math.max(max[k], array[i + k]);
                }
            }
            accessor.min = min;
            accessor.max = max;
        }
        gltf.accessors.push(accessor);
        return gltf.accessors.length - 1;
    };

    for (const part of parts) {
        const position = addVec(part.positions, 3, true);
        const normal = addVec(part.normals, 3, false);
        // UVs aus der Weltposition: Die Wandtextur in glbmap.js wiederholt sich dann in Metern,
        // statt auf einem Dreieck zu kleben (ohne UVs bleibt die Wand einfarbig).
        const uvs = new Float32Array((part.positions.length / 3) * 2);
        for (let i = 0, j = 0; i < part.positions.length; i += 3, j += 2) {
            const x = part.positions[i], y = part.positions[i + 1], z = part.positions[i + 2];
            const nx = Math.abs(part.normals[i]), ny = Math.abs(part.normals[i + 1]), nz = Math.abs(part.normals[i + 2]);
            if (ny > 0.7) { uvs[j] = x / 4; uvs[j + 1] = z / 4; }
            else if (nx >= nz) { uvs[j] = z / 4; uvs[j + 1] = y / 4; }
            else { uvs[j] = x / 4; uvs[j + 1] = y / 4; }
        }
        const uv = addVec(uvs, 2, false);
        const indexBuffer = Buffer.from(part.indices.buffer, part.indices.byteOffset, part.indices.byteLength);
        const indexView = addBufferView(indexBuffer, 34963);
        gltf.accessors.push({ bufferView: indexView, componentType: 5125, count: part.indices.length, type: 'SCALAR' });
        const indices = gltf.accessors.length - 1;
        gltf.materials.push({
            name: 'mat' + part.hex.toString(16),
            pbrMetallicRoughness: { baseColorFactor: colorFactor(part.hex), metallicFactor: 0, roughnessFactor: 1 },
            extensions: { KHR_materials_unlit: {} },
            doubleSided: true
        });
        gltf.meshes[0].primitives.push({ attributes: { POSITION: position, NORMAL: normal, TEXCOORD_0: uv }, indices, material: gltf.materials.length - 1, mode: 4 });
    }
    gltf.buffers[0].byteLength = byteLength;

    const bin = Buffer.concat(chunks);
    const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
    let json = Buffer.from(JSON.stringify(gltf), 'utf8');
    json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);

    const total = 12 + 8 + json.length + 8 + binPadded.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(total, 8);
    const jsonHeader = Buffer.alloc(8);
    jsonHeader.writeUInt32LE(json.length, 0);
    jsonHeader.writeUInt32LE(0x4e4f534a, 4);
    const binHeader = Buffer.alloc(8);
    binHeader.writeUInt32LE(binPadded.length, 0);
    binHeader.writeUInt32LE(0x004e4942, 4);

    fs.writeFileSync(file, Buffer.concat([header, jsonHeader, json, binHeader, binPadded]));
    const triangles = parts.reduce((n, p) => n + p.vertexCount / 3, 0);
    console.log(`${path.basename(file)}: ${parts.length} Materialien, ${triangles} Dreiecke, ${Math.round(total / 1024)} KB`);
}

// ---------- Karte 1: Foundry (Halle mit zwei Containern, Deck und zwei Rampen) ----------
function buildFoundry() {
    const b = createBuilder();
    const CONCRETE = 0x424950, STEEL = 0x555d66, WALL = 0x8b8274, RUST = 0x6b3a24;
    const TEAL = 0x21484b, OCHRE = 0x6b5320, WOOD = 0x4b3a26, ACCENT = 0xd0591e, DARK = 0x3a4048;

    // Boden (Oberkante y=0) und Außenwände
    b.floor(CONCRETE, 0, 0, 64, 48);
    b.box(WALL, 0, 5, -23.7, 64.6, 10, 0.6);
    b.box(WALL, 0, 5, 23.7, 64.6, 10, 0.6);
    b.box(WALL, -31.7, 5, 0, 0.6, 10, 47.4);
    b.box(WALL, 31.7, 5, 0, 0.6, 10, 47.4);

    // Mitteldeck mit Stützen, Brüstung und zwei Rampen (Norden und Süden)
    b.box(STEEL, 0, 2.85, 0, 14, 0.3, 14);
    for (const x of [-5, 5]) for (const z of [-5, 5]) b.box(DARK, x, 1.35, z, 1, 2.7, 1);
    b.box(STEEL, -6.9, 3.55, 0, 0.15, 1.1, 14);
    b.box(STEEL, 6.9, 3.55, 0, 0.15, 1.1, 14);
    b.ramp(STEEL, 0, -15, 5, 8, 3.0, '+z');
    b.ramp(STEEL, 0, 15, 5, 8, 3.0, '-z');
    b.box(ACCENT, -6.9, 3.05, 0, 0.2, 0.12, 14);
    b.box(ACCENT, 6.9, 3.05, 0, 0.2, 0.12, 14);

    // Container (teils gestapelt)
    b.box(RUST, -20, 1.3, -12, 6, 2.6, 2.6);
    b.box(TEAL, -20, 3.9, -12, 6, 2.6, 2.6);
    b.box(OCHRE, 18, 1.3, -14, 6, 2.6, 2.6);
    b.box(RUST, 18, 3.9, -14, 6, 2.6, 2.6);
    b.box(TEAL, -22, 1.3, 14, 6, 2.6, 2.6);
    b.box(RUST, 22, 1.3, 12, 6, 2.6, 2.6);
    b.box(OCHRE, 0, 1.3, -20.5, 2.6, 2.6, 6);
    b.box(TEAL, -26, 1.3, -2, 2.6, 2.6, 6);
    b.box(OCHRE, 26, 1.3, 4, 2.6, 2.6, 6);

    // Kisten als Deckung
    for (const [x, z] of [[-10, -16], [-12, -16], [10, 16], [12, 16], [-18, 6], [18, -6], [-8, 18], [24, -18], [-24, 18]]) {
        b.box(WOOD, x, 1, z, 2, 2, 2);
    }

    // Stützpfeiler an den Wänden
    for (const x of [-20, 20]) for (const z of [-22.9, 22.9]) b.box(DARK, x, 5, z, 1.2, 10, 1.2);
    for (const z of [-14, 14]) for (const x of [-30.9, 30.9]) b.box(DARK, x, 5, z, 1.2, 10, 1.2);

    return { id: 'foundry', file: 'maps/foundry.glb', parts: b.build() };
}

// ---------- Karte 2: Terminal (lange Halle, Mezzanin, Kioske) ----------
function buildTerminal() {
    const b = createBuilder();
    const CONCRETE = 0x424950, STEEL = 0x5b636c, WALL = 0x9a938a, GLASS = 0x2d4d55;
    const KIOSK = 0x5a4630, ACCENT = 0x1e7f8c, DARK = 0x3a4048;

    b.floor(CONCRETE, 0, 0, 72, 40);
    b.box(WALL, 0, 4, -19.7, 72.6, 8, 0.6);
    b.box(WALL, 0, 4, 19.7, 72.6, 8, 0.6);
    b.box(WALL, -35.7, 4, 0, 0.6, 8, 39.4);
    b.box(WALL, 35.7, 4, 0, 0.6, 8, 39.4);

    // Mezzanin über die Nordseite, erreichbar über eine breite Rampe
    b.box(STEEL, 0, 3.85, -14, 40, 0.3, 10);
    b.ramp(STEEL, -10, 4, 6, 13, 4.0, '-z');
    b.box(STEEL, 7, 4.55, -9, 26, 1.1, 0.15);
    b.box(STEEL, -17, 4.55, -9, 6, 1.1, 0.15);
    b.box(ACCENT, 0, 4.05, -9.02, 40, 0.12, 0.2);
    for (const x of [-16, 0, 16]) b.box(DARK, x, 1.85, -18.2, 1, 3.7, 1);

    // Kioske und Bänke im offenen Feld
    b.box(KIOSK, -18, 1.2, 6, 6, 2.4, 4);
    b.box(KIOSK, 0, 1.2, -2, 6, 2.4, 4);
    b.box(KIOSK, 18, 1.2, 6, 6, 2.4, 4);
    for (const [x, z] of [[-6, 12], [6, 12], [6, -2], [26, -8], [-26, -8]]) {
        b.box(DARK, x, 0.6, z, 3, 1.2, 1);
    }
    // Glaswände neben der Rampe, nicht in ihrem Fuß: Bei x = ±10 lagen sie quer auf der Rampe.
    b.box(GLASS, -24, 0.7, 2, 0.2, 1.4, 8);
    b.box(GLASS, 24, 0.7, 2, 0.2, 1.4, 8);

    // Pfeilerreihe
    for (const x of [-30, 30]) for (const z of [-12, 0, 12]) b.box(DARK, x, 4, z, 1, 8, 1);
    for (const x of [-14, 14]) b.box(DARK, x, 4, 16, 1, 8, 1);

    return { id: 'terminal', file: 'maps/terminal.glb', parts: b.build() };
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
for (const arena of [buildFoundry(), buildTerminal()]) {
    writeGlb(path.join(ROOT, arena.file), arena.parts);
    // Spawnpunkte haben genau einen Eigentümer: maps/index.json.
    const entry = manifest.maps.find((m) => m.id === arena.id);
    console.log('  Spawns (maps/index.json):', JSON.stringify(entry && entry.spawns));
}

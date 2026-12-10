// build-arena-glb.mjs — baut die beiden Arena-Karten maps/foundry.glb und maps/terminal.glb.
// Aufruf: npm run build:arena
//
// Die Karten bestehen aus Boxen, Rampen, Rohren und Texturen, die dieses Skript selbst erzeugt
// (PNG im GLB, kein Download, keine fremden Assets). Der Server baut daraus über
// scripts/build-occluders.mjs die Granaten-Occluder; der Client lädt sie wie jede andere GLB.
// Die Materialien sind KHR_materials_unlit; glbmap.js macht daraus Lambert-Materialien, damit
// Sonne und Himmel die Karte beleuchten. Texturen bleiben dadurch sRGB-korrekt.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 256;                       // Kantenlänge aller Texturen (Potenz von 2 für Mipmaps)

// ---------- PNG schreiben (ohne Abhängigkeit) ----------
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();
function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const name = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
    return Buffer.concat([len, name, data, crc]);
}
function encodePng(rgba) {
    const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
    for (let y = 0; y < SIZE; y++) {
        raw[y * (SIZE * 4 + 1)] = 0;                                   // Filter: none
        Buffer.from(rgba.buffer, y * SIZE * 4, SIZE * 4).copy(raw, y * (SIZE * 4 + 1) + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(SIZE, 0);
    ihdr.writeUInt32BE(SIZE, 4);
    ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        pngChunk('IEND', Buffer.alloc(0))
    ]);
}

// ---------- Textur-Helfer ----------
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const wrapI = (v) => ((Math.floor(v) % SIZE) + SIZE) % SIZE;
function image(r, g, b, a = 255) {
    const d = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; }
    return d;
}
function put(d, x, y, c, a = 1) {
    const i = (wrapI(y) * SIZE + wrapI(x)) * 4;
    d[i] += (c[0] - d[i]) * a;
    d[i + 1] += (c[1] - d[i + 1]) * a;
    d[i + 2] += (c[2] - d[i + 2]) * a;
    if (a > 0) d[i + 3] = Math.min(255, d[i + 3] + a * 255);
}
function rect(d, x, y, w, h, c, a = 1) {
    for (let iy = 0; iy < h; iy++) for (let ix = 0; ix < w; ix++) put(d, x + ix, y + iy, c, a);
}
function disc(d, cx, cy, r, c, a = 1) {
    const x0 = Math.floor(cx - r), x1 = Math.ceil(cx + r), y0 = Math.floor(cy - r), y1 = Math.ceil(cy + r);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > r) continue;
        put(d, x, y, c, a * Math.min(1, (r - dist) * 1.4));
    }
}
function noise(d, amount, rnd) {
    for (let i = 0; i < d.length; i += 4) {
        const n = (rnd() - 0.5) * amount;
        d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
}
function shade(d, x, y, k) {
    const i = (wrapI(y) * SIZE + wrapI(x)) * 4;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
}
function scratches(d, rnd, n, light = [200, 198, 190], dark = [38, 38, 40]) {
    for (let i = 0; i < n; i++) {
        const x = rnd() * SIZE, y = rnd() * SIZE, len = 4 + rnd() * 34, ang = rnd() * Math.PI * 2;
        const c = rnd() < 0.5 ? light : dark;
        for (let s = 0; s < len; s++) put(d, x + Math.cos(ang) * s, y + Math.sin(ang) * s, c, 0.12 + rnd() * 0.2);
    }
}

// ---------- Texturen ----------
function texConcreteDark() {
    const base = [74, 71, 66], rnd = rng(11), d = image(...base);
    noise(d, 22, rnd);
    for (let i = 0; i < 1400; i++) put(d, rnd() * SIZE, rnd() * SIZE, [base[0] + 42, base[1] + 40, base[2] + 36], 0.1);
    for (let i = 0; i < 26; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 46, [base[0] - 30, base[1] - 28, base[2] - 26], 0.04 + rnd() * 0.06);
    for (const p of [0, 128]) {
        rect(d, 0, p, SIZE, 2, [base[0] - 22, base[1] - 22, base[2] - 20], 0.55);
        rect(d, p, 0, 2, SIZE, [base[0] - 22, base[1] - 22, base[2] - 20], 0.55);
        rect(d, 0, p + 2, SIZE, 1, [base[0] + 24, base[1] + 22, base[2] + 20], 0.14);
    }
    for (let c = 0; c < 7; c++) {
        let x = rnd() * SIZE, y = rnd() * SIZE, ang = rnd() * Math.PI * 2;
        for (let s = 0; s < 60; s++) {
            put(d, x, y, [base[0] - 40, base[1] - 38, base[2] - 36], 0.35);
            ang += (rnd() - 0.5) * 0.7;
            x += Math.cos(ang) * 1.6; y += Math.sin(ang) * 1.6;
        }
    }
    return d;
}
function texCorrugated() {
    const rnd = rng(23), d = image(128, 88, 66);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const k = 0.86 + 0.13 * Math.sin((x / SIZE) * Math.PI * 2 * 12) + (rnd() - 0.5) * 0.05;
        shade(d, x, y, k);
    }
    for (let i = 0; i < 46; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 4 + rnd() * 24, i % 3 ? [152, 94, 54] : [94, 62, 42], 0.05 + rnd() * 0.07);
    for (let i = 0; i < 28; i++) rect(d, rnd() * SIZE, rnd() * SIZE, 1 + Math.floor(rnd() * 2), 18 + rnd() * 120, [82, 54, 38], 0.05);
    rect(d, 0, 126, SIZE, 3, [58, 42, 32], 0.5);
    rect(d, 0, 129, SIZE, 1, [170, 128, 98], 0.14);
    for (let x = 8; x < SIZE; x += 32) { disc(d, x, 127, 2.2, [58, 46, 38], 0.7); disc(d, x - 1, 126, 1.2, [192, 160, 130], 0.3); }
    scratches(d, rnd, 30, [170, 130, 100], [60, 42, 32]);
    return d;
}
function texSteel() {
    const base = [72, 80, 90], rnd = rng(31), d = image(...base);
    noise(d, 16, rnd);
    for (const p of [0, 128]) {
        rect(d, 0, p, SIZE, 2, [base[0] - 34, base[1] - 34, base[2] - 32], 0.55);
        rect(d, p, 0, 2, SIZE, [base[0] - 34, base[1] - 34, base[2] - 32], 0.55);
    }
    for (let gx = 16; gx < SIZE; gx += 32) for (let gy = 16; gy < SIZE; gy += 32) {
        disc(d, gx, gy, 2.4, [base[0] - 44, base[1] - 42, base[2] - 38], 0.7);
        disc(d, gx - 0.8, gy - 0.8, 1.3, [base[0] + 56, base[1] + 54, base[2] + 50], 0.45);
    }
    scratches(d, rnd, 36);
    for (let i = 0; i < 12; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 26, [68, 58, 46], 0.04);
    return d;
}
function texDarkMetal() {
    const base = [52, 56, 62], rnd = rng(41), d = image(...base);
    noise(d, 14, rnd);
    scratches(d, rnd, 26, [118, 120, 124], [26, 28, 30]);
    for (let i = 0; i < 16; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 5 + rnd() * 22, [30, 32, 34], 0.06);
    return d;
}
function texRust() {
    const base = [112, 70, 44], rnd = rng(51), d = image(...base);
    noise(d, 22, rnd);
    for (let i = 0; i < 60; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 4 + rnd() * 30, i % 2 ? [158, 94, 52] : [72, 44, 30], 0.05 + rnd() * 0.09);
    for (let i = 0; i < 24; i++) rect(d, rnd() * SIZE, rnd() * SIZE, 1 + Math.floor(rnd() * 2), 20 + rnd() * 100, [64, 40, 28], 0.06);
    return d;
}
function texWood() {
    const base = [128, 96, 58], rnd = rng(61), d = image(...base);
    noise(d, 18, rnd);
    for (let y = 0; y < SIZE; y += 36) {
        rect(d, 0, y, SIZE, 3, [64, 46, 28], 0.55);
        rect(d, 0, y + 3, SIZE, 1, [176, 140, 96], 0.18);
        for (let i = 0; i < 26; i++) {
            const gy = y + 6 + rnd() * 26, gx = rnd() * SIZE, glen = 20 + rnd() * 80;
            rect(d, gx, gy, glen, 1, rnd() < 0.5 ? [98, 72, 44] : [154, 120, 78], 0.18);
        }
        if (rnd() < 0.7) disc(d, rnd() * SIZE, y + 10 + rnd() * 18, 2 + rnd() * 4, [76, 54, 34], 0.35);
    }
    for (let i = 0; i < 12; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 8 + rnd() * 24, [86, 62, 38], 0.05);
    scratches(d, rnd, 20, [176, 142, 98], [70, 50, 32]);
    return d;
}
function texBrick() {
    const rnd = rng(71), d = image(132, 122, 110);
    noise(d, 14, rnd);
    const bh = 24, bw = 56;
    for (let row = 0; row < SIZE / bh; row++) {
        const off = (row % 2) * (bw / 2);
        for (let col = -1; col <= SIZE / bw; col++) {
            const x = col * bw + off, y = row * bh;
            const tone = 0.82 + rnd() * 0.34;
            for (let iy = 2; iy < bh - 2; iy++) for (let ix = 2; ix < bw - 2; ix++) {
                const bx = x + ix, by = y + iy;
                const c = [118 * tone + (rnd() - 0.5) * 10, 66 * tone + (rnd() - 0.5) * 8, 48 * tone + (rnd() - 0.5) * 6];
                put(d, bx, by, c, 1);
            }
            rect(d, x, y + bh - 2, bw, 2, [96, 88, 78], 0.7);
        }
        rect(d, 0, row * bh, SIZE, 2, [96, 88, 78], 0.7);
    }
    for (let i = 0; i < 26; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 26, [52, 40, 32], 0.04);
    return d;
}
function texHazard() {
    const d = image(196, 160, 44), rnd = rng(81);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const stripe = ((x + y) % 64) < 32;
        if (!stripe) put(d, x, y, [40, 40, 38], 1);
    }
    noise(d, 18, rnd);
    scratches(d, rnd, 46, [210, 180, 90], [20, 20, 20]);
    for (let i = 0; i < 14; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 4 + rnd() * 18, [70, 60, 40], 0.06);
    return d;
}
function texGrating() {
    const base = [34, 36, 38], rnd = rng(91), d = image(...base);
    noise(d, 8, rnd);
    for (let x = 0; x < SIZE; x += 16) {
        rect(d, x, 0, 5, SIZE, [92, 96, 100], 1);
        rect(d, x, 0, 2, SIZE, [122, 126, 130], 0.5);
    }
    for (let y = 0; y < SIZE; y += 16) {
        rect(d, 0, y, SIZE, 4, [72, 76, 80], 0.85);
        rect(d, 0, y, SIZE, 1, [116, 120, 124], 0.5);
    }
    for (let i = 0; i < 20; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 2 + rnd() * 8, [18, 18, 18], 0.3);
    return d;
}
function texWinFoundry() {
    const rnd = rng(101), d = image(210, 202, 184);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const t = y / SIZE;
        put(d, x, y, [232 - 34 * t, 222 - 40 * t, 196 - 44 * t], 1);
    }
    for (let i = 0; i < 14; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 10 + rnd() * 40, [246, 240, 224], 0.08);
    for (let i = 0; i < 20; i++) rect(d, rnd() * SIZE, 0, 1 + Math.floor(rnd() * 3), SIZE, [120, 112, 98], 0.04);
    noise(d, 8, rnd);
    rect(d, 0, 0, SIZE, 4, [86, 82, 74], 0.25);
    rect(d, 0, SIZE - 4, SIZE, 4, [86, 82, 74], 0.25);
    return d;
}
function texGlassTerminal() {
    const rnd = rng(111), d = image(150, 205, 230);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const t = y / SIZE;
        put(d, x, y, [168 - 54 * t, 214 - 44 * t, 232 - 58 * t], 1);
    }
    for (let i = 0; i < 16; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 12 + rnd() * 44, [248, 252, 255], 0.1);
    for (let i = 0; i < 10; i++) rect(d, rnd() * SIZE, 0, 2, SIZE, [96, 140, 160], 0.04);
    noise(d, 5, rnd);
    return d;
}
function texLamp() {
    const rnd = rng(121), d = image(250, 238, 212);
    noise(d, 7, rnd);
    disc(d, 128, 128, 120, [255, 246, 226], 0.5);
    return d;
}
function texEmber() {
    const rnd = rng(131), d = image(46, 20, 12);
    for (let i = 0; i < 40; i++) disc(d, 20 + rnd() * 216, 20 + rnd() * 216, 4 + rnd() * 24, [190 + rnd() * 60, 88 + rnd() * 50, 20], 0.22);
    for (let i = 0; i < 14; i++) {
        let x = rnd() * SIZE, y = rnd() * SIZE;
        for (let s = 0; s < 40; s++) { put(d, x, y, [255, 190, 80], 0.4); x += (rnd() - 0.5) * 3; y += (rnd() - 0.5) * 3; }
    }
    return d;
}
function texStain() {
    const rnd = rng(141), d = image(20, 18, 16, 0);
    for (let i = 0; i < 14; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 8 + rnd() * 40, [26, 24, 22], 0.08 + rnd() * 0.1);
    for (let i = 0; i < 260; i++) put(d, rnd() * SIZE, rnd() * SIZE, [30, 28, 26], 0.12);
    return d;
}
function texRubber() {
    const base = [44, 44, 46], rnd = rng(151), d = image(...base);
    noise(d, 10, rnd);
    for (let i = 0; i < 30; i++) rect(d, 0, rnd() * SIZE, SIZE, 1, [58, 58, 60], 0.05);
    scratches(d, rnd, 18, [78, 78, 80], [24, 24, 26]);
    return d;
}
function texPlaster() {
    const base = [212, 208, 200], rnd = rng(161), d = image(...base);
    noise(d, 9, rnd);
    for (let i = 0; i < 16; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 8 + rnd() * 40, [base[0] - 22, base[1] - 24, base[2] - 26], 0.025);
    scratches(d, rnd, 10, [230, 228, 222], [176, 172, 166]);
    return d;
}
function texWhiteSteel() {
    const base = [184, 189, 193], rnd = rng(171), d = image(...base);
    noise(d, 8, rnd);
    for (const p of [0, 128]) {
        rect(d, 0, p, SIZE, 2, [base[0] - 30, base[1] - 30, base[2] - 30], 0.45);
        rect(d, p, 0, 2, SIZE, [base[0] - 30, base[1] - 30, base[2] - 30], 0.45);
    }
    for (let gx = 24; gx < SIZE; gx += 48) for (let gy = 24; gy < SIZE; gy += 48) {
        disc(d, gx, gy, 1.6, [base[0] - 34, base[1] - 34, base[2] - 34], 0.5);
        disc(d, gx - 0.6, gy - 0.6, 0.9, [base[0] + 36, base[1] + 36, base[2] + 36], 0.4);
    }
    scratches(d, rnd, 14, [220, 224, 226], [150, 154, 158]);
    return d;
}
function texRoof() {
    const base = [128, 134, 139], rnd = rng(181), d = image(...base);
    noise(d, 10, rnd);
    for (let x = 0; x < SIZE; x += 16) {
        rect(d, x, 0, 3, SIZE, [base[0] - 34, base[1] - 34, base[2] - 34], 0.5);
        rect(d, x + 3, 0, 2, SIZE, [base[0] + 30, base[1] + 30, base[2] + 30], 0.3);
    }
    for (const p of [0, 128]) rect(d, 0, p, SIZE, 2, [base[0] - 40, base[1] - 40, base[2] - 40], 0.45);
    for (let i = 0; i < 18; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 30, [base[0] - 26, base[1] - 26, base[2] - 26], 0.04);
    return d;
}
function texBenchWood() {
    const base = [158, 114, 66], rnd = rng(191), d = image(...base);
    noise(d, 12, rnd);
    for (let y = 0; y < SIZE; y += 22) {
        rect(d, 0, y, SIZE, 3, [86, 58, 32], 0.6);
        rect(d, 0, y + 3, SIZE, 1, [196, 152, 100], 0.2);
        for (let i = 0; i < 14; i++) rect(d, rnd() * SIZE, y + 6 + rnd() * 12, 18 + rnd() * 70, 1, rnd() < 0.5 ? [124, 86, 48] : [186, 142, 90], 0.2);
    }
    return d;
}
function texFoliage() {
    const base = [48, 92, 50], rnd = rng(201), d = image(...base);
    noise(d, 24, rnd);
    for (let i = 0; i < 240; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 2 + rnd() * 7, rnd() < 0.5 ? [92, 146, 68] : [26, 58, 30], 0.3 + rnd() * 0.4);
    return d;
}
function texBoard() {
    const rnd = rng(211), d = image(16, 24, 36);
    rect(d, 0, 0, SIZE, 34, [28, 64, 104], 1);
    rect(d, 0, 34, SIZE, 3, [90, 130, 170], 0.5);
    for (let row = 0; row < 7; row++) {
        const y = 46 + row * 28;
        rect(d, 0, y + 24, SIZE, 1, [52, 70, 92], 0.7);
        for (let i = 0; i < 4; i++) {
            const x = 12 + i * 62, w = 18 + rnd() * 30;
            const c = i === 0 ? [232, 210, 132] : (i === 1 ? [120, 206, 150] : [226, 232, 238]);
            rect(d, x, y + 7, w, 8, c, 0.85);
        }
    }
    return d;
}
function texTeal() {
    const rnd = rng(221), d = image(30, 110, 118);
    noise(d, 12, rnd);
    for (let i = 0; i < 12; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 26, [16, 82, 92], 0.06);
    return d;
}
function texMarble() {
    const base = [204, 202, 196], rnd = rng(231), d = image(...base);
    noise(d, 8, rnd);
    for (let i = 0; i < 10; i++) {
        let x = rnd() * SIZE, y = rnd() * SIZE, ang = rnd() * Math.PI * 2;
        for (let s = 0; s < 120; s++) {
            put(d, x, y, rnd() < 0.6 ? [168, 166, 160] : [236, 234, 228], 0.14);
            ang += (rnd() - 0.5) * 0.25;
            x += Math.cos(ang) * 1.4; y += Math.sin(ang) * 1.4;
        }
    }
    return d;
}
function texBlueFloor() {
    const base = [34, 84, 144], rnd = rng(241), d = image(...base);
    noise(d, 10, rnd);
    for (const p of [0, 128]) {
        rect(d, 0, p, SIZE, 2, [20, 56, 102], 0.6);
        rect(d, p, 0, 2, SIZE, [20, 56, 102], 0.6);
        rect(d, 0, p + 2, SIZE, 1, [86, 136, 190], 0.25);
        rect(d, p + 2, 0, 1, SIZE, [86, 136, 190], 0.25);
    }
    for (let i = 0; i < 12; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 20 + rnd() * 70, [98, 156, 208], 0.05);
    for (let i = 0; i < 28; i++) rect(d, rnd() * SIZE, rnd() * SIZE, 3 + rnd() * 22, 1, [18, 52, 94], 0.18);
    return d;
}
function texLightFloor() {
    const base = [210, 206, 196], rnd = rng(251), d = image(...base);
    noise(d, 9, rnd);
    for (const p of [0, 128]) { rect(d, 0, p, SIZE, 2, [176, 172, 164], 0.5); rect(d, p, 0, 2, SIZE, [176, 172, 164], 0.5); }
    for (let i = 0; i < 16; i++) rect(d, rnd() * SIZE, rnd() * SIZE, 4 + rnd() * 30, 1, [164, 160, 152], 0.14);
    return d;
}
function texSand() {
    const base = [196, 168, 120], rnd = rng(261), d = image(...base);
    noise(d, 26, rnd);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
        const ripple = Math.sin((y / SIZE) * Math.PI * 2 * 9 + Math.sin((x / SIZE) * Math.PI * 2 * 2) * 1.4);
        shade(d, x, y, 0.94 + ripple * 0.045);
    }
    for (let i = 0; i < 120; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 1 + rnd() * 4, rnd() < 0.5 ? [150, 124, 86] : [224, 200, 154], 0.16);
    for (let i = 0; i < 18; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 8 + rnd() * 30, [176, 148, 104], 0.04);
    return d;
}
function texSandstone() {
    const base = [178, 144, 98], rnd = rng(271), d = image(...base);
    noise(d, 18, rnd);
    for (let y = 0; y < SIZE; y += 32) {
        rect(d, 0, y, SIZE, 3, [126, 98, 64], 0.5);
        rect(d, 0, y + 3, SIZE, 1, [214, 182, 132], 0.2);
        const off = (y / 32) % 2 ? 24 : 0;
        for (let x = off; x < SIZE; x += 64) rect(d, x, y, 2, 32, [138, 108, 72], 0.35);
    }
    for (let i = 0; i < 22; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 4 + rnd() * 22, rnd() < 0.5 ? [146, 116, 78] : [204, 172, 124], 0.05);
    scratches(d, rnd, 26, [214, 186, 142], [112, 86, 58]);
    return d;
}
function texAridWall() {
    const base = [188, 158, 116], rnd = rng(281), d = image(...base);
    noise(d, 16, rnd);
    for (let i = 0; i < 34; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 5 + rnd() * 28, rnd() < 0.5 ? [160, 130, 92] : [210, 184, 142], 0.05);
    for (let i = 0; i < 9; i++) {
        let x = rnd() * SIZE, y = rnd() * SIZE, ang = Math.PI / 2 + (rnd() - 0.5) * 0.5;
        for (let s = 0; s < 70; s++) {
            put(d, x, y, [126, 100, 70], 0.16);
            x += Math.cos(ang) * 1.2; y += Math.sin(ang) * 1.2;
            ang += (rnd() - 0.5) * 0.12;
        }
    }
    for (let y = 0; y < SIZE; y += 64) rect(d, 0, y, SIZE, 2, [146, 118, 82], 0.25);
    return d;
}
function texVertigoConcrete() {
    const base = [154, 154, 148], rnd = rng(291), d = image(...base);
    noise(d, 14, rnd);
    for (let x = 0; x < SIZE; x += 64) {
        rect(d, x, 0, 2, SIZE, [118, 118, 112], 0.35);
        rect(d, x + 2, 0, 1, SIZE, [190, 190, 182], 0.12);
    }
    for (let y = 0; y < SIZE; y += 64) rect(d, 0, y, SIZE, 2, [118, 118, 112], 0.28);
    for (let i = 0; i < 16; i++) disc(d, rnd() * SIZE, rnd() * SIZE, 6 + rnd() * 30, [104, 104, 100], 0.05);
    for (let i = 0; i < 10; i++) rect(d, rnd() * SIZE, rnd() * SIZE, 1 + rnd() * 2, 20 + rnd() * 80, [92, 92, 88], 0.08);
    scratches(d, rnd, 22, [196, 196, 190], [96, 96, 92]);
    return d;
}

const TEXTURES = {
    concreteDark: texConcreteDark,
    corrugated: texCorrugated,
    steel: texSteel,
    darkMetal: texDarkMetal,
    rust: texRust,
    wood: texWood,
    brick: texBrick,
    hazard: texHazard,
    grating: texGrating,
    winFoundry: texWinFoundry,
    glassTerminal: texGlassTerminal,
    lamp: texLamp,
    ember: texEmber,
    stain: texStain,
    rubber: texRubber,
    plaster: texPlaster,
    whiteSteel: texWhiteSteel,
    roof: texRoof,
    benchWood: texBenchWood,
    foliage: texFoliage,
    board: texBoard,
    teal: texTeal,
    marble: texMarble,
    blueFloor: texBlueFloor,
    lightFloor: texLightFloor,
    sand: texSand,
    sandstone: texSandstone,
    aridWall: texAridWall,
    vertigoConcrete: texVertigoConcrete
};

// ---------- Geometrie sammeln ----------
// mats: Name -> { texture | color, tile, transparent }
function createBuilder(mats) {
    const parts = new Map(); // Materialname -> { pos, nrm, idx, count }

    function part(name) {
        if (!mats[name]) throw new Error('Unbekanntes Material: ' + name);
        let p = parts.get(name);
        if (!p) { p = { name, pos: [], nrm: [], idx: [], count: 0 }; parts.set(name, p); }
        return p;
    }
    function tri(m, a, b, c, n) {
        const p = part(m);
        for (const v of [a, b, c]) p.pos.push(v[0], v[1], v[2]);
        for (let i = 0; i < 3; i++) p.nrm.push(n[0], n[1], n[2]);
        p.idx.push(p.count, p.count + 1, p.count + 2);
        p.count += 3;
    }
    function faceNormal(a, b, c) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        return [nx / len, ny / len, nz / len];
    }
    function quad(m, a, b, c, d, hint) {
        let n = faceNormal(a, b, c);
        if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
            const t = b; b = d; d = t;
            n = [-n[0], -n[1], -n[2]];
        }
        tri(m, a, b, c, n);
        tri(m, a, c, d, n);
    }
    function triFace(m, a, b, c, hint) {
        let n = faceNormal(a, b, c);
        if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
            const t = b; b = c; c = t;
            n = [-n[0], -n[1], -n[2]];
        }
        tri(m, a, b, c, n);
    }

    // Achsenparallele Box. Große Flächen werden in ≤ 4-m-Stücke geteilt: Der Server tastet
    // Wanddreiecke in 0,5-m-Schritten ab, ein 60-m-Dreieck wäre dafür zu teuer.
    function box(m, cx, cy, cz, sx, sy, sz) {
        const x0 = cx - sx / 2, x1 = cx + sx / 2;
        const y0 = cy - sy / 2, y1 = cy + sy / 2;
        const z0 = cz - sz / 2, z1 = cz + sz / 2;
        const seg = (n) => Math.max(1, Math.ceil(n / 4));
        const grid = (origin, u, v, nu, nv, hint) => {
            for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
                const p = (ci, cj) => [
                    origin[0] + u[0] * (ci / nu) + v[0] * (cj / nv),
                    origin[1] + u[1] * (ci / nu) + v[1] * (cj / nv),
                    origin[2] + u[2] * (ci / nu) + v[2] * (cj / nv)
                ];
                quad(m, p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), hint);
            }
        };
        grid([x0, y0, z1], [sx, 0, 0], [0, 0, -sz], seg(sx), seg(sz), [0, -1, 0]);
        grid([x0, y1, z0], [sx, 0, 0], [0, 0, sz], seg(sx), seg(sz), [0, 1, 0]);
        grid([x0, y0, z0], [sx, 0, 0], [0, sy, 0], seg(sx), seg(sy), [0, 0, -1]);
        grid([x0, y1, z1], [sx, 0, 0], [0, -sy, 0], seg(sx), seg(sy), [0, 0, 1]);
        grid([x0, y0, z0], [0, 0, sz], [0, sy, 0], seg(sz), seg(sy), [-1, 0, 0]);
        grid([x1, y0, z1], [0, 0, -sz], [0, sy, 0], seg(sz), seg(sy), [1, 0, 0]);
    }

    function floor(m, cx, cz, sx, sz, y = 0) {
        const seg = (n) => Math.max(1, Math.ceil(n / 4));
        const x0 = cx - sx / 2, z0 = cz - sz / 2;
        const nx = seg(sx), nz = seg(sz);
        const at = (i, j) => [x0 + (sx * i) / nx, y, z0 + (sz * j) / nz];
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            quad(m, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [0, 1, 0]);
        }
    }

    // Rampe: Keil, der von der Fußkante (Höhe 0) zur Oberkante (Höhe h) ansteigt.
    // dir = '+x' | '-x' | '+z' | '-z' (Richtung des Anstiegs), Fuß liegt bei (cx, cz).
    function ramp(m, cx, cz, width, run, h, dir, baseY = 0) {
        const axis = dir[1];
        const sign = dir[0] === '+' ? 1 : -1;
        const lateral = axis === 'x' ? [0, 0, 1] : [1, 0, 0];
        const along = axis === 'x' ? [sign, 0, 0] : [0, 0, sign];
        const at = (s, t, y) => [cx + lateral[0] * s + along[0] * t, baseY + y, cz + lateral[2] * s + along[2] * t];
        const w = width / 2;
        const A = at(-w, 0, 0), B = at(w, 0, 0);
        const C = at(-w, run, h), D = at(w, run, h);
        const E = at(-w, run, 0), F = at(w, run, 0);
        const segW = Math.max(1, Math.ceil(width / 4));
        const segR = Math.max(1, Math.ceil(run / 4));
        // Jedes Segment startet auf der Höhe des vorigen Segments (sonst entsteht eine Sägezahn-Rampe).
        for (let i = 0; i < segW; i++) for (let j = 0; j < segR; j++) {
            const t0 = (run * j) / segR, t1 = (run * (j + 1)) / segR;
            const y0 = (h * j) / segR, y1 = (h * (j + 1)) / segR;
            const s0 = -w + (width * i) / segW, s1 = -w + (width * (i + 1)) / segW;
            quad(m, at(s0, t0, y0), at(s1, t0, y0), at(s1, t1, y1), at(s0, t1, y1), [0, 1, 0]);
        }
        // Rückwand unter dem oberen Rand: 0,1 m niedriger als die Rampe, damit der 0,5-m-Voxel
        // auf Deckhöhe aufrundet und keine Lippe über das Deck ragt.
        const wallH = Math.max(0, h - 0.1);
        if (wallH > 0) quad(m, E, F, at(w, run, wallH), at(-w, run, wallH), [0, 0, sign]);
        triFace(m, A, E, C, [-lateral[0], 0, -lateral[2]]);
        triFace(m, B, F, D, [lateral[0], 0, lateral[2]]);
        quad(m, A, E, F, B, [0, -1, 0]);
    }

    // Flache Markierung knapp über dem Boden (Fahrbahnlinien, Ölflecken).
    function decal(m, cx, cz, sx, sz, y = 0.015) {
        quad(m, [cx - sx / 2, y, cz - sz / 2], [cx + sx / 2, y, cz - sz / 2],
            [cx + sx / 2, y, cz + sz / 2], [cx - sx / 2, y, cz + sz / 2], [0, 1, 0]);
    }

    // Freier Balken zwischen zwei Punkten (Fachwerk, Geländer, Rohrbrücken).
    function bar(m, a, b, w, h) {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) return;
        const dir = [dx / len, dy / len, dz / len];
        const upRef = Math.abs(dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
        let side = [dir[1] * upRef[2] - dir[2] * upRef[1], dir[2] * upRef[0] - dir[0] * upRef[2], dir[0] * upRef[1] - dir[1] * upRef[0]];
        const sl = Math.hypot(...side) || 1;
        side = [side[0] / sl, side[1] / sl, side[2] / sl];
        const up = [side[1] * dir[2] - side[2] * dir[1], side[2] * dir[0] - side[0] * dir[2], side[0] * dir[1] - side[1] * dir[0]];
        const hw = w / 2, hh = h / 2;
        const corner = (p, s, u) => [
            p[0] + side[0] * s * hw + up[0] * u * hh,
            p[1] + side[1] * s * hw + up[1] * u * hh,
            p[2] + side[2] * s * hw + up[2] * u * hh
        ];
        const a0 = corner(a, -1, -1), a1 = corner(a, 1, -1), a2 = corner(a, 1, 1), a3 = corner(a, -1, 1);
        const b0 = corner(b, -1, -1), b1 = corner(b, 1, -1), b2 = corner(b, 1, 1), b3 = corner(b, -1, 1);
        const neg = (v) => [-v[0], -v[1], -v[2]];
        quad(m, a1, a2, b2, b1, side);
        quad(m, a0, a3, b3, b0, neg(side));
        quad(m, a3, a2, b2, b3, up);
        quad(m, a0, a1, b1, b0, neg(up));
        quad(m, a0, a1, a2, a3, neg(dir));
        quad(m, b0, b1, b2, b3, dir);
    }

    function cyl(m, cx, cz, y0, y1, rBottom, seg = 12, rTop = rBottom) {
        const ring = (y, r) => {
            const out = [];
            for (let i = 0; i < seg; i++) {
                const t = (i / seg) * Math.PI * 2;
                out.push([cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]);
            }
            return out;
        };
        const lo = ring(y0, rBottom), hi = ring(y1, rTop);
        for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            const tm = ((i + 0.5) / seg) * Math.PI * 2;
            quad(m, lo[i], lo[j], hi[j], hi[i], [Math.cos(tm), 0, Math.sin(tm)]);
        }
        if (rBottom > 0.001) for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            triFace(m, [cx, y0, cz], lo[j], lo[i], [0, -1, 0]);
        }
        if (rTop > 0.001) for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            triFace(m, [cx, y1, cz], hi[i], hi[j], [0, 1, 0]);
        }
    }

    // Liegendes Rohr entlang x oder z.
    function pipe(m, axis, cx, cy, cz, r, len, seg = 10) {
        const ring = (s) => {
            const out = [];
            for (let i = 0; i < seg; i++) {
                const t = (i / seg) * Math.PI * 2;
                const u = Math.cos(t) * r, v = Math.sin(t) * r;
                out.push(axis === 'x' ? [cx + len * s, cy + v, cz + u] : [cx + u, cy + v, cz + len * s]);
            }
            return out;
        };
        const lo = ring(-0.5), hi = ring(0.5);
        for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            const tm = ((i + 0.5) / seg) * Math.PI * 2;
            const hint = axis === 'x' ? [0, Math.sin(tm), Math.cos(tm)] : [Math.cos(tm), Math.sin(tm), 0];
            quad(m, lo[i], lo[j], hi[j], hi[i], hint);
        }
        const c0 = axis === 'x' ? [cx - len / 2, cy, cz] : [cx, cy, cz - len / 2];
        const c1 = axis === 'x' ? [cx + len / 2, cy, cz] : [cx, cy, cz + len / 2];
        for (let i = 0; i < seg; i++) {
            const j = (i + 1) % seg;
            triFace(m, c0, lo[j], lo[i], axis === 'x' ? [-1, 0, 0] : [0, 0, -1]);
            triFace(m, c1, hi[i], hi[j], axis === 'x' ? [1, 0, 0] : [0, 0, 1]);
        }
    }

    function sphere(m, cx, cy, cz, rx, ry, rz, segU = 9, segV = 5) {
        const pt = (iu, iv) => {
            const u = (iu / segU) * Math.PI * 2;
            const v = -Math.PI / 2 + (iv / segV) * Math.PI;
            return [cx + Math.cos(v) * Math.cos(u) * rx, cy + Math.sin(v) * ry, cz + Math.cos(v) * Math.sin(u) * rz];
        };
        for (let iv = 0; iv < segV; iv++) for (let iu = 0; iu < segU; iu++) {
            const a = pt(iu, iv), b = pt(iu + 1, iv), c = pt(iu + 1, iv + 1), d = pt(iu, iv + 1);
            const mx = (a[0] + c[0]) / 2 - cx, my = (a[1] + c[1]) / 2 - cy, mz = (a[2] + c[2]) / 2 - cz;
            const ml = Math.hypot(mx, my, mz) || 1;
            quad(m, a, b, c, d, [mx / ml, my / ml, mz / ml]);
        }
    }

    // Treppe aus massiven Stufenblöcken. Die Steigung liegt unter stepHeight, der Boden-Raycast
    // findet die Trittflächen; die Seiten bleiben begehbar.
    function stairs(m, cx, cz, width, rise, run, steps, dir, baseY = 0) {
        const axis = dir[1];
        const sign = dir[0] === '+' ? 1 : -1;
        for (let i = 0; i < steps; i++) {
            const t = run * (i + 0.5);
            const top = baseY + rise * (i + 1);
            const px = cx + (axis === 'x' ? sign * t : 0);
            const pz = cz + (axis === 'z' ? sign * t : 0);
            box(m, px, top - (rise + 0.02) / 2, pz, axis === 'x' ? run : width, rise + 0.02, axis === 'z' ? run : width);
        }
    }

    // Geländer entlang einer Achse. y = Standfläche, h = Höhe über der Standfläche.
    function railing(m, x0, z0, x1, z1, y, h, post = 0.08) {
        const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
        const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
        if (len < 0.05) return;
        const dir = alongX ? Math.sign(x1 - x0) : Math.sign(z1 - z0);
        const n = Math.max(1, Math.round(len / 2));
        for (let i = 0; i <= n; i++) {
            const t = (i / n) * len;
            box(m, alongX ? x0 + dir * t : x0, y + h / 2, alongX ? z0 : z0 + dir * t, post, h, post);
        }
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        box(m, cx, y + h, cz, alongX ? len : post, 0.09, alongX ? post : len);
        box(m, cx, y + h * 0.53, cz, alongX ? len : post * 0.8, 0.06, alongX ? post * 0.8 : len);
    }

    function build() {
        const out = [];
        for (const p of parts.values()) out.push({
            name: p.name,
            positions: new Float32Array(p.pos),
            normals: new Float32Array(p.nrm),
            indices: new Uint32Array(p.idx),
            vertexCount: p.count
        });
        return out;
    }
    return { box, floor, ramp, decal, bar, cyl, pipe, sphere, stairs, railing, quad, triFace, build };
}

// ---------- GLB schreiben ----------
function srgbToLinear(v) {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function colorFactor(hex) {
    return [srgbToLinear((hex >> 16) & 255), srgbToLinear((hex >> 8) & 255), srgbToLinear(hex & 255), 1];
}

function writeGlb(file, parts, mats) {
    const gltf = {
        asset: { version: '2.0', generator: 'fps-game arena builder' },
        extensionsUsed: ['KHR_materials_unlit'],
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0, name: 'arena' }],
        meshes: [{ name: 'arena', primitives: [] }],
        materials: [],
        images: [],
        textures: [],
        samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
        buffers: [{ byteLength: 0 }],
        bufferViews: [],
        accessors: []
    };
    const chunks = [];
    let byteLength = 0;
    const addBufferView = (buffer, target) => {
        while (byteLength % 4) { chunks.push(Buffer.alloc(1)); byteLength++; }
        const view = { buffer: 0, byteOffset: byteLength, byteLength: buffer.length };
        if (target) view.target = target;
        gltf.bufferViews.push(view);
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
            for (let i = 0; i < array.length; i += components) for (let k = 0; k < components; k++) {
                min[k] = Math.min(min[k], array[i + k]);
                max[k] = Math.max(max[k], array[i + k]);
            }
            accessor.min = min;
            accessor.max = max;
        }
        gltf.accessors.push(accessor);
        return gltf.accessors.length - 1;
    };

    const imageCache = new Map();
    const textureCache = new Map();
    function textureIndex(texName) {
        if (textureCache.has(texName)) return textureCache.get(texName);
        let image = imageCache.get(texName);
        if (image === undefined) {
            const painter = TEXTURES[texName];
            if (!painter) throw new Error('Unbekannte Textur: ' + texName);
            const png = encodePng(painter());
            image = gltf.images.push({ bufferView: addBufferView(png), mimeType: 'image/png' }) - 1;
            imageCache.set(texName, image);
        }
        const index = gltf.textures.push({ sampler: 0, source: image }) - 1;
        textureCache.set(texName, index);
        return index;
    }

    for (const part of parts) {
        const def = mats[part.name];
        const position = addVec(part.positions, 3, true);
        const normal = addVec(part.normals, 3, false);
        // UVs aus der Weltposition: Texturen wiederholen sich in Metern statt auf einem Dreieck zu kleben.
        const tile = def.tile || 4;
        const uvs = new Float32Array((part.positions.length / 3) * 2);
        for (let i = 0, j = 0; i < part.positions.length; i += 3, j += 2) {
            const x = part.positions[i], y = part.positions[i + 1], z = part.positions[i + 2];
            const nx = Math.abs(part.normals[i]), ny = Math.abs(part.normals[i + 1]), nz = Math.abs(part.normals[i + 2]);
            // glTF-Texturen liegen mit v=0 an der Bildoberkante; deshalb läuft v nach unten.
            if (ny > 0.7) { uvs[j] = x / tile; uvs[j + 1] = z / tile; }
            else if (nx >= nz) { uvs[j] = z / tile; uvs[j + 1] = -y / tile; }
            else { uvs[j] = x / tile; uvs[j + 1] = -y / tile; }
        }
        const uv = addVec(uvs, 2, false);
        const indexBuffer = Buffer.from(part.indices.buffer, part.indices.byteOffset, part.indices.byteLength);
        const indexView = addBufferView(indexBuffer, 34963);
        gltf.accessors.push({ bufferView: indexView, componentType: 5125, count: part.indices.length, type: 'SCALAR' });
        const indices = gltf.accessors.length - 1;

        const material = {
            name: part.name,
            pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1 },
            extensions: { KHR_materials_unlit: {} },
            doubleSided: true
        };
        if (def.texture) {
            material.pbrMetallicRoughness.baseColorTexture = { index: textureIndex(def.texture) };
        } else {
            material.pbrMetallicRoughness.baseColorFactor = colorFactor(def.color || 0x808080);
        }
        if (def.transparent) { material.alphaMode = 'BLEND'; material.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 1]; }
        gltf.materials.push(material);
        gltf.meshes[0].primitives.push({
            attributes: { POSITION: position, NORMAL: normal, TEXCOORD_0: uv },
            indices,
            material: gltf.materials.length - 1,
            mode: 4
        });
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

// ---------- Materialien ----------
const FOUNDRY_MATS = {
    floor: { texture: 'concreteDark', tile: 5 },
    wall: { texture: 'corrugated', tile: 4.5 },
    steel: { texture: 'steel', tile: 3 },
    dark: { texture: 'darkMetal', tile: 2.5 },
    rust: { texture: 'rust', tile: 2.5 },
    wood: { texture: 'wood', tile: 1.6 },
    brick: { texture: 'brick', tile: 2.6 },
    hazard: { texture: 'hazard', tile: 1.2 },
    grate: { texture: 'grating', tile: 1.2 },
    glass: { texture: 'winFoundry', tile: 6 },
    lamp: { texture: 'lamp', tile: 1.2 },
    ember: { texture: 'ember', tile: 2.5 },
    stain: { texture: 'stain', tile: 8, transparent: true },
    rubber: { texture: 'rubber', tile: 1.6 },
    board: { texture: 'board', tile: 3 },
    red: { color: 0x7e1d16, tile: 2 },
    teal: { color: 0x1d4d50, tile: 2 }
};

const TERMINAL_MATS = {
    floor: { texture: 'blueFloor', tile: 5 },
    floorLight: { texture: 'lightFloor', tile: 4 },
    wall: { texture: 'plaster', tile: 5 },
    steel: { texture: 'whiteSteel', tile: 3 },
    dark: { texture: 'darkMetal', tile: 2.5 },
    glass: { texture: 'glassTerminal', tile: 6 },
    roof: { texture: 'roof', tile: 3.5 },
    wood: { texture: 'benchWood', tile: 1.4 },
    stone: { texture: 'marble', tile: 3 },
    teal: { texture: 'teal', tile: 3 },
    lamp: { texture: 'lamp', tile: 1.2 },
    hazard: { texture: 'hazard', tile: 1.2 },
    rubber: { texture: 'rubber', tile: 1.6 },
    foliage: { texture: 'foliage', tile: 1.5 },
    board: { texture: 'board', tile: 3 },
    frame: { color: 0x39414a, tile: 2 },
    red: { color: 0x8e2a22, tile: 2 },
    stain: { texture: 'stain', tile: 8, transparent: true }
};

const DUST2_MATS = {
    floor: { texture: 'sand', tile: 6 },
    wall: { texture: 'sandstone', tile: 5 },
    stone: { texture: 'sandstone', tile: 3 },
    sand: { texture: 'sand', tile: 3 },
    adobe: { texture: 'aridWall', tile: 4 },
    wood: { texture: 'wood', tile: 1.6 },
    dark: { texture: 'darkMetal', tile: 2.5 },
    steel: { texture: 'steel', tile: 3 },
    rust: { texture: 'rust', tile: 2.5 },
    glass: { texture: 'glassTerminal', tile: 6 },
    lamp: { texture: 'lamp', tile: 1.2 },
    hazard: { texture: 'hazard', tile: 1.2 },
    foliage: { texture: 'foliage', tile: 1.5 },
    stain: { texture: 'stain', tile: 8, transparent: true },
    red: { color: 0x6e241c, tile: 2 },
    blue: { color: 0x24465e, tile: 2 }
};

const VERTIGO_MATS = {
    floor: { texture: 'vertigoConcrete', tile: 5 },
    floorLight: { texture: 'lightFloor', tile: 4 },
    wall: { texture: 'plaster', tile: 5 },
    concrete: { texture: 'vertigoConcrete', tile: 4 },
    stone: { texture: 'sandstone', tile: 3 },
    sand: { texture: 'sand', tile: 3 },
    yellow: { color: 0x8f741c, tile: 2 },
    white: { color: 0xc9c9c2, tile: 2 },
    blue: { color: 0x24465e, tile: 2 },
    steel: { texture: 'whiteSteel', tile: 3 },
    dark: { texture: 'darkMetal', tile: 2.5 },
    glass: { texture: 'glassTerminal', tile: 6 },
    roof: { texture: 'roof', tile: 3.5 },
    wood: { texture: 'benchWood', tile: 1.4 },
    hazard: { texture: 'hazard', tile: 1.2 },
    grate: { texture: 'grating', tile: 1.2 },
    lamp: { texture: 'lamp', tile: 1.2 },
    rubber: { texture: 'rubber', tile: 1.6 },
    red: { color: 0x7a241e, tile: 2 },
    rust: { texture: 'rust', tile: 2.5 },
    stain: { texture: 'stain', tile: 8, transparent: true }
};

const ARID_MATS = {
    floor: { texture: 'sand', tile: 6 },
    wall: { texture: 'aridWall', tile: 4.5 },
    stone: { texture: 'sandstone', tile: 3 },
    concrete: { texture: 'lightFloor', tile: 4 },
    metal: { texture: 'steel', tile: 3 },
    crate: { texture: 'wood', tile: 1.4 },
    wood: { texture: 'wood', tile: 1.6 },
    dark: { texture: 'darkMetal', tile: 2.5 },
    rust: { texture: 'rust', tile: 2.5 },
    glass: { texture: 'glassTerminal', tile: 6 },
    lamp: { texture: 'lamp', tile: 1.2 },
    hazard: { texture: 'hazard', tile: 1.2 },
    foliage: { texture: 'foliage', tile: 1.5 },
    teal: { texture: 'teal', tile: 3 },
    stain: { texture: 'stain', tile: 8, transparent: true }
};

// ---------- Karte 1: Foundry (Stahlwerk) ----------
function buildFoundry() {
    const b = createBuilder(FOUNDRY_MATS);

    // --- Hülle: Haupthalle (64 x 48) und Westannex (30 x 48) ---
    b.floor('floor', 0, 0, 64, 48);
    b.floor('floor', -47, 0, 30, 48);
    b.box('wall', -15, 6, -23.7, 94.6, 12, 0.6);        // Nordwand über beide Hallen
    b.box('wall', -15, 6, 23.7, 94.6, 12, 0.6);         // Südwand
    b.box('wall', 31.7, 6, 0, 0.6, 12, 47.4);           // Ostwand
    b.box('wall', -61.7, 5, 0, 0.6, 10, 47.4);          // Westwand des Annex
    // Trennwand zwischen den Hallen, mit zwei 7 m breiten Durchgängen (z = -10 und z = 12).
    b.box('wall', -31.7, 6, -18.6, 0.6, 12, 10.2);
    b.box('wall', -31.7, 6, 1.0, 0.6, 12, 15.0);
    b.box('wall', -31.7, 6, 19.6, 0.6, 12, 8.2);
    for (const z of [-10, 12]) b.box('wall', -31.7, 8.5, z, 0.7, 7.0, 7.0);   // Sturz über dem Durchgang

    // Sockelleisten und Pfeiler
    for (const z of [-23.35, 23.35]) b.box('dark', -15, 0.22, z, 92.8, 0.44, 0.14);
    for (const x of [-61.35, 31.35]) b.box('dark', x, 0.22, 0, 0.14, 0.44, 46.8);
    for (const x of [-56, -48, -40, -28, -20, -12, -4, 4, 12, 20, 28]) for (const z of [-23.15, 23.15]) b.box('steel', x, 6, z, 0.7, 12, 0.5);
    for (const z of [-20, -12, -4, 4, 12, 20]) b.box('steel', 31.15, 6, z, 0.5, 12, 0.7);
    for (const z of [-20, -4, 4, 20]) b.box('steel', -31.15, 6, z, 0.5, 12, 0.7);
    for (const z of [-20, -12, -4, 4, 12, 20]) b.box('steel', -61.15, 5, z, 0.5, 10, 0.7);

    // --- Dach des Westannex: niedriger, mit durchgehendem Lichtband ---
    b.box('steel', -56.4, 9.85, 0, 10.6, 0.3, 47.4);
    b.box('steel', -37.8, 9.85, 0, 10.6, 0.3, 47.4);
    b.box('glass', -47, 9.8, 0, 8.6, 0.16, 47.4);
    for (const z of [-20, -12, -4, 4, 12, 20]) {
        b.bar('dark', [-61.4, 9.7, z], [-32, 9.7, z], 0.22, 0.26);
        b.box('steel', -47, 4.85, z, 0.35, 9.7, 0.35);
    }
    for (let z = -22; z <= 22; z += 4) b.box('dark', -47, 9.98, z, 8.6, 0.1, 0.12);

    // Obere Fensterbänder (Tageslicht in der Halle)
    for (const side of [-1, 1]) {
        const zc = side * 23.34, zf = side * 23.24;
        for (const cx of [-24, -16, -8, 0, 8, 16, 24]) {
            b.box('glass', cx, 9.4, zc, 6.6, 2.4, 0.1);
            b.box('steel', cx, 8.12, zf, 7.0, 0.18, 0.22);
            b.box('steel', cx, 10.68, zf, 7.0, 0.18, 0.22);
            for (const mx of [-2.2, 0, 2.2]) b.box('steel', cx + mx, 9.4, zf, 0.1, 2.4, 0.2);
        }
        const xc = side * 31.34, xf = side * 31.24;
        for (const cz of [-16, -8, 0, 8, 16]) {
            b.box('glass', xc, 9.4, cz, 0.1, 2.4, 6.6);
            b.box('steel', xf, 8.12, cz, 0.22, 0.18, 7.0);
            b.box('steel', xf, 10.68, cz, 0.22, 0.18, 7.0);
            for (const mz of [-2.2, 0, 2.2]) b.box('steel', xf, 9.4, cz + mz, 0.2, 2.4, 0.1);
        }
    }

    // --- Dach mit Lichtband und Fachwerk ---
    b.box('steel', 0, 11.7, -12.8, 62.8, 0.25, 21.2);
    b.box('steel', 0, 11.7, 12.8, 62.8, 0.25, 21.2);
    b.box('steel', -29.7, 11.7, 0, 3.4, 0.25, 4.4);
    b.box('steel', 29.7, 11.7, 0, 3.4, 0.25, 4.4);
    b.box('glass', 0, 11.7, 0, 56, 0.16, 4.4);
    for (const z of [-2.2, 2.2]) b.box('dark', 0, 11.82, z, 56.4, 0.18, 0.18);
    for (let x = -26; x <= 26; x += 4) b.box('dark', x, 11.82, 0, 0.12, 0.16, 4.4);
    for (const x of [-28, -20, -12, -4, 4, 12, 20, 28]) {
        b.bar('dark', [x, 9.9, -23], [x, 9.9, 23], 0.22, 0.22);
        b.bar('dark', [x, 11.45, -23], [x, 11.45, 23], 0.16, 0.16);
        for (let z = -21; z <= 21; z += 4) b.bar('dark', [x, 9.95, z], [x, 11.45, z], 0.12, 0.12);
        for (let z = -19; z <= 19; z += 8) {
            b.bar('dark', [x, 9.95, z], [x, 11.45, z + 4], 0.1, 0.1);
            b.bar('dark', [x, 9.95, z + 4], [x, 11.45, z + 8], 0.1, 0.1);
        }
    }

    // Hängelampen
    for (const x of [-20, 0, 20]) for (const z of [-9, 9]) {
        b.bar('dark', [x, 11.4, z], [x, 7.95, z], 0.05, 0.05);
        b.cyl('dark', x, z, 7.5, 7.95, 0.58, 10, 0.18);
        b.cyl('lamp', x, z, 7.44, 7.5, 0.34, 12);
    }

    // --- Portalkran ---
    for (const z of [-6.5, 6.5]) b.bar('steel', [-30, 8.5, z], [30, 8.5, z], 0.22, 0.26);
    b.bar('steel', [-8, 8.8, -23], [-8, 8.8, 23], 0.5, 0.62);
    for (const z of [-6.5, 6.5]) b.box('dark', -8, 8.55, z, 2.4, 0.7, 1.0);
    b.box('dark', -8, 9.35, 2, 1.5, 0.6, 1.4);
    b.bar('dark', [-8, 9.05, 2], [-8, 5.7, 2], 0.05, 0.05);
    b.box('steel', -8, 5.55, 2, 0.5, 0.5, 0.36);
    b.box('hazard', -8, 5.25, 2, 0.3, 0.14, 0.24);

    // --- Deck mit zwei Rampen ---
    b.box('steel', 0, 2.85, 0, 14, 0.3, 14);
    for (const x of [-5, 5]) for (const z of [-5, 5]) b.box('dark', x, 1.35, z, 1, 2.7, 1);
    b.ramp('steel', 0, -15, 5, 8, 3.0, '+z');
    b.ramp('steel', 0, 15, 5, 8, 3.0, '-z');

    // Geländer mit Lücken für Rampen und Treppe
    b.railing('steel', -7, -7, -7, 7, 3.0, 1.1);
    b.railing('steel', 7, -7, 7, -1.5, 3.0, 1.1);
    b.railing('steel', 7, 1.5, 7, 7, 3.0, 1.1);
    b.railing('steel', -7, -7, -2.5, -7, 3.0, 1.1);
    b.railing('steel', 2.5, -7, 7, -7, 3.0, 1.1);
    b.railing('steel', -7, 7, -2.5, 7, 3.0, 1.1);
    b.railing('steel', 2.5, 7, 7, 7, 3.0, 1.1);
    for (const z of [-6.7, 6.7]) b.box('hazard', 0, 3.02, z, 13.4, 0.03, 0.24);
    for (const x of [-6.7, 6.7]) b.box('hazard', x, 3.02, 0, 0.24, 0.03, 13.4);
    b.decal('hazard', 0, -15.45, 5.6, 0.5);
    b.decal('hazard', 0, 15.45, 5.6, 0.5);

    // Handläufe an den Rampen (schräg)
    const slopeRailZ = (x, zA, zB, yA, yB) => {
        b.bar('steel', [x, yA + 1.0, zA], [x, yB + 1.0, zB], 0.09, 0.09);
        b.bar('steel', [x, yA + 0.55, zA], [x, yB + 0.55, zB], 0.06, 0.06);
        for (let i = 0; i <= 3; i++) {
            const t = i / 3, y = yA + (yB - yA) * t, z = zA + (zB - zA) * t;
            b.box('steel', x, y + 0.5, z, 0.08, 1.0, 0.08);
        }
    };
    slopeRailZ(-2.55, -15, -7, 0, 3);
    slopeRailZ(2.55, -15, -7, 0, 3);
    slopeRailZ(-2.55, 15, 7, 0, 3);
    slopeRailZ(2.55, 15, 7, 0, 3);

    // --- Umlaufsteg an der Ostwand, Brücke und drei Treppen ---
    b.box('grate', 29.9, 4.9, 0, 2.6, 0.2, 24);
    for (const z of [-10, -4, 2, 8]) b.box('steel', 30.2, 2.4, z, 0.34, 4.8, 0.34);
    b.railing('steel', 28.6, -12, 28.6, -9.3, 5.0, 1.1);
    b.railing('steel', 28.6, -6.7, 28.6, -1.5, 5.0, 1.1);
    b.railing('steel', 28.6, 1.5, 28.6, 12, 5.0, 1.1);
    b.railing('steel', 28.6, -12, 31.2, -12, 5.0, 1.1);
    b.railing('steel', 28.6, 12, 31.2, 12, 5.0, 1.1);

    b.box('grate', 17.8, 4.9, 0, 21.6, 0.2, 3.0);
    b.railing('steel', 7, -1.5, 28.6, -1.5, 5.0, 1.1);
    b.railing('steel', 7, 1.5, 8.7, 1.5, 5.0, 1.1);
    b.railing('steel', 11.3, 1.5, 28.6, 1.5, 5.0, 1.1);

    // Treppe Deck -> Brücke
    b.stairs('steel', 2.2, 0, 2.8, 0.25, 0.6, 8, '+x', 3.0);
    for (const z of [-1.4, 1.4]) {
        b.bar('steel', [2.2, 4.05, z], [7.0, 6.05, z], 0.09, 0.09);
        b.bar('steel', [2.2, 3.6, z], [7.0, 5.6, z], 0.06, 0.06);
        for (let i = 0; i <= 3; i++) {
            const t = i / 3;
            b.box('steel', 2.2 + 4.8 * t, 3.5 + 2.0 * t + 0.5, z, 0.08, 1.0, 0.08);
        }
    }

    // Treppe Brücke -> Boden
    b.stairs('steel', 10, 11.5, 2.6, 0.25, 0.5, 20, '-z');
    for (const x of [8.7, 11.3]) {
        b.bar('steel', [x, 1.05, 11.5], [x, 6.05, 1.5], 0.09, 0.09);
        b.bar('steel', [x, 0.6, 11.5], [x, 5.6, 1.5], 0.06, 0.06);
        for (let i = 0; i <= 4; i++) {
            const t = i / 4;
            b.box('steel', x, 1.0 + 5.0 * t + 0.5, 11.5 - 10 * t, 0.08, 1.0, 0.08);
        }
    }

    // Treppe Umlaufsteg -> Boden
    b.stairs('steel', 18.6, -8, 2.6, 0.25, 0.5, 20, '+x');
    for (const z of [-9.3, -6.7]) {
        b.bar('steel', [18.6, 1.05, z], [28.6, 6.05, z], 0.09, 0.09);
        b.bar('steel', [18.6, 0.6, z], [28.6, 5.6, z], 0.06, 0.06);
        for (let i = 0; i <= 4; i++) {
            const t = i / 4;
            b.box('steel', 18.6 + 10 * t, 1.0 + 5.0 * t + 0.5, z, 0.08, 1.0, 0.08);
        }
    }

    // --- Schmelzofen mit Kamin (Nordwesten) ---
    b.box('steel', -18.5, 0.25, -19.6, 8, 0.5, 6);
    b.box('brick', -18.5, 3.4, -19.8, 7, 6.3, 5.6);
    b.box('dark', -18.5, 2.0, -16.95, 3.6, 3.9, 0.24);
    b.box('ember', -18.5, 2.0, -16.79, 2.9, 3.1, 0.08);
    b.box('steel', -18.5, 4.05, -16.9, 3.9, 0.24, 0.4);
    b.box('brick', -21, 7.2, -20.5, 3.6, 1.6, 3.6);
    b.cyl('brick', -21, -20.5, 7.9, 15.4, 1.25, 14);
    for (const y of [9.3, 11.3, 13.3, 15.1]) b.cyl('dark', -21, -20.5, y, y + 0.14, 1.36, 14);
    b.cyl('dark', -21, -20.5, 15.4, 15.7, 1.5, 14, 1.1);
    b.pipe('rust', 'x', -12.5, 6.6, -20.5, 0.28, 11);
    for (const x of [-17, -12, -8]) b.pipe('steel', 'x', x, 6.6, -20.5, 0.36, 0.16);
    b.pipe('rust', 'z', -6.8, 5.2, -20.5, 0.2, 5);
    b.box('steel', -15.2, 1.4, -17.1, 1.2, 2.0, 0.4);
    for (const [dx, col] of [[-0.3, 'red'], [0, 'hazard'], [0.3, 'lamp']]) b.box(col, -15.2 + dx, 1.9, -16.86, 0.14, 0.14, 0.06);

    // --- Walzstraße (Nordosten) ---
    b.box('steel', 18, 0.5, -19.5, 10.4, 1.0, 5.4);
    for (const x of [15, 18, 21]) b.pipe('steel', 'z', x, 1.55, -19.5, 0.5, 4.8, 10);
    for (const z of [-21.6, -17.4]) b.box('dark', 18, 1.7, z, 10.4, 2.4, 0.6);
    b.box('dark', 24.4, 1.4, -20.9, 2.2, 2.4, 2.2);
    b.box('hazard', 24.4, 2.66, -20.9, 2.3, 0.2, 2.3);
    b.box('steel', 12.2, 1.2, -17.4, 1.0, 2.2, 0.5);
    b.railing('steel', 13, -16.6, 23, -16.6, 0, 1.1);

    // --- Container (Südwesten) ---
    for (const [x, y, z, m] of [[-19.5, 1.3, 15.5, 'rust'], [-19.5, 3.9, 15.5, 'teal'], [-13, 1.3, 18.6, 'rust']]) {
        b.box(m, x, y, z, 6, 2.6, 2.6);
        b.box('dark', x, y, z + 1.32, 5.6, 0.16, 0.08);
        for (const dx of [-1.8, -0.6, 0.6, 1.8]) b.box('dark', x + dx, y, z + 1.34, 0.1, 2.4, 0.06);
    }

    // --- Kisten, Paletten, Fässer ---
    const crate = (x, y, z, s = 2) => {
        b.box('wood', x, y + s / 2, z, s, s, s);
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box('dark', x + dx * (s / 2 - 0.06), y + s / 2, z + dz * (s / 2 - 0.06), 0.12, s, 0.12);
    };
    const pallet = (x, z, y = 0) => {
        for (const dz of [-0.55, 0, 0.55]) b.box('wood', x, y + 0.12, z + dz, 1.7, 0.07, 0.36);
        for (const dx of [-0.65, 0.65]) b.box('wood', x + dx, y + 0.055, z, 0.16, 0.11, 1.7);
    };
    const barrel = (x, z, m = 'rust') => {
        b.cyl(m, x, z, 0, 0.95, 0.42, 10);
        b.cyl('dark', x, z, 0.86, 0.91, 0.45, 10);
        b.cyl('dark', x, z, 0.24, 0.29, 0.45, 10);
    };
    for (const [x, z, s] of [[18, 12, 2], [21.1, 12, 2], [18, 15.1, 2], [21.1, 15.1, 2]]) crate(x, 0, z, s);
    crate(19.5, 0, 13.5, 2);
    crate(19.5, 2, 13.5, 2);
    crate(4, 0, 21, 2); crate(6.2, 0, 21, 2); crate(5.1, 0, 23.2, 2);
    crate(-12, 0, -19.5, 2); crate(-14.2, 0, -19.5, 1.6);
    for (const [x, z] of [[-27, 3], [-27, 4.1], [-25.9, 3.55], [-27, 5.2], [23, -8], [24.1, -8], [23, -9.1], [-8, 20], [-6.9, 20], [-8, 21.1]]) barrel(x, z);
    pallet(16, 18.6); pallet(16, 18.6, 0.2); pallet(22.4, 16.4); pallet(-22.5, -8.5); pallet(-24.2, -8.5);

    // --- Werkstatt und Details an der Südwand ---
    b.box('steel', 14, 0.92, 22.5, 3.2, 0.12, 1.0);
    for (const x of [12.6, 15.4]) b.box('dark', x, 0.45, 22.5, 0.14, 0.9, 0.9);
    b.box('red', 15.2, 1.08, 22.5, 0.5, 0.28, 0.28);
    b.box('dark', 13.4, 1.1, 22.4, 0.6, 0.3, 0.3);
    b.box('steel', 14, 1.85, 23.05, 3.2, 1.5, 0.08);
    for (const [dx, dy, m] of [[-1.1, 0.3, 'dark'], [-0.5, 0.1, 'red'], [0.2, 0.35, 'steel'], [0.9, 0.15, 'dark']]) b.box(m, 14 + dx, 1.85 + dy, 22.96, 0.22, dy + 0.3, 0.06);
    for (const x of [24.6, 26, 27.4, 28.8]) {
        b.box('steel', x, 1.05, 22.85, 1.3, 2.1, 0.6);
        b.box('dark', x, 1.05, 22.54, 0.08, 1.8, 0.02);
        b.box('dark', x, 1.85, 22.54, 0.5, 0.05, 0.02);
    }
    for (const [x, z] of [[-2, 22.9], [20, 22.9]]) {
        b.box('red', x, 1.1, z, 0.36, 0.7, 0.24);
        b.box('dark', x, 0.55, z, 0.5, 0.1, 0.3);
    }

    // Zusätzliche Requisiten an der Nordwand
    for (const [x, z] of [[-9, -19.5], [-10.1, -19.5], [-9, -20.6], [6, -21]]) b.cyl('rust', x, z, 0, 0.95, 0.42, 10);
    crate(1.5, 0, -21); crate(3.7, 0, -21);
    b.box('hazard', -18.5, 3.5, -23.25, 5.0, 0.6, 0.1);
    b.box('hazard', 18, 3.7, -23.25, 5.0, 0.6, 0.1);
    b.box('red', -13.4, 1.4, -23.2, 0.8, 1.0, 0.2);
    b.box('red', 11.6, 1.4, -23.2, 0.8, 1.0, 0.2);
    crate(-4.5, 0, 3.5, 1.6);
    b.cyl('teal', 4.6, 4.4, 0, 0.95, 0.42, 10);

    // --- Gabelstapler und Kabeltrommeln ---
    b.box('hazard', 16, 0.7, 3.6, 1.8, 0.95, 2.6);
    b.box('dark', 16, 1.3, 2.7, 1.5, 0.55, 0.9);
    b.box('dark', 16, 1.75, 2.35, 1.5, 0.8, 0.12);
    b.box('steel', 15.4, 1.6, 5.1, 0.16, 3.2, 0.2);
    b.box('steel', 16.6, 1.6, 5.1, 0.16, 3.2, 0.2);
    b.box('steel', 16, 3.15, 5.1, 1.5, 0.16, 0.2);
    b.box('steel', 16, 0.12, 6.4, 1.5, 0.1, 2.4);
    for (const z of [2.8, 4.4]) b.pipe('rubber', 'x', 16, 0.36, z, 0.36, 2.0, 10);
    b.pipe('wood', 'x', 23.5, 0.95, 5.0, 0.95, 1.7, 14);
    b.pipe('dark', 'x', 23.5, 0.95, 5.0, 0.2, 1.85, 8);
    b.pipe('wood', 'x', 25.5, 0.95, 8.5, 0.95, 1.7, 14);
    b.pipe('dark', 'x', 25.5, 0.95, 8.5, 0.2, 1.85, 8);
    b.box('steel', 14, 0.55, -4.5, 1.5, 1.1, 0.8);
    b.box('dark', 14, 1.1, -4.5, 1.55, 0.06, 0.85);
    for (const dx of [-0.55, 0.55]) b.pipe('rubber', 'x', 14 + dx, 0.12, -4.5, 0.12, 0.1, 8);

    // --- Rohre, Kanäle und Kabel an den Wänden ---
    for (const y of [8.0, 8.55, 9.1]) b.pipe('rust', 'z', -30.9, y, 0, 0.18, 44);
    for (const y of [8.0, 8.55, 9.1]) for (let z = -20; z <= 20; z += 6) b.pipe('steel', 'z', -30.9, y, z, 0.24, 0.14);
    b.box('steel', 0, 9.6, -22.6, 44, 0.9, 1.1);
    for (const x of [-18, -6, 6, 18]) b.box('dark', x, 9.15, -22.6, 0.9, 0.1, 1.2);
    for (const z of [-18, -10, 8, 16]) b.box('dark', 30.9, 7.4, z, 0.3, 0.18, 0.3);
    b.box('dark', 31.0, 7.4, 0, 0.2, 0.12, 36);
    for (const y of [4.4, 4.7]) b.box('dark', -30.9, y, 0, 0.16, 0.12, 34);

    // --- Bodenmarkierungen, Gitter und Flecken ---
    b.decal('grate', 0, 0, 0.7, 58, 0.012);
    for (const x of [-8.8, 8.8]) b.decal('hazard', x, 0, 0.2, 17, 0.014);
    b.decal('stain', -22, -4, 5, 4);
    b.decal('stain', 5, 14, 6, 4.5);
    b.decal('stain', 20, -5, 4, 3.2);
    b.decal('stain', -3, -19, 4, 3);
    b.decal('stain', 12, 6.5, 3.2, 2.4);

    // --- Westannex: Verladerampe, Regale, Laufsteg und Werkstatt ---
    // Rampe an der Westwand (1,1 m hoch), damit die Rolltore und Palettenstellplätze stimmen.
    b.box('steel', -58.7, 0.55, -2, 5.2, 1.1, 32);
    b.stairs('steel', -58.7, 14, 5.2, 0.157, 0.5, 7, '+z');
    for (const x of [-61.2, -56.2]) {
        b.bar('steel', [x, 2.2, 14], [x, 2.2, 17.5], 0.09, 0.09);
        b.box('steel', x, 1.65, 14.1, 0.09, 1.1, 0.09);
        b.box('steel', x, 1.65, 17.4, 0.09, 1.1, 0.09);
    }
    b.box('hazard', -58.7, 1.12, 14.0, 5.0, 0.04, 0.2);
    // Drei geschlossene Rolltore mit Führungsschienen.
    for (const z of [-12, 0, 12]) {
        b.box('rubber', -61.35, 3.3, z, 0.12, 4.4, 5.6);
        for (let y = 1.35; y < 5.4; y += 0.42) b.box('dark', -61.28, y, z, 0.06, 0.07, 5.3);
        b.box('hazard', -61.26, 3.3, z, 0.05, 0.28, 5.6);
        b.box('dark', -61.3, 3.3, z - 2.9, 0.14, 4.6, 0.16);
        b.box('dark', -61.3, 3.3, z + 2.9, 0.14, 4.6, 0.16);
    }
    for (const z of [-15, -9, -3, 3, 9, 15]) b.box('rubber', -61.25, 0.62, z, 0.16, 0.25, 0.9);
    // Paletten und Kisten auf der Rampe.
    pallet(-59, -14, 1.1); pallet(-58.8, -14, 1.28);
    crate(-59.1, 1.1, -6, 1.8); crate(-59.1, 1.1, 8, 1.6);
    pallet(-59, 1, 1.1); pallet(-58.6, 4, 1.1);

    // Zwei Regalstraßen, dazwischen breite Gassen.
    const rack = (x, z0, z1) => {
        const zc = (z0 + z1) / 2, len = z1 - z0;
        for (const dz of [-len / 2, 0, len / 2]) for (const dx of [-1, 1]) b.box('steel', x + dx, 2, zc + dz, 0.14, 4, 0.14);
        for (const y of [0.55, 1.55, 2.55, 3.55]) {
            for (const dx of [-1, 1]) b.box('steel', x + dx, y, zc, 0.1, 0.1, len);
            b.box('wood', x, y, zc, 2, 0.07, len);
            for (let k = 0; k < 3; k++) {
                const z = z0 + 2 + k * ((len - 4) / 2);
                b.box(k % 2 ? 'wood' : 'rust', x, y + 0.32, z, 1.5, 0.6, 1.1);
            }
        }
    };
    rack(-50, -16, -4); rack(-50, 2, 16);
    rack(-42.5, -16, -4); rack(-42.5, 2, 16);
    b.box('hazard', -47, 0.02, 0, 0.4, 0.03, 44);
    b.box('hazard', -46.5, 0.02, 0, 29, 0.03, 0.4);
    b.box('hazard', -46.5, 0.02, 18, 29, 0.03, 0.4);

    // Laufsteg über der Verladerampe, Treppe am Südende.
    b.box('grate', -54.5, 4.22, 0, 3, 0.2, 24);
    for (const z of [-12, -6, 0, 6, 12]) b.box('steel', -55.7, 2.11, z, 0.3, 4.2, 0.3);
    b.railing('steel', -53, -12, -53, 12, 4.32, 1.1);
    b.stairs('steel', -54.5, 22, 3, 0.21, 0.5, 20, '-z');
    for (const x of [-56, -53]) {
        b.bar('steel', [x, 1.1, 22], [x, 5.25, 12], 0.09, 0.09);
        b.bar('steel', [x, 0.62, 22], [x, 4.7, 12], 0.06, 0.06);
        for (let i = 0; i <= 4; i++) {
            const t = i / 4;
            b.box('steel', x, 1.0 + 4.1 * t + 0.5, 22 - 10 * t, 0.08, 1.0, 0.08);
        }
    }

    // Werkstatt, Spinde und Kabeltrommeln im Südteil.
    b.box('steel', -36, 1.05, 20.5, 0.55, 2.1, 6);
    for (const z of [18, 19.4, 20.8, 22.2]) {
        b.box('dark', -35.7, 1.05, z, 0.05, 1.9, 1.2);
        b.box('dark', -35.68, 1.85, z, 0.03, 0.05, 0.9);
    }
    b.box('wood', -33.6, 0.46, 20.5, 0.6, 0.1, 5.2);
    for (const z of [18.3, 22.6]) b.box('dark', -33.6, 0.23, z, 0.5, 0.44, 0.5);
    b.box('steel', -44, 0.9, -21, 6, 0.12, 1.2);
    for (const x of [-46, -42]) b.box('dark', x, 0.44, -21, 0.14, 0.88, 1);
    b.box('red', -43.2, 1.1, -21, 0.7, 0.35, 0.4);
    b.box('dark', -45.4, 1.18, -21, 0.5, 0.25, 0.3);
    b.box('steel', -44, 1.75, -22.2, 6, 1.6, 0.09);
    for (const [dx, dy] of [[-2, 0.25], [-1, 0.05], [0.4, 0.35], [1.6, 0.1]]) b.box('dark', -44 + dx, 1.75 + dy, -22.12, 0.3, dy + 0.4, 0.06);
    for (const [x, z] of [[-38, 19.5], [-38.9, 19.5]]) {
        b.pipe('wood', 'x', x, 0.95, z, 0.95, 1.7, 14);
        b.pipe('dark', 'x', x, 0.95, z, 0.2, 1.85, 8);
    }
    b.box('hazard', -40.5, 0.7, 19.5, 1.8, 0.95, 2.4);
    b.box('dark', -40.5, 1.3, 18.7, 1.5, 0.55, 0.9);
    b.box('steel', -39.9, 1.6, 20.1, 0.16, 2.8, 0.2);
    b.box('steel', -41.1, 1.6, 20.1, 0.16, 2.8, 0.2);

    // Rohre, Leitungen und Lampen im Annex.
    for (const y of [6.4, 6.95]) b.pipe('rust', 'z', -61.2, y, 0, 0.2, 46);
    for (const z of [-16, -8, 0, 8, 16]) b.pipe('steel', 'z', -61.2, 6.4, z, 0.26, 0.14);
    for (const x of [-54, -46, -38]) {
        b.bar('dark', [x, 9.6, 0], [x, 7.8, 0], 0.05, 0.05);
        b.cyl('dark', x, 0, 7.4, 7.8, 0.52, 10, 0.16);
        b.cyl('lamp', x, 0, 7.34, 7.4, 0.32, 12);
    }
    for (const z of [-18, -6, 6, 18]) b.box('dark', -61.35, 6.6, z, 0.2, 0.3, 0.3);
    for (const z of [-16, 0, 16]) b.box('board', -32.0, 2.7, z, 0.08, 1.2, 2.6);
    b.box('hazard', -31.0, 5.1, -10, 0.1, 0.3, 7);
    b.box('hazard', -31.0, 5.1, 12, 0.1, 0.3, 7);
    b.decal('stain', -48, 8, 6, 5);
    b.decal('stain', -57, -4, 4, 4.5);
    b.decal('stain', -38, -12, 5, 3);
    b.decal('grate', -47, -2, 0.55, 40, 0.013);

    return { id: 'foundry', file: 'maps/foundry.glb', parts: b.build() };
}

// ---------- Karte 2: Terminal (Flughafenhalle) ----------
function buildTerminal() {
    const b = createBuilder(TERMINAL_MATS);
    const roofY = (z) => 11.2 - Math.abs(z) * (2.6 / 19.4);
    const roofBand = (m, x0, x1, z0, z1) => {
        const nx = Math.max(1, Math.ceil((x1 - x0) / 4));
        const nz = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 4));
        const at = (i, j) => {
            const x = x0 + ((x1 - x0) * i) / nx;
            const z = z0 + ((z1 - z0) * j) / nz;
            return [x, roofY(z), z];
        };
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            b.quad(m, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [0, 1, 0]);
        }
    };

    // --- Hülle: Haupthalle (72 x 40) mit zwei Gate-Flügeln (je 20 x 40) ---
    b.floor('floor', 0, 0, 72, 40);
    b.floor('floor', -46, 0, 20, 40);
    b.floor('floor', 46, 0, 20, 40);
    b.box('wall', -30.65, 2.1, 19.7, 51.3, 4.2, 0.6);
    b.box('wall', 30.65, 2.1, 19.7, 51.3, 4.2, 0.6);
    b.box('wall', 0, 3.9, 19.7, 10, 0.6, 0.6);
    b.box('wall', 0, 2.1, -19.7, 112.6, 4.2, 0.6);
    // Die alte Seitenwand wird zur offenen Glaswand: zwei 6 m breite Durchgänge je Seite.
    for (const x of [-35.7, 35.7]) {
        b.box('wall', x, 2.1, -17.85, 0.6, 4.2, 3.7);
        b.box('wall', x, 2.1, 0, 0.6, 4.2, 20);
        b.box('wall', x, 2.1, 17.85, 0.6, 4.2, 3.7);
    }
    // Außenwände der Flügel: unten massiv, oben Fensterband.
    for (const s of [-1, 1]) {
        b.box('wall', s * 55.7, 2.1, 0, 0.6, 4.2, 39.4);
        b.box('glass', s * 55.25, 5.5, 0, 0.1, 2.6, 38.6);
        for (const z of [-19.3, 19.3]) b.box('steel', s * 55.3, 4.24, z, 0.22, 0.16, 1.1);
        for (let z = -18; z <= 18; z += 6) b.box('frame', s * 55.2, 5.5, z, 0.12, 2.6, 0.1);
        b.box('glass', s * 55.25, 6.95, 0, 0.1, 0.3, 38.6);
        b.box('steel', s * 55.3, 7.12, 0, 0.22, 0.14, 39.4);
    }
    for (const z of [-19.35, 19.35]) b.box('stone', 0, 0.1, z, 111.4, 0.2, 0.12);
    for (const x of [-55.35, -35.35, 35.35, 55.35]) b.box('stone', x, 0.1, 0, 0.12, 0.2, 38.4);

    for (const x of [-30, -20, -10, 0, 10, 20, 30]) {
        if (x !== 0) b.box('stone', x, 4.3, 19.15, 1.1, 8.6, 1.1);
        b.box('stone', x, 4.3, -19.15, 1.1, 8.6, 1.1);
    }
    for (const z of [-14, 0, 14]) for (const x of [-34.95, 34.95]) b.box('stone', x, 4.3, z, 1.1, 8.6, 1.1);
    // Niedrigere Stützen in den Flügeln (Flügeldach liegt bei 7,3 m).
    for (const x of [-50, -45, -40, 40, 45, 50]) for (const z of [-19.15, 19.15]) b.box('stone', x, 3.65, z, 1.1, 7.3, 1.1);
    for (const z of [-14, 0, 14]) for (const x of [-55.15, 55.15]) b.box('stone', x, 3.65, z, 1.1, 7.3, 1.1);

    // --- Flügeldächer mit langen Lichtbändern ---
    for (const s of [-1, 1]) {
        b.box('roof', s * 40.1, 7.3, 0, 8.6, 0.26, 40.6);
        b.box('roof', s * 51.9, 7.3, 0, 8.6, 0.26, 40.6);
        b.box('glass', s * 46, 7.28, 0, 8.4, 0.14, 38.6);
        for (let z = -18; z <= 18; z += 4) b.box('steel', s * 46, 7.38, z, 8.4, 0.08, 0.12);
        for (const z of [-12, 0, 12]) {
            b.box('steel', s * 40, 7.42, z, 8.8, 0.18, 0.22);
            b.box('steel', s * 52, 7.42, z, 8.8, 0.18, 0.22);
        }
        b.box('steel', s * 46, 6.9, 0, 0.35, 0.5, 38.6);
        for (const z of [-12, 0, 12]) {
            b.box('lamp', s * 45, 6.88, z, 0.3, 0.06, 10);
            b.box('lamp', s * 50, 6.88, z, 0.3, 0.06, 10);
        }
    }

    const baysX = [[-35.4, -30], [-30, -20], [-20, -10], [-10, 0], [0, 10], [10, 20], [20, 30], [30, 35.4]];
    const glassBayZ = (x0, x1, z) => {
        const w = x1 - x0, cx = (x0 + x1) / 2;
        b.box('glass', cx, 6.3, z, w - 0.2, 4.2, 0.1);
        b.box('steel', cx, 4.24, z, w - 0.1, 0.16, 0.2);
        b.box('steel', cx, 8.36, z, w - 0.1, 0.16, 0.2);
        b.box('frame', cx, 6.3, z + 0.02, w - 0.1, 0.08, 0.12);
        for (let k = 1; k < 4; k++) b.box('frame', x0 + (w * k) / 4, 6.3, z + 0.02, 0.09, 4.2, 0.12);
    };
    for (const z of [-19.25, 19.25]) for (const [x0, x1] of baysX) glassBayZ(x0, x1, z);

    const baysZ = [[-19.4, -14], [-14, 0], [0, 14], [14, 19.4]];
    const glassBayX = (z0, z1, x) => {
        const w = z1 - z0, cz = (z0 + z1) / 2;
        b.box('glass', x, 6.3, cz, 0.1, 4.2, w - 0.2);
        b.box('steel', x, 4.24, cz, 0.2, 0.16, w - 0.1);
        b.box('steel', x, 8.36, cz, 0.2, 0.16, w - 0.1);
        b.box('frame', x + 0.02, 6.3, cz, 0.12, 0.08, w - 0.1);
        for (let k = 1; k < 4; k++) b.box('frame', x + 0.02, 6.3, z0 + (w * k) / 4, 0.12, 4.2, 0.09);
    };
    for (const x of [-35.25, 35.25]) for (const [z0, z1] of baysZ) glassBayX(z0, z1, x);

    for (const s of [-1, 1]) {
        roofBand('roof', -35.4, 35.4, 0, s * 4.5);
        roofBand('roof', -35.4, -22, s * 4.5, s * 7.5);
        roofBand('roof', 22, 35.4, s * 4.5, s * 7.5);
        roofBand('glass', -22, 22, s * 4.5, s * 7.5);
        roofBand('roof', -35.4, 35.4, s * 7.5, s * 19.4);
    }
    b.box('steel', 0, 11.05, 0, 71, 0.35, 0.4);
    for (const z of [-19.3, 19.3]) b.box('steel', 0, 8.62, z, 71, 0.22, 0.3);
    for (let x = -32; x <= 32; x += 4) for (const s of [-1, 1]) {
        b.bar('steel', [x, roofY(0) - 0.12, 0], [x, roofY(19.3) - 0.12, s * 19.3], 0.1, 0.16);
    }
    for (const s of [-1, 1]) {
        for (const z of [s * 4.5, s * 7.5]) b.box('steel', 0, roofY(z) + 0.06, z, 44.2, 0.1, 0.14);
        for (let x = -20; x <= 20; x += 4) b.bar('steel', [x, roofY(s * 4.5) + 0.06, s * 4.5], [x, roofY(s * 7.5) + 0.06, s * 7.5], 0.1, 0.1);
    }
    for (let x = -32; x <= 32; x += 8) {
        b.bar('steel', [x, 7.6, -18], [x, 7.6, 18], 0.2, 0.2);
        for (const z of [-15, -5, 5, 15]) b.bar('steel', [x, 7.6, z], [x, roofY(z) - 0.25, z], 0.12, 0.12);
    }

    // Hängende Lichtleisten
    for (const z of [-6, 0, 6]) for (const x of [-18, 0, 18]) {
        b.box('steel', x, 7.05, z, 8, 0.16, 0.42);
        b.box('lamp', x, 6.96, z, 7.6, 0.06, 0.3);
        for (const dx of [-3.8, 3.8]) b.bar('dark', [x + dx, 7.1, z], [x + dx, roofY(z) - 0.2, z], 0.04, 0.04);
    }

    // --- Mezzanin ---
    b.box('stone', 0, 3.825, -14.4, 48, 0.35, 10);
    for (const x of [-18, -6, 6, 18]) b.box('steel', x, 1.95, -10.1, 0.55, 3.9, 0.55);
    b.railing('steel', -24, -9.4, -13, -9.4, 4.0, 1.1);
    b.railing('steel', -7, -9.4, 12, -9.4, 4.0, 1.1);
    b.railing('steel', 15, -9.4, 24, -9.4, 4.0, 1.1);
    b.railing('steel', -24, -19.4, -24, -9.4, 4.0, 1.1);
    b.railing('steel', 24, -19.4, 24, -9.4, 4.0, 1.1);
    for (const x of [-19.5, 11.5]) {
        b.box('wall', x, 5.6, -16.1, 6, 3.2, 4.6);
        b.box('glass', x, 5.6, -13.75, 5.4, 2.4, 0.1);
        b.box('teal', x, 6.95, -13.72, 6, 0.42, 0.14);
        b.box('dark', x, 5.2, -13.68, 1.2, 2.4, 0.12);
        b.box('steel', x, 7.3, -16.1, 6.4, 0.18, 4.9);
        b.box('teal', x, 7.42, -19.1, 6, 0.24, 0.12);
    }

    // --- Rampe und Treppe zum Mezzanin ---
    // Beide enden exakt an der Mezzanin-Kante (z = -9,4); sonst liegt eine 0,4-m-Lücke vor dem Deck.
    b.ramp('steel', -10, 4, 6, 13.4, 4.0, '-z');
    b.decal('hazard', -10, 4.45, 6.4, 0.5);
    const slopeRailZ = (x, zA, zB, yA, yB) => {
        b.bar('steel', [x, yA + 1.0, zA], [x, yB + 1.0, zB], 0.09, 0.09);
        b.bar('steel', [x, yA + 0.55, zA], [x, yB + 0.55, zB], 0.06, 0.06);
        for (let i = 0; i <= 3; i++) {
            const t = i / 3, y = yA + (yB - yA) * t, z = zA + (zB - zA) * t;
            b.box('steel', x, y + 0.5, z, 0.08, 1.0, 0.08);
        }
    };
    slopeRailZ(-13.05, 4, -9.4, 0, 4);
    slopeRailZ(-6.95, 4, -9.4, 0, 4);
    b.stairs('steel', 13.5, 2.0, 3, 0.2, 0.57, 20, '-z');
    slopeRailZ(12.05, 2.0, -9.4, 0, 4);
    slopeRailZ(14.95, 2.0, -9.4, 0, 4);

    // --- Check-in mit Monitoren und Gepäckband ---
    for (const cx of [-14, 14]) {
        b.box('stone', cx, 0.55, -17.9, 16, 1.1, 1.2);
        b.box('teal', cx, 0.62, -17.28, 16, 0.5, 0.06);
        b.box('stone', cx, 1.13, -17.9, 16.4, 0.08, 1.45);
        b.box('dark', cx, 0.45, -18.85, 15.4, 0.9, 0.7);
        b.box('rubber', cx, 0.92, -18.85, 15.4, 0.06, 0.74);
        for (let dx = -6.6; dx <= 6.6; dx += 2.2) {
            b.box('dark', cx + dx, 1.28, -17.9, 0.18, 0.26, 0.18);
            b.box('dark', cx + dx, 1.62, -17.95, 0.5, 0.34, 0.08);
        }
        b.box('teal', cx, 3.55, -19.24, 15, 0.7, 0.1);
    }
    for (const side of [-1, 1]) {
        for (let i = 0; i <= 4; i++) {
            const x = side * (8 + i * 3);
            b.cyl('steel', x, -15.6, 0, 0.02, 0.22, 10);
            b.cyl('steel', x, -15.6, 0.02, 0.95, 0.05, 8);
            b.cyl('dark', x, -15.6, 0.9, 0.96, 0.08, 8);
            if (i) b.bar('dark', [side * (8 + (i - 1) * 3), 0.86, -15.6], [x, 0.86, -15.6], 0.04, 0.09);
        }
    }

    // --- Gepäckkarussell ---
    const seg = 36;
    for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const P = (rx, rz, a, y) => [-20 + Math.cos(a) * rx, y, 8 + Math.sin(a) * rz];
        const o0 = P(5.6, 3.0, a0, 0.85), o1 = P(5.6, 3.0, a1, 0.85);
        const i0 = P(4.35, 1.75, a0, 0.85), i1 = P(4.35, 1.75, a1, 0.85);
        const o0b = P(5.6, 3.0, a0, 0.08), o1b = P(5.6, 3.0, a1, 0.08);
        const i0b = P(4.35, 1.75, a0, 0.08), i1b = P(4.35, 1.75, a1, 0.08);
        const am = (a0 + a1) / 2;
        b.quad('rubber', o0, o1, i1, i0, [0, 1, 0]);
        b.quad('steel', o0b, o1b, o1, o0, [Math.cos(am), 0, Math.sin(am)]);
        b.quad('steel', i0b, i1b, i1, i0, [-Math.cos(am), 0, -Math.sin(am)]);
    }
    for (const [a, m] of [[0.6, 'wood'], [2.4, 'dark'], [4.1, 'wood'], [5.4, 'dark']]) {
        b.box(m, -20 + Math.cos(a) * 5.0, 1.16, 8 + Math.sin(a) * 2.4, 0.95, 0.62, 0.6);
    }

    // --- Café ---
    b.box('stone', 21, 0.55, 5.2, 8, 1.1, 0.9);
    b.box('stone', 21, 1.13, 5.2, 8.4, 0.08, 1.05);
    b.box('teal', 21, 0.62, 5.66, 8, 0.5, 0.06);
    b.box('stone', 21, 0.5, 10.4, 7.4, 1.0, 0.8);
    b.box('dark', 19.2, 1.42, 5.2, 1.4, 0.6, 0.7);
    b.box('glass', 23, 1.38, 5.2, 2.2, 0.55, 0.7);
    b.box('board', 21, 2.55, 10.3, 6, 0.8, 0.12);
    for (const [x, z] of [[18.3, 8.2], [21.4, 8.6], [23.9, 7.6]]) {
        b.cyl('wood', x, z, 0.72, 0.79, 0.62, 14);
        b.cyl('dark', x, z, 0.05, 0.72, 0.07, 8);
        b.cyl('dark', x, z, 0, 0.06, 0.32, 10);
        for (const [dx, dz] of [[-1.0, 0], [1.0, 0]]) {
            b.cyl('dark', x + dx, z + dz, 0.54, 0.6, 0.24, 10);
            b.cyl('dark', x + dx, z + dz, 0.03, 0.54, 0.055, 8);
            b.cyl('dark', x + dx, z + dz, 0, 0.03, 0.26, 10);
        }
    }

    // Café-Rückwand, Ablagen und Tassen
    for (const y of [1.75, 2.15]) b.box('wood', 21, y, 10.55, 6.8, 0.06, 0.35);
    for (let i = 0; i < 10; i++) b.box('lamp', 18.4 + i * 0.6, 2.24, 10.55, 0.16, 0.12, 0.16);
    b.box('teal', 21, 2.95, 10.65, 7.0, 0.5, 0.1);

    // --- Sitzbänke, Bäume, Info-Pavillon ---
    const bench = (x, z, y = 0, alongX = true) => {
        if (alongX) {
            b.box('wood', x, y + 0.46, z, 2.2, 0.1, 0.5);
            b.box('wood', x, y + 0.75, z + 0.29, 2.2, 0.5, 0.09);
            for (const dx of [-0.85, 0.85]) b.box('dark', x + dx, y + 0.22, z, 0.1, 0.44, 0.44);
        } else {
            b.box('wood', x, y + 0.46, z, 0.5, 0.1, 2.2);
            b.box('wood', x + 0.29, y + 0.75, z, 0.09, 0.5, 2.2);
            for (const dz of [-0.85, 0.85]) b.box('dark', x, y + 0.22, z + dz, 0.44, 0.44, 0.1);
        }
    };
    for (const x of [-6, 0, 6]) bench(x, 9.6);
    for (const x of [-4, 2]) bench(x, -11.8, 4.0);
    const tree = (x, z, y = 0) => {
        b.box('stone', x, y + 0.35, z, 1.8, 0.7, 1.8);
        b.box('dark', x, y + 0.71, z, 1.5, 0.06, 1.5);
        b.cyl('wood', x, z, y + 0.7, y + 2.4, 0.17, 7);
        b.sphere('foliage', x, y + 2.7, z, 1.25, 1.0, 1.25, 8, 5);
        b.sphere('foliage', x + 0.5, y + 3.2, z - 0.3, 0.85, 0.7, 0.85, 7, 4);
        b.sphere('foliage', x - 0.55, y + 2.4, z + 0.4, 0.8, 0.65, 0.8, 7, 4);
    };
    tree(-27, 4);
    tree(-6, -3);
    tree(7, 12);
    tree(28, -6);
    tree(-22, -11.5, 4.0);
    for (const [x, z] of [[-28, 8], [16, 11.8], [-2, -13.6]]) {
        b.box('stone', x, 0.35, z, 1.4, 0.7, 1.4);
        b.sphere('foliage', x, 1.05, z, 0.7, 0.55, 0.7, 7, 4);
    }
    b.cyl('stone', 0, 3, 0, 1.2, 1.15, 16);
    b.cyl('teal', 0, 3, 0.95, 1.12, 1.17, 16);
    b.cyl('dark', 0, 3, 1.2, 1.26, 1.0, 16);
    b.cyl('board', 0, 3, 1.24, 1.7, 1.02, 16);
    b.cyl('steel', 0, 3, 1.7, 1.78, 1.15, 16);
    for (const [x, z] of [[-6.2, 4.6], [-17.6, 4.0], [-13.2, 10.9], [-25.6, 11.8]]) b.box('dark', x, 0.3, z, 0.9, 0.6, 0.55);
    b.box('teal', 0, 4.05, 18.95, 10, 0.7, 0.14);

    // --- Sicherheitskontrolle ---
    for (const x of [26, 31]) {
        b.box('steel', x, 1.3, -1.4, 0.5, 2.6, 0.5);
        b.box('steel', x, 1.3, 1.4, 0.5, 2.6, 0.5);
        b.box('steel', x, 2.75, 0, 0.5, 0.4, 3.3);
        b.box('dark', x, 1.5, -1.12, 0.18, 1.9, 0.5);
        b.box('dark', x, 1.5, 1.12, 0.18, 1.9, 0.5);
        b.box('hazard', x, 2.6, 0, 0.54, 0.12, 3.0);
    }
    b.box('steel', 28.5, 0.45, 2.9, 5.5, 0.9, 0.9);
    b.box('steel', 28.5, 0.05, 2.9, 5.8, 0.1, 1.1);

    // --- Kofferwagen, Abfalleimer, Wandtafeln ---
    for (const [x, z] of [[-20, 12.5], [-16, 15.5]]) {
        b.box('steel', x, 0.55, z, 1.9, 0.1, 0.95);
        b.box('dark', x, 0.95, z - 0.42, 1.9, 0.08, 0.08);
        for (const dx of [-0.8, 0.8]) b.box('dark', x + dx, 0.75, z - 0.42, 0.06, 0.5, 0.06);
        for (const [dx, dz] of [[-0.7, -0.28], [0.7, -0.28], [-0.7, 0.28], [0.7, 0.28]]) b.pipe('dark', 'x', x + dx, 0.2, z + dz, 0.14, 0.09, 8);
    }
    for (const [x, z] of [[14, 11], [-8, 12.2], [26, 11.5], [-26, 10.5]]) b.cyl('dark', x, z, 0, 0.9, 0.32, 10);
    for (const [x, m] of [[-24, 'teal'], [-18, 'board'], [18, 'teal'], [24, 'board']]) b.box(m, x, 2.2, 19.27, 2.6, 1.4, 0.1);
    for (const [x, z] of [[-12, 7.5], [12, 7.5]]) {
        b.box('teal', x, 5.4, z, 2.6, 0.55, 0.12);
        for (const dx of [-1.1, 1.1]) b.bar('dark', [x + dx, 5.7, z], [x + dx, 7.2, z], 0.04, 0.04);
    }

    // --- Anzeigetafel und Eingang ---
    b.box('steel', 0, 6.3, -2, 9.2, 2.0, 0.16);
    b.box('dark', 0, 6.3, -2, 8.8, 1.6, 0.24);
    b.box('teal', 0, 6.93, -2.14, 8.4, 0.3, 0.02);
    for (let row = 0; row < 6; row++) {
        const y = 5.72 + row * 0.22;
        b.box('lamp', -2.8, y, -2.14, 3.0, 0.1, 0.02);
        b.box('hazard', 2.7, y, -2.14, 1.1, 0.1, 0.02);
    }
    for (const dx of [-3.8, 3.8]) b.bar('dark', [dx, 7.3, -2], [dx, roofY(-2) - 0.2, -2], 0.05, 0.05);

    for (const x of [-5, -2.5, 0, 2.5, 5]) {
        b.box('steel', x, 1.75, 19.3, 0.1, 3.5, 0.16);
        if (x < 5) b.box('glass', x + 1.25, 1.75, 19.3, 2.4, 3.4, 0.08);
    }
    b.box('steel', 0, 3.52, 19.3, 10.2, 0.16, 0.2);
    b.box('steel', -3.6, 1.1, 19.18, 0.07, 0.9, 0.1);
    b.box('steel', 3.6, 1.1, 19.18, 0.07, 0.9, 0.1);
    b.box('steel', 0, 3.95, 17.9, 13, 0.2, 3.0);
    for (const x of [-6, 6]) b.box('steel', x, 1.95, 17.9, 0.3, 3.9, 0.3);
    b.decal('floorLight', 0, 17.2, 9, 2.2);

    // --- Bodendetails ---
    b.decal('floorLight', 0, 0, 60, 3.6, 0.012);
    b.decal('floorLight', 0, 14.8, 40, 0.25, 0.012);
    b.decal('stain', -20, 12, 5, 3.6);
    b.decal('stain', 9, 5, 3.6, 3);
    b.decal('stain', -4, -8, 4.2, 3.2);
    b.decal('stain', 24, -4, 3, 2.6);

    // --- Gate-Flügel: Fensterband über der niedrigen Außenwand ---
    for (const s of [-1, 1]) {
        b.box('glass', s * 46, 5.72, -19.55, 19.4, 3.0, 0.1);
        b.box('glass', s * 46, 5.72, 19.55, 19.4, 3.0, 0.1);
        for (const z of [-19.55, 19.55]) {
            b.box('steel', s * 46, 4.28, z, 19.4, 0.16, 0.2);
            b.box('steel', s * 46, 7.16, z, 19.4, 0.16, 0.2);
            for (let x = 39; x <= 54; x += 6) b.box('frame', s * x, 5.72, z, 0.09, 3.0, 0.12);
        }
    }

    // --- West-Flügel: Gate A/B mit Wartebereich, Café und Bordkarten-Schalter ---
    for (const z of [-12, -8, -4, 0, 4, 8, 12]) {
        bench(-52, z, 0, false);
        bench(-48.5, z, 0, false);
    }
    for (const z of [-6, 0, 6]) b.bar('rubber', [-44.6, 0.92, z], [-44.6, 0.92, z + 6], 0.05, 0.06);
    for (const z of [-6, 0, 6, 12]) b.box('steel', -44.6, 0.55, z, 0.09, 1.1, 0.09);
    // Bordkarten-Schalter vor dem Gate.
    b.box('stone', -54, 0.55, 8, 0.9, 1.1, 5);
    b.box('teal', -53.52, 0.62, 8, 0.06, 0.5, 5);
    b.box('stone', -54, 1.13, 8, 1.1, 0.08, 5.2);
    for (const z of [6.5, 8, 9.5]) {
        b.box('dark', -54, 1.32, z, 0.2, 0.28, 0.2);
        b.box('dark', -54.08, 1.64, z, 0.12, 0.36, 0.5);
    }
    b.box('teal', -54, 3.1, 8, 0.1, 0.65, 5.8);
    // Kaffee-Kiosk an der Nordseite.
    b.box('stone', -40, 0.55, 14, 6, 1.1, 0.9);
    b.box('stone', -40, 1.13, 14, 6.4, 0.08, 1.1);
    b.box('wood', -40, 1.9, 16.4, 6.2, 1.6, 0.3);
    for (const y of [1.55, 2.1]) b.box('wood', -40, y, 16.2, 5.4, 0.07, 0.42);
    for (let i = 0; i < 8; i++) b.box('lamp', -42.2 + i * 0.62, 2.19, 16.2, 0.16, 0.11, 0.16);
    b.box('dark', -42.2, 1.42, 14, 1.3, 0.58, 0.6);
    b.box('glass', -38.8, 1.38, 14, 1.8, 0.5, 0.6);
    b.box('teal', -40, 2.95, 16.45, 6.2, 0.4, 0.08);
    for (const [x, z] of [[-42, 11.2], [-39, 11.6]]) {
        b.cyl('wood', x, z, 0.72, 0.79, 0.55, 14);
        b.cyl('dark', x, z, 0.05, 0.72, 0.07, 8);
        b.cyl('dark', x, z, 0, 0.06, 0.3, 10);
        for (const [dx, dz] of [[-0.9, 0], [0.9, 0]]) {
            b.cyl('dark', x + dx, z + dz, 0.52, 0.58, 0.22, 10);
            b.cyl('dark', x + dx, z + dz, 0.03, 0.52, 0.05, 8);
        }
    }
    // Gepäckwagen, Bänke am Fenster, Pflanzen, Abfallbehälter.
    for (const [x, z] of [[-43, -9], [-45, 3]]) {
        b.box('steel', x, 0.55, z, 1.9, 0.1, 0.95);
        b.box('dark', x, 0.95, z - 0.42, 1.9, 0.08, 0.08);
        for (const dx of [-0.8, 0.8]) b.box('dark', x + dx, 0.75, z - 0.42, 0.06, 0.5, 0.06);
        for (const [dx, dz] of [[-0.7, -0.28], [0.7, -0.28], [-0.7, 0.28], [0.7, 0.28]]) b.pipe('dark', 'x', x + dx, 0.2, z + dz, 0.14, 0.09, 8);
    }
    b.box('dark', -45, 3.5, -19.36, 7.6, 1.4, 0.06);
    b.box('glass', -45, 3.5, -19.32, 7.4, 1.2, 0.1);
    b.box('board', -45, 4.25, -19.12, 7.2, 0.5, 0.04);
    for (let i = 0; i < 6; i++) b.box('lamp', -47.6 + i * 1.1, 3.5, -19.12, 0.6, 0.06, 0.03);
    b.box('teal', -52, 1.5, 19.25, 5.6, 0.3, 0.1);
    tree(-40, -15); tree(-53.5, 16);
    for (const [x, z] of [[-38.5, 3], [-38.5, 6], [-38.5, 9]]) b.cyl('dark', x, z, 0, 0.9, 0.3, 10);
    // Gate-Türen und Schilder in der Außenwand.
    for (const z of [-8, 4]) {
        b.box('dark', -55.35, 1.6, z, 0.12, 3.2, 4.2);
        b.box('glass', -55.28, 2.3, z, 0.06, 1.1, 3.4);
        b.box('steel', -55.25, 3.3, z, 0.1, 0.18, 4.4);
        for (const dz of [-2, 2]) b.box('steel', -55.25, 1.6, z + dz, 0.1, 3.2, 0.16);
        b.box('board', -55.18, 4.2, z, 0.05, 0.65, 2.6);
        b.box('lamp', -55.15, 4.2, z, 0.03, 0.06, 1.6);
    }

    // --- Ost-Flügel: Gate C/D mit Shop, Sitzreihen und Kinderecke ---
    for (const z of [-8, -4, 0, 4, 8, 12]) {
        bench(48.5, z, 0, false);
        if (z !== 8) bench(52, z, 0, false); // Gate-Tresen steht bei z=8
    }
    b.box('stone', 52, 0.55, 8, 4.4, 1.1, 0.9);
    b.box('stone', 52, 1.13, 8, 4.8, 0.08, 1.1);
    for (const x of [50.4, 52, 53.6]) {
        b.box('dark', x, 1.32, 8, 0.2, 0.3, 0.2);
        b.box('dark', x, 1.64, 8.1, 0.5, 0.36, 0.12);
    }
    b.box('teal', 52, 3.1, 8, 5.2, 0.65, 0.1);
    // Kleiner Reise-Shop: Theke mit sichtbarer Holzplatte, Schaufenster davor.
    b.box('steel', 41.5, 0.55, -12, 5, 1.1, 4);
    b.box('wood', 41.5, 1.16, -12, 4.8, 0.12, 3.8);   // Arbeitsplatte liegt jetzt auf der Theke
    b.box('wood', 41.5, 0.6, -9.95, 4.6, 0.5, 0.1);   // Blende an der Nordseite, nicht davor
    for (const y of [1.4, 2.1, 2.8]) b.box('wood', 44.15, y, -12, 0.35, 0.06, 3.4);
    for (let i = 0; i < 9; i++) b.box(i % 2 ? 'teal' : 'hazard', 44.15, 1.62 + (i % 3) * 0.7, -13.3 + (i % 4) * 0.9, 0.25, 0.28, 0.25);
    for (const [y, h] of [[1.18, 0.1], [2.92, 0.1]]) b.box('steel', 38.95, y, -12, 0.14, h, 3.6);
    for (const z of [-13.7, -10.3]) b.box('steel', 38.95, 2.05, z, 0.14, 1.7, 0.12);
    b.box('glass', 38.95, 2.05, -12, 0.1, 1.6, 3.4);
    b.box('teal', 41.5, 2.9, -14.15, 4.8, 0.4, 0.1);
    // Kinderecke mit Matten und Bauklötzen.
    b.box('rubber', 51, 0.04, -15, 6, 0.08, 5);
    for (const [x, z, m] of [[49.5, -16, 'hazard'], [50.4, -15.2, 'red'], [51.8, -16.2, 'teal'], [52.6, -14.6, 'lamp'], [50.6, -14, 'red']]) b.box(m, x, 0.28, z, 0.55, 0.55, 0.55);
    b.box('dark', 45, 3.5, -19.36, 7.6, 1.4, 0.06);
    b.box('glass', 45, 3.5, -19.32, 7.4, 1.2, 0.1);
    b.box('board', 45, 4.25, -19.12, 7.2, 0.5, 0.04);
    for (let i = 0; i < 6; i++) b.box('lamp', 42.4 + i * 1.1, 3.5, -19.12, 0.6, 0.06, 0.03);
    b.box('teal', 52, 1.5, 19.25, 5.6, 0.3, 0.1);
    tree(40, 15); tree(46.5, -17.6); // Baum steht frei neben Matte, Shop und Südwand
    for (const [x, z] of [[42, 2], [42, 5], [39, -2]]) b.cyl('dark', x, z, 0, 0.9, 0.3, 10);
    for (const [x, z] of [[43, 9], [45, -6]]) {
        b.box('steel', x, 0.55, z, 1.9, 0.1, 0.95);
        b.box('dark', x, 0.95, z - 0.42, 1.9, 0.08, 0.08);
        for (const dx of [-0.8, 0.8]) b.box('dark', x + dx, 0.75, z - 0.42, 0.06, 0.5, 0.06);
    }
    for (const z of [-8, 4]) {
        b.box('dark', 55.35, 1.6, z, 0.12, 3.2, 4.2);
        b.box('glass', 55.28, 2.3, z, 0.06, 1.1, 3.4);
        b.box('steel', 55.25, 3.3, z, 0.1, 0.18, 4.4);
        for (const dz of [-2, 2]) b.box('steel', 55.25, 1.6, z + dz, 0.1, 3.2, 0.16);
        b.box('board', 55.18, 4.2, z, 0.05, 0.65, 2.6);
        b.box('lamp', 55.15, 4.2, z, 0.03, 0.06, 1.6);
    }
    b.decal('floorLight', -46, 0, 4, 30, 0.012);
    b.decal('floorLight', 46, 0, 4, 30, 0.012);
    b.decal('stain', -47, 4, 5, 3.4);
    b.decal('stain', 43, -4, 4, 3);

    return { id: 'terminal', file: 'maps/terminal.glb', parts: b.build() };
}

// ---------- Karte 3: Dust2 (eigener Blockout nach bekannter Wegeführung) ----------
// Keine Valve-Dateien: Wände, Kisten und Fahrzeuge sind hier neu gebaut. Die Wege folgen nur
// dem bekannten Lang/Mitte/B-Tunnel-Raster. Bombenplätze und Basen stehen in maps/index.json.
function buildDust2() {
    const b = createBuilder(DUST2_MATS);
    const wallX = (m, x0, x1, z, h = 6, t = 0.7, y0 = 0) => b.box(m, (x0 + x1) / 2, y0 + h / 2, z, Math.abs(x1 - x0), h, t);
    const wallZ = (m, x, z0, z1, h = 6, t = 0.7, y0 = 0) => b.box(m, x, y0 + h / 2, (z0 + z1) / 2, t, h, Math.abs(z1 - z0));
    const crate = (x, z, y = 0, s = 2, m = 'wood') => b.box(m, x, y + s / 2, z, s, s, s);
    const barrel = (x, z, y = 0) => {
        b.cyl('rust', x, z, y, y + 1.05, 0.42, 10);
        b.cyl('dark', x, z, y + 1.05, y + 1.12, 0.44, 10);
    };
    const car = (x, z, m = 'red') => {
        b.box(m, x, 0.55, z, 4.2, 0.7, 2.0);
        b.box('dark', x, 1.05, z, 2.2, 0.55, 1.8);
        for (const dx of [-1.4, 1.4]) for (const dz of [-0.95, 0.95]) b.cyl('dark', x + dx, z + dz, 0, 0.55, 0.32, 8);
    };
    const palm = (x, z) => {
        b.cyl('wood', x, z, 0, 4.2, 0.24, 8);
        b.sphere('foliage', x, 4.6, z, 2.0, 0.7, 2.0, 8, 4);
    };
    const lintel = (x0, x1, z, y = 4.6, m = 'adobe') => b.box(m, (x0 + x1) / 2, y, z, Math.abs(x1 - x0), 1.0, 0.9);
    const banner = (x, m) => {
        b.box(m, x, 3.3, 45.5, 6.4, 0.16, 0.12);
        b.box('dark', x, 4.55, 45.5, 6.8, 0.1, 0.16);
    };

    // Grundplatte und Außenhülle.
    b.floor('floor', 0, 0, 100, 100);
    wallX('adobe', -50, 50, -50, 9, 1);
    wallX('adobe', -50, 50, 50, 9, 1);
    wallZ('adobe', -50, -50, 50, 9, 1);
    wallZ('adobe', 50, -50, 50, 9, 1);

    // ---- T-Basis (Süden) ----
    // Öffnungen: West = B-Tunnel, Mitte = Mid, Ost = Outside Long.
    wallX('adobe', -18, 24, 46, 7);
    wallZ('adobe', -18, 30, 34, 7);
    wallZ('adobe', -18, 40, 46, 7);
    wallZ('adobe', 24, 30, 34, 7);
    wallZ('adobe', 24, 40, 46, 7);
    wallX('adobe', -18, -5, 30, 7);
    wallX('adobe', 5, 24, 30, 7);
    lintel(-5, 5, 30, 4.9);
    lintel(-18, -18, 34, 4.9);                 // dekorativer Sturz am Tunnelausgang
    b.box('adobe', -18, 4.9, 37, 0.9, 1.0, 6.4);
    b.box('adobe', 24, 4.9, 37, 0.9, 1.0, 6.4);
    banner(-10, 'red');
    banner(10, 'blue');
    crate(-14, 43, 0, 1.8);
    crate(19, 43, 0, 1.8);
    barrel(-16, 32);
    palm(-16.8, 45);

    // ---- Outside Long (Südosten) ----
    wallX('adobe', 24, 42, 46, 7);
    wallZ('adobe', 42, 30, 46, 7);
    wallX('adobe', 24, 31, 30, 7);
    wallX('adobe', 34, 42, 30, 7);
    lintel(31, 34, 30, 4.5);
    // Die blauen Long-Tore stehen offen an der Wand; der Durchlass ist ein 3-m-Choke.
    b.box('blue', 29.4, 1.7, 30.45, 2.6, 3.4, 0.16);
    b.box('blue', 35.6, 1.7, 30.45, 2.6, 3.4, 0.16);
    b.box('dark', 29.4, 3.45, 30.45, 2.9, 0.14, 0.3);
    b.box('dark', 35.6, 3.45, 30.45, 2.9, 0.14, 0.3);
    b.decal('hazard', 32.5, 31.6, 3, 0.35);
    crate(40, 43);
    barrel(40.5, 32);
    palm(26, 44);

    // ---- Long A (Ostseite) ----
    wallZ('adobe', 29, -14, 30, 7);
    wallZ('adobe', 44, -14, 30, 7);
    // Blaue Container und Deckung. Die Mitte bleibt für den AWP-Kampf frei.
    b.box('blue', 37.6, 1.2, 18, 6.0, 2.4, 2.6);
    b.box('dark', 37.6, 2.5, 18, 6.2, 0.14, 2.8);
    crate(32, 8, 0, 2.2);
    crate(41.2, 1.2, 0, 1.8);
    barrel(31.4, 25);
    barrel(42.2, 24);
    // Pit: niedrige Sand sackwand am Ende von Long, mit Engstelle nach A.
    wallX('stone', 38, 44, -6, 1.15, 0.8);
    b.box('stone', 40, 0.55, -8.2, 0.8, 1.1, 3.6);
    b.decal('stain', 41, -7, 4.5, 3.4);
    b.decal('hazard', 36.5, -12, 5, 0.35);
    // Rampe von Long auf den erhöhten A-Platz.
    b.ramp('stone', 38, -11, 8, 3, 1, '-z');
    b.box('hazard', 38, 0.02, -10.4, 7.6, 0.04, 0.4);

    // ---- A-Platz (Nordosten, 1 m erhöht) ----
    b.floor('stone', 29, -28, 30, 28, 1);
    wallX('adobe', 14, 44, -42, 8);
    wallZ('adobe', 44, -42, -14, 8);
    wallZ('adobe', 14, -42, -36, 8);
    wallZ('adobe', 14, -30, -14, 8);
    wallX('adobe', 14, 18, -14, 8);
    wallX('adobe', 26, 34, -14, 8);
    wallX('adobe', 42, 44, -14, 8);
    lintel(18, 26, -14, 5.6);
    lintel(34, 42, -14, 5.6);
    b.box('adobe', 14, 5.6, -33, 0.9, 1.0, 6.4);
    // CT-Rampe auf den A-Platz.
    b.ramp('stone', 8, -33, 6, 6, 1, '+x');
    b.box('hazard', 10.5, 0.02, -33, 0.4, 0.04, 5.6);
    // Goose, Default-Kisten, Ninja und A-Platform.
    b.box('stone', 17.6, 1.55, -39, 1.4, 0.9, 4.6);
    crate(20.6, -39.4, 1);
    b.box('stone', 21, 1.35, -23, 6, 0.7, 5.6);
    crate(27.4, -31.2, 1, 2.4);
    crate(30.4, -33.4, 1, 2.0);
    crate(41.2, -38, 1, 2.2);
    wallX('stone', 22, 26.4, -17.4, 1.0, 0.6, 1.0);
    b.decal('hazard', 31, -27, 6.4, 0.4, 1.02);
    b.decal('stain', 36, -36, 5, 4, 1.02);

    // ---- Short / Catwalk (erhöht, 1 m) ----
    // Schmaler 4-m-Catwalk statt breiter Plattform: Treppenlandung, Walkway, Short-Apron.
    b.box('stone', 13, 0.5, 7, 6, 1.0, 6);        // Landung x10..16, z4..10
    b.box('stone', 14, 0.5, -3, 4, 1.0, 14);      // Catwalk x12..16, z-10..4
    b.box('stone', 19, 0.5, -12, 14, 1.0, 4);     // Short-Apron x12..26, z-14..-10
    b.box('hazard', 13, 1.02, 9.7, 5.6, 0.04, 0.4);
    // Geländer nur an den offenen Kanten; die Treppe bleibt frei.
    b.railing('steel', 12, -14, 12, 4, 1.0, 1.1);
    b.railing('steel', 16, -10, 16, 10, 1.0, 1.1);
    b.railing('steel', 10, 4, 12, 4, 1.0, 1.1);
    b.railing('steel', 16, -10, 26, -10, 1.0, 1.1);
    b.railing('steel', 26, -14, 26, -10, 1.0, 1.1);
    b.railing('steel', 10, 4, 10, 10, 1.0, 1.1);
    // Treppe vom Mid-Niveau hoch zu Short.
    b.stairs('stone', 13, 12.5, 6, 0.334, 0.9, 3, '-z', 0);
    b.box('hazard', 13, 0.02, 13.5, 5.6, 0.04, 0.4);
    crate(7.2, 12.2, 0, 1.8);
    // Wand zwischen Short und Long.
    b.box('adobe', 29, 3.5, 10, 0.7, 7, 12.6);
    wallX('adobe', 29, 29, 30, 7, 0.7);

    // ---- Mid ----
    wallZ('adobe', -5, -12, 30, 7);
    wallZ('adobe', 5, -12, 4, 7);
    wallZ('adobe', 5, 14, 30, 7);
    // Mid Doors: zwei Flügel, 2,4 m Durchlass in der Mitte.
    b.box('adobe', -3.1, 1.5, -12, 3.8, 3.0, 0.6);
    b.box('adobe', 3.1, 1.5, -12, 3.8, 3.0, 0.6);
    b.box('adobe', 0, 4.4, -12, 10, 2.2, 0.9);
    b.box('blue', -3.1, 1.35, -11.62, 3.4, 2.7, 0.1);
    b.box('blue', 3.1, 1.35, -11.62, 3.4, 2.7, 0.1);
    b.decal('hazard', 0, -9.5, 1.8, 0.35);
    barrel(-3.6, 19);
    crate(3.4, 22.8, 0, 1.4);
    // CT-Mid und Übergang zur CT-Basis.
    wallZ('adobe', -5, -30, -12, 7);
    wallZ('adobe', 5, -30, -12, 7);
    wallX('adobe', -10, -4, -30, 7);
    wallX('adobe', 4, 8, -30, 7);
    lintel(-4, 4, -30, 4.9);

    // ---- CT-Basis (Norden) ----
    wallX('adobe', -10, 8, -44, 7);
    wallZ('adobe', -10, -44, -38, 7);
    wallZ('adobe', -10, -32, -30, 7);
    wallZ('adobe', 8, -44, -36, 7);
    wallZ('adobe', 8, -30, -30, 7);
    wallX('adobe', -10, -4, -30, 7);
    wallX('adobe', 4, 8, -30, 7);
    b.box('sand', 0, 0.02, -36, 7, 0.04, 0.4);
    crate(-8, -42, 0, 1.8);
    crate(6, -42, 0, 1.8);
    barrel(-8.6, -33);

    // ---- CT nach B ----
    wallZ('adobe', -16, -38, -30, 7);     // B-Mauer nördlich der B-Türen
    wallZ('adobe', -16, -24, -14, 7);     // B-Mauer südlich der B-Türen
    wallZ('adobe', -10, -38, -36, 7);
    wallZ('adobe', -10, -30, -24, 7);
    wallX('adobe', -16, -10, -38, 7);
    wallX('adobe', -16, -10, -24, 7);
    b.box('blue', -15.6, 1.4, -29.0, 0.16, 2.8, 1.6);
    b.box('blue', -15.6, 1.4, -25.0, 0.16, 2.8, 1.6);
    b.box('dark', -15.4, 2.95, -27, 0.24, 0.16, 6.0);
    b.decal('hazard', -13, -27, 4.6, 0.35);

    // ---- B-Platz (Nordwesten) ----
    wallX('adobe', -44, -16, -40, 8);
    wallZ('adobe', -44, -40, -14, 8);
    wallZ('adobe', -16, -40, -30, 8);
    wallZ('adobe', -16, -24, -14, 8);
    wallX('adobe', -44, -42, -14, 8);
    wallX('adobe', -34, -16, -14, 8);
    lintel(-42, -34, -14, 5.4);
    b.box('adobe', -16, 5.4, -27, 0.9, 1.0, 6.4);
    // B-Platform mit 0,7-m-Kante, Auto, Kisten und Fässern.
    b.box('stone', -40, 0.35, -25, 8, 0.7, 18);
    b.box('hazard', -36, 0.72, -25, 0.4, 0.04, 17.6);
    car(-22, -18, 'red');
    crate(-34, -31, 0, 2.6);
    crate(-20, -34, 0, 1.8);
    barrel(-37, -16.8, 0.7);
    barrel(-41.6, -17.4, 0.7);
    b.box('stone', -28, 0.5, -37, 4.4, 1.0, 1.2);
    b.decal('hazard', -28, -26, 6.4, 0.4);
    b.decal('stain', -24, -30, 5, 4);

    // ---- B-Tunnel (Westen, überdacht) ----
    // Schmaler S-Tunnel: 3,6-m-Gassen, B-Eingang und Hallenausgang je 4 m.
    wallZ('adobe', -42, -14, 22, 4.2);
    wallZ('adobe', -34, -14, 22, 4.2);
    b.box('stone', -38, 4.45, 4, 8.6, 0.5, 36.6);
    // Trennwände: erst Ost-Gasse am B-Platz, dann West-Gasse zur Halle.
    wallZ('adobe', -38, -14, 4, 4.2, 0.4);
    wallZ('adobe', -38, 10, 22, 4.2, 0.4);
    // Tote Gassen an beiden Enden schließen.
    wallX('adobe', -42, -38, -14, 5.9, 0.4);
    wallX('adobe', -38, -34, 22, 4.2, 0.4);
    b.box('stone', -38, 4.0, 7, 8.4, 0.4, 0.4);   // Deckenbalken in der Kurve
    // Obere Tunnelhalle.
    wallZ('adobe', -42, 22, 40, 4.2);
    wallZ('adobe', -22, 22, 34, 4.2);
    wallZ('adobe', -22, 40, 40, 4.2);
    wallX('adobe', -42, -22, 40, 4.2);
    wallX('adobe', -34, -22, 22, 4.2);
    b.box('stone', -32, 4.45, 31, 20.6, 0.5, 18.6);
    // Verbinder zur T-Basis mit blauen Tunnel-Toren.
    wallX('adobe', -22, -18, 34, 4.2);
    wallX('adobe', -22, -18, 40, 4.2);
    b.box('stone', -20, 4.45, 37, 4.6, 0.5, 6.6);
    b.box('blue', -22.2, 1.5, 34.7, 0.16, 3.0, 1.3);
    b.box('blue', -22.2, 1.5, 39.3, 0.16, 3.0, 1.3);
    lintel(-22, -18, 37, 4.3);
    for (const [x, z] of [[-36, -8], [-36, 0], [-38, 7], [-40, 14], [-40, 20], [-31, 30], [-34, 36]]) b.box('lamp', x, 4.2, z, 2.0, 0.08, 0.5);
    crate(-40, 24, 0, 2);
    crate(-24, 24, 0, 1.8);
    b.decal('hazard', -36, -13, 3.0, 0.4);
    b.decal('hazard', -40, 21, 3.0, 0.4);

    // ---- Außenbereich: Felsen und Palmen ----
    for (const [x, z] of [[-46, -46], [46, -46], [-46, 12], [46, 8]]) {
        b.sphere('stone', x, 0.9, z, 2.2, 0.9, 1.6, 7, 4);
    }
    palm(-46, 44); palm(46, 44); palm(-46, 36);

    return { id: 'dust2', file: 'maps/dust2.glb', parts: b.build() };
}

// ---------- Karte 4: Vertigo (eigener Baukörper mit drei Ebenen) ----------
// T-Basis unten, B auf Ebene 1, A und CT auf Ebene 2. Zwei lange Rampen verbinden die Ebenen.
function buildVertigo() {
    const b = createBuilder(VERTIGO_MATS);
    const wallX = (m, x0, x1, z, h = 6, t = 0.7, y0 = 0) => b.box(m, (x0 + x1) / 2, y0 + h / 2, z, Math.abs(x1 - x0), h, t);
    const wallZ = (m, x, z0, z1, h = 6, t = 0.7, y0 = 0) => b.box(m, x, y0 + h / 2, (z0 + z1) / 2, t, h, Math.abs(z1 - z0));
    const slab = (x0, x1, z0, z1, top, th = 0.4) => b.box('floor', (x0 + x1) / 2, top - th / 2, (z0 + z1) / 2, x1 - x0, th, z1 - z0);
    const crate = (x, z, y = 0, s = 2, m = 'wood') => b.box(m, x, y + s / 2, z, s, s, s);
    const barrel = (x, z, y = 0) => {
        b.cyl('rust', x, z, y, y + 1.05, 0.42, 10);
        b.cyl('dark', x, z, y + 1.05, y + 1.12, 0.44, 10);
    };
    const rail = (x0, z0, x1, z1, y, h = 1.15) => b.railing('steel', x0, z0, x1, z1, y, h);
    const glass = (x, z, len, y0) => {
        b.box('glass', x, y0 + 1.6, z, len, 3.2, 0.12);
        b.box('steel', x, y0 + 3.3, z, len + 0.4, 0.2, 0.3);
        b.box('steel', x, y0 - 0.1, z, len + 0.4, 0.2, 0.3);
        for (let d = -len / 2 + 0.6; d < len / 2; d += 1.8) b.box('steel', x + d, y0 + 1.6, z, 0.1, 3.2, 0.22);
    };
    const lintel = (x0, x1, z, y, t = 0.8, m = 'concrete') => b.box(m, (x0 + x1) / 2, y, z, Math.abs(x1 - x0), 0.8, t);

    // Boden und Außenhülle des Rohbaus.
    b.floor('floor', 0, 0, 84, 88);
    wallX('concrete', -40, 40, -44, 17, 1.0);
    wallX('concrete', -40, 40, 44, 17, 1.0);
    wallZ('concrete', -40, -44, 44, 17, 1.0);
    wallZ('concrete', 40, -44, 44, 17, 1.0);
    // Fensterbänder in der oberen Etage.
    for (const x of [-30, -18, 0, 18, 30]) {
        glass(x, -43.4, 5.6, 13.2);
    }
    for (const x of [-26, -8, 10, 28]) glass(x, 43.4, 5.6, 13.2);
    for (const z of [-30, -18, 8, 22, 34]) {
        b.box('glass', -39.4, 14.8, z, 0.12, 3.2, 5.4);
        b.box('glass', 39.4, 14.8, z, 0.12, 3.2, 5.4);
    }

    // ---- T-Basis (Untergeschoss, Süden) ----
    wallX('concrete', -14, 18, 42, 7);
    wallZ('concrete', -14, 28, 34, 7);
    wallZ('concrete', -14, 38, 42, 7);
    wallZ('concrete', 18, 28, 32, 7);
    wallZ('concrete', 18, 38, 42, 7);
    wallX('concrete', -14, -4, 28, 7);
    wallX('concrete', 4, 18, 28, 7);
    lintel(-4, 4, 28, 5.2);
    b.box('hazard', 0, 0.03, 30, 6, 0.06, 0.4);
    b.box('red', -9, 3.2, 41.5, 6, 0.18, 0.12);
    b.box('blue', 9, 3.2, 41.5, 6, 0.18, 0.12);
    crate(-11, 39, 0, 1.8);
    crate(15, 40, 0, 1.6);
    barrel(16, 35);
    b.decal('stain', 3, 34, 5, 4);

    // ---- B Main (Westen, unten) ----
    wallZ('concrete', -38, 20, 38, 7);
    wallX('concrete', -38, -14, 38, 7);
    wallX('concrete', -38, -34, 20, 7);
    wallX('concrete', -26, -14, 20, 7);
    wallZ('concrete', -14, 20, 34, 7);
    wallZ('concrete', -14, 38, 42, 7);
    // B-Treppe: 12 m hoch, 30 Stufen.
    b.stairs('concrete', -30, 20, 8, 0.4, 0.8, 30, '-z', 0);
    wallZ('concrete', -34.6, -4, 20, 14, 0.6);
    wallZ('concrete', -25.4, -4, 20, 14, 0.6);
    rail(-34.4, 20, -34.4, -4, 0);
    rail(-25.6, 20, -25.6, -4, 0);
    b.box('hazard', -30, 0.03, 19, 7.6, 0.06, 0.4);
    crate(-36, 22, 0, 1.8);
    b.box('yellow', -20, 1.15, 28, 3.0, 2.3, 2.4);
    b.box('dark', -20, 2.36, 28, 3.2, 0.12, 2.6);
    barrel(-17.2, 23);

    // ---- A Lower (Osten, unten) ----
    wallZ('concrete', 38, 20, 40, 7);
    wallX('concrete', 18, 38, 40, 7);
    wallX('concrete', 18, 26, 20, 7);
    wallZ('concrete', 18, 20, 32, 7);
    wallZ('concrete', 18, 38, 40, 7);
    // A-Rampe: 12 m hoch, 24 m lang; daneben das gelbe Gerüst.
    b.ramp('concrete', 30, 20, 8, 24, 12, '-z');
    b.stairs('steel', 36, 20, 4, 0.4, 0.8, 30, '-z', 0);
    wallZ('hazard', 25.9, -4, 20, 12.4, 0.5, 0);
    for (const z of [18, 12, 6, 0, -4]) {
        b.bar('hazard', [26.4, 0, z], [26.4, 13, z], 0.16, 0.16);
        b.bar('steel', [33.4, 0.6, z], [33.4, 12.4, z], 0.12, 0.12);
    }
    for (let z = 18; z >= -4; z -= 2) {
        b.bar('hazard', [26.2, 12.8, z], [34, 12.8, z], 0.12, 0.12);
    }
    rail(38.2, 20, 38.2, -4, 0);
    b.box('hazard', 30, 0.03, 19, 7.6, 0.06, 0.4);
    crate(23, 22, 0, 1.8);
    barrel(37, 30);
    b.decal('stain', 24, 30, 4.5, 4);

    // ---- Mid (unten) und Treppe nach oben ----
    wallZ('concrete', -10, 8, 28, 7);
    wallZ('concrete', 10, 8, 28, 7);
    wallX('concrete', -14, -10, 8, 7);
    wallX('concrete', 10, 18, 8, 7);
    crate(-8, 12, 0, 1.6);
    crate(8, 24, 0, 1.6);
    barrel(-8.6, 25);
    // Aufzug: 12 m hoher Schacht; die Plattform fährt automatisch auf und ab.
    // Die bewegliche Plattform baut der Client aus dem "lift"-Eintrag in maps/index.json.
    wallZ('concrete', -4.6, 2, 12.5, 12, 0.6);
    wallZ('concrete', 4.6, 2, 12.5, 12, 0.6);
    wallX('concrete', -4.6, -3, 12.5, 12, 0.6);
    wallX('concrete', 3, 4.6, 12.5, 12, 0.6);
    lintel(-3, 3, 12.5, 4.6, 0.9);
    wallX('concrete', -3, 3, 12.5, 7, 0.6, 5);   // Schacht über der Tür geschlossen
    wallX('concrete', -4.6, 4.6, 2, 12, 0.6);
    slab(-4, 4, -4, 2.6, 12);
    rail(-4.1, -4, -4.1, 2.6, 12, 1.15);
    rail(4.1, -4, 4.1, 2.6, 12, 1.15);
    b.box('lamp', 0, 11.9, 9.5, 3.0, 0.08, 0.5);
    b.box('hazard', 0, 0.03, 12.1, 7.6, 0.06, 0.4);
    // Trennwand zum dunklen Untergeschoss unter der oberen Etage.
    // Die drei Aufgänge bleiben offen, sonst blockiert die Wand den letzten Schritt.
    wallX('concrete', -40, -34, -4, 11.4, 0.8);
    wallX('concrete', -26, -5.5, -4, 11.4, 0.8);
    wallX('concrete', 5.5, 26, -4, 11.4, 0.8);
    wallX('concrete', 38, 40, -4, 11.4, 0.8);

    // ---- Obere Etage: Slabs ----
    slab(-40, -14, -44, -4, 12);
    slab(14, 40, -44, -4, 12);
    slab(-14, 14, -44, -26, 12);
    slab(-14, 14, -8, -4, 12);
    // Zwischen den Sites: echte Brücke über eine offene 18-m-Lücke.
    // Schmale 4-m-Brücke wie im Original: 2 m pro Seite, Geländer an den Kanten.
    b.box('floorLight', 0, 11.8, -16, 4, 0.4, 20);
    b.box('steel', -2.1, 11.6, -16, 0.25, 0.5, 20);
    b.box('steel', 2.1, 11.6, -16, 0.25, 0.5, 20);
    rail(-2.0, -26, -2.0, -6, 12.0, 1.15);
    rail(2.0, -26, 2.0, -6, 12.0, 1.15);
    // Geschlossene Seitenträger: dünne Geländerpfosten allein lassen Lücken zum Absturz.
    b.box('steel', -2.1, 12.5, -16, 0.25, 1.0, 20);
    b.box('steel', 2.1, 12.5, -16, 0.25, 1.0, 20);
    // Massive Brüstungen an den Lückenkanten, Öffnung nur so breit wie die Brücke.
    b.box('concrete', 7.75, 12.5, -8, 11.5, 1.0, 0.3);    // x2..13,5
    b.box('concrete', -7.75, 12.5, -8, 11.5, 1.0, 0.3);
    b.box('concrete', 11.75, 12.5, -26, 3.5, 1.0, 0.3);  // x10..13,5
    b.box('concrete', -11.75, 12.5, -26, 3.5, 1.0, 0.3);
    // Stützen unter der Brücke und Warnstreifen an den Enden.
    for (const z of [-22, -10]) {
        b.box('steel', -2.2, 5.8, z, 0.4, 11.6, 0.4);
        b.box('steel', 2.2, 5.8, z, 0.4, 11.6, 0.4);
    }
    b.decal('hazard', 0, -25, 3.6, 0.4, 12.02);
    b.decal('hazard', 0, -7, 3.6, 0.4, 12.02);

    // ---- A-Platz (oben, Osten) ----
    wallZ('concrete', 14, -28, -20, 6, 0.8, 12);
    wallZ('concrete', 14, -14, -8, 6, 0.8, 12);
    wallX('concrete', 14, 40, -34, 6, 0.8, 12);
    wallX('concrete', 14, 26, -8, 6, 0.8, 12);
    wallX('concrete', 38, 40, -8, 6, 0.8, 12);
    lintel(26, 38, -8, 17.2, 0.8);
    // A-Platform und Sand sacks am Rampenkopf.
    b.box('concrete', 22, 12.3, -10.6, 12, 0.6, 4.4);
    b.box('stone', 31.4, 12.55, -10.4, 4.2, 1.1, 1.0);
    crate(20, -24, 12, 2.0);
    crate(22.4, -22, 12, 2.0);
    crate(36, -30, 12, 2.2);
    b.box('wood', 16.4, 13.1, -17, 0.8, 2.2, 4.4);
    b.decal('hazard', 30, -20, 6, 0.4, 12.02);
    b.decal('stain', 24, -28, 5, 4, 12.02);
    glass(14, -17, 0.12, 13.6);
    b.box('glass', 14, 14.8, -17, 0.12, 3.0, 5.4);
    // Massive Brüstung unter dem Glas: das Glas ist nur sichtbar, kein Occluder.
    wallZ('concrete', 14, -19.7, -14.3, 1.4, 0.5, 12);

    // ---- B-Platz (oben, Westen) ----
    wallZ('concrete', -14, -28, -20, 6, 0.8, 12);
    wallZ('concrete', -14, -14, -8, 6, 0.8, 12);
    wallX('concrete', -40, -14, -34, 6, 0.8, 12);
    wallX('concrete', -40, -38, -8, 6, 0.8, 12);
    wallX('concrete', -26, -14, -8, 6, 0.8, 12);
    // B-Platform, Electric Box, White Box, Wood-Wand.
    b.box('concrete', -37, 12.3, -20, 6, 0.6, 20);
    b.box('dark', -22, 13.2, -22, 2.5, 2.4, 2.5);
    b.box('hazard', -22, 24.45, -22, 2.7, 0.1, 2.7);
    b.box('white', -33.6, 13.0, -12, 1.8, 2.0, 1.8);
    b.box('wood', -30, 13.1, -9.2, 5.0, 2.2, 0.7);
    crate(-26, -30, 12, 2.2);
    crate(-19, -31, 12, 1.8);
    barrel(-36, -12, 12.6);
    barrel(-38.2, -12, 12.6);
    b.decal('hazard', -28, -26, 6, 0.4, 12.02);
    b.decal('stain', -24, -16, 5, 4, 12.02);
    b.box('glass', -14, 14.8, -17, 0.12, 3.0, 5.4);
    // Massive Brüstung unter dem Glas: das Glas ist nur sichtbar, kein Occluder.
    wallZ('concrete', -14, -19.7, -14.3, 1.4, 0.5, 12);

    // ---- CT-Basis (oben, Norden) ----
    wallX('concrete', -10, 10, -38, 6, 0.8, 12);
    wallZ('concrete', -10, -38, -34, 6, 0.8, 12);
    wallZ('concrete', -10, -28, -26, 6, 0.8, 12);
    wallZ('concrete', 10, -38, -34, 6, 0.8, 12);
    wallZ('concrete', 10, -28, -26, 6, 0.8, 12);
    wallX('concrete', -10, -2, -26, 6, 0.8, 12);
    wallX('concrete', 2, 10, -26, 6, 0.8, 12);
    lintel(-2, 2, -26, 17.6);
    // Verbinder zu A und B.
    wallX('concrete', -14, -10, -34, 6, 0.8, 12);
    wallX('concrete', -14, -10, -28, 6, 0.8, 12);
    wallX('concrete', 10, 14, -34, 6, 0.8, 12);
    wallX('concrete', 10, 14, -28, 6, 0.8, 12);
    crate(-8, -36, 12, 1.6);
    crate(8, -36, 12, 1.6);
    b.box('sand', 0, 12.02, -31, 7, 0.04, 0.4);

    // Stützen unter der oberen Etage und Gerüst.
    for (const [x, z] of [[-18, -26], [18, -26], [-18, -8], [18, -8], [-36, -38], [36, -38], [-36, -4], [36, -4]]) {
        b.box('steel', x, 6, z, 0.7, 12, 0.7);
    }
    for (const [x, z] of [[-36, -30], [36, -30], [-36, -10], [36, -10]]) {
        b.bar('hazard', [x, 12.4, z], [x, 17.4, z], 0.18, 0.18);
    }
    // Baukran über A.
    b.box('yellow', 38, 21, -10, 1.8, 18, 1.8);
    b.bar('yellow', [38, 29.5, -10], [20, 29.5, -12], 1.0, 1.0);
    b.bar('yellow', [38, 28.6, -10], [20, 28.6, -12], 0.3, 0.3);
    b.bar('dark', [22, 28.5, -11.8], [22, 19.5, -11.8], 0.08, 0.08);
    b.box('hazard', 22, 19.3, -11.8, 0.8, 0.5, 0.8);
    b.bar('dark', [38, 29.9, -10], [10, 29.9, 2], 0.2, 0.2);

    // Geländer an der Südkannte der oberen Etage.
    // Die Mitte bleibt frei: dort treffen die drei Aufgänge auf die obere Etage.
    for (const [x0, x1] of [[-40, -34], [-26, -8], [8, 26], [38, 40]]) {
        rail(x0, -4, x1, -4, 12);
    }
    // Die zwei Lücken neben dem Lift-Ausgang schließen: dort fällt man 12 m ins T-Mid.
    rail(-8, -4, -4.1, -4, 12);
    rail(4.1, -4, 8, -4, 12);
    // Unter den Geländern eine massive Brüstung: die Pfosten allein haben 1,4-m-Lücken.
    b.box('concrete', 6.05, 12.5, -4, 3.9, 1.0, 0.3);
    b.box('concrete', -6.05, 12.5, -4, 3.9, 1.0, 0.3);
    // Keine durchgehenden Geländer an x=±14: die Site-Wände/Glas sichern die Lücke,
    // und die schmalen Geländer würden die CT-Gänge und den Südsteg im Occluder zustellen.
    // Warnstreifen an den Kanten.
    for (const [x, z, sx, sz] of [[-27, -4, 12, 0.4], [0, -4, 7.6, 0.4], [27, -4, 12, 0.4], [0, -8, 7.6, 0.4]]) b.decal('hazard', x, z, sx, sz, 12.02);

    return { id: 'vertigo', file: 'maps/vertigo.glb', parts: b.build() };
}

// ---------- Karte 5: Arid (Port der MIT-lizenzierten Browser-Shooter-Vorlage) ----------
// Quelle: vkopitsa/browser-shooter, src/zones/arid.ts (MIT). Die Wege, Basen und Bombenplätze
// sind übernommen; Geometrie und Texturen baut dieses Skript selbst.
function buildArid() {
    const b = createBuilder(ARID_MATS);
    const wallX = (m, x0, x1, z, h = 5, t = 0.5) => b.box(m, (x0 + x1) / 2, h / 2, z, Math.abs(x1 - x0), h, t);
    const wallZ = (m, x, z0, z1, h = 5, t = 0.5) => b.box(m, x, h / 2, (z0 + z1) / 2, t, h, Math.abs(z1 - z0));
    const crate = (x, z, y = 0, s = 2, m = 'crate') => b.box(m, x, y + s / 2, z, s, s, s);
    const barrel = (x, z, y = 0) => {
        b.cyl('rust', x, z, y, y + 1.05, 0.42, 10);
        b.cyl('dark', x, z, y + 1.05, y + 1.12, 0.44, 10);
    };
    const palm = (x, z) => {
        b.cyl('wood', x, z, 0, 4.0, 0.22, 8);
        b.sphere('foliage', x, 4.4, z, 1.9, 0.65, 1.9, 8, 4);
    };

    b.floor('floor', 0, 0, 100, 100);
    wallX('wall', -50, 50, -50, 6, 1);
    wallX('wall', -50, 50, 50, 6, 1);
    wallZ('wall', -50, -50, 50, 6, 1);
    wallZ('wall', 50, -50, 50, 6, 1);

    // T-Basis (Süden) mit drei Ausgängen.
    wallX('wall', -22, -14, 33);
    wallX('wall', -8, -2, 33);
    wallX('wall', 8, 22, 33);
    wallZ('wall', -22, 33, 50);
    crate(14, 42); crate(-14, 42); crate(10, 38, 0, 2, 'crate');
    b.box('rust', -18, 2.2, 46, 6, 0.18, 4);
    for (const x of [-18, 18]) for (const z of [44, 48]) b.cyl('wood', x, z, 0, 2.2, 0.12, 6);
    palm(-44, 44); palm(44, 44);

    // Mitte mit Mid Doors und Xbox.
    wallZ('wall', -2, -24, 33);
    wallZ('wall', 8, 8, 33);
    wallZ('wall', 8, -10, -5);
    wallX('wall', -2, 1, -5, 5, 0.5);
    wallX('wall', 5, 8, -5, 5, 0.5);
    b.box('stone', 3, 4.5, -5, 4, 0.8, 0.8);
    crate(5, -2);
    b.decal('hazard', 3, -5, 3.6, 0.4);

    // A Short: Rampe, Catwalk und erhöhter A-Platz.
    b.ramp('concrete', 8, 8, 4, 4, 2.2, '+x');
    b.box('concrete', 17.5, 2.05, 8, 11, 0.3, 5);
    b.box('concrete', 24, 2.05, -6, 5, 0.3, 8);
    b.box('concrete', 23, 2.05, -10, 4, 0.3, 16);
    for (const [x, z] of [[12, 5.5], [23, 5.5], [21.5, -10], [26.5, -10], [21, -18], [25, -18]]) b.cyl('metal', x, z, 0, 2.05, 0.18, 6);
    b.railing('metal', 12, 10.5, 23, 10.5, 2.2, 1.0);
    b.railing('metal', 12, 5.5, 21, 5.5, 2.2, 1.0);
    b.railing('metal', 21.5, -2, 21.5, -10, 2.2, 1.0);
    b.railing('metal', 21, -2, 21, -18, 2.2, 1.0);
    b.railing('metal', 25, -2, 25, -18, 2.2, 1.0);
    // A-Platz: dünne Decke auf Stützen. Ein massiver Sockel würde an der Rampe eine
    // 2,5 m hohe Voxelwand erzeugen und den Aufstieg blockieren.
    b.box('concrete', 32, 1.85, -22, 14, 0.3, 8);
    for (const [x, z] of [[26, -25], [38, -25], [26, -19], [38, -19]]) b.cyl('concrete', x, z, 0, 1.85, 0.28, 8);
    b.ramp('concrete', 36, -12, 4, 6, 2.0, '-z');
    b.railing('metal', 34, -12, 34, -18, 0.0, 1.0);
    b.railing('metal', 38, -12, 38, -18, 0.0, 1.0);
    crate(26, -20, 2); crate(40, -16);
    b.box('stone', 43, 0.7, -26, 0.5, 1.4, 8);
    b.box('stone', 44, 0.7, -30, 10, 1.4, 0.5);
    b.decal('hazard', 32, -18, 7, 0.4, 2.02);

    // Long A mit zwei Toren, Fahrzeug und Pit.
    wallZ('wall', 38, 18, 33);
    for (const z of [26, 21]) {
        wallX('wall', 38, 42, z, 5, 0.5);
        wallX('wall', 46, 50, z, 5, 0.5);
        b.box('stone', 44, 4.5, z, 4, 0.8, 0.8);
    }
    wallZ('wall', 38, -12, 18);
    b.box('metal', 34, 1.2, 8, 4, 2.4, 7);
    b.box('stone', 49, 0.7, -5, 0.5, 1.4, 10);
    b.box('stone', 44, 0.7, 1, 10, 1.4, 0.5);
    b.box('stone', 44, 0.7, -9, 10, 1.4, 0.5);
    b.decal('stain', 36, 14, 5, 4);

    // B-Tunnel (Westen) mit Deck und oberem Zugang.
    wallZ('wall', -38, -10, 38);
    b.box('stone', -44, 5.25, 24, 12, 0.5, 28);
    b.box('stone', -44, 5.25, 0, 12, 0.5, 20);
    wallX('wall', -50, -47, 38, 5, 0.5);
    wallX('wall', -41, -38, 38, 5, 0.5);
    b.box('stone', -44, 4.5, 38, 6, 0.8, 0.8);
    for (const z of [8, 16, 24, 32]) b.box('lamp', -44, 5.0, z, 3, 0.08, 0.5);
    crate(-44, 28); crate(-32, 22);

    // B-Platz mit Toren, Fenster und Humvee.
    wallX('wall', -48, -22, -28);
    wallZ('wall', -44, -28, -8);
    wallX('wall', -44, -38, -10, 5, 0.5);
    wallX('wall', -32, -23, -10, 5, 0.5);
    b.box('stone', -35, 4.5, -10, 6, 0.8, 0.8);
    wallZ('wall', -24, -20, -10, 2.0, 0.5);
    b.box('wall', -24, 4.75, -15, 0.5, 1.5, 10);
    b.box('metal', -30, 1.25, -17, 4, 2.5, 7);
    crate(-40, -22); crate(-28, -22);
    barrel(-42, -16); barrel(-40, -16); barrel(-26, -26);
    b.decal('stain', -34, -20, 6, 5);

    // CT-Basis (Norden).
    wallX('wall', -22, -12, -38);
    wallX('wall', 8, 22, -38);
    b.box('stone', -2, 4.5, -38, 20, 0.8, 0.8);
    b.box('concrete', -10, 1, -33, 3, 2, 3);
    b.box('concrete', 4, 1, -33, 3, 2, 3);
    b.decal('hazard', 0, -38, 7, 0.4);

    // Sandfelsen, Markisen und Palmen außerhalb der Wege.
    for (const [x, z] of [[-44, -44], [44, -44], [-44, 20], [44, 30]]) b.sphere('stone', x, 0.9, z, 2.2, 0.9, 1.6, 7, 4);
    palm(-46, 30); palm(46, -30);

    return { id: 'arid', file: 'maps/arid.glb', parts: b.build() };
}

const ARENA_MATS = {
    foundry: FOUNDRY_MATS,
    terminal: TERMINAL_MATS,
    dust2: DUST2_MATS,
    vertigo: VERTIGO_MATS,
    arid: ARID_MATS
};

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
for (const arena of [buildFoundry(), buildTerminal(), buildDust2(), buildVertigo(), buildArid()]) {
    writeGlb(path.join(ROOT, arena.file), arena.parts, ARENA_MATS[arena.id]);
    // Spawnpunkte haben genau einen Eigentümer: maps/index.json.
    const entry = manifest.maps.find((m) => m.id === arena.id);
    console.log('  Spawns (maps/index.json):', JSON.stringify(entry && entry.spawns));
}

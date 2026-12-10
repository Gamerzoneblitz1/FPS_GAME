const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { loadTable, resolveNadeImpact, losBlocked, sourceHash } = require('./server/occluders.js');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

// --- Schutz vor zyklischen Payloads ---
// socket.io-parser laeuft bei zyklischen Objekten in einen Stack-Overflow und reisst
// den kompletten Server mit. Alles, was rausgeht, wird deshalb vorher in reine
// JSON-Daten umgewandelt (Zyklen, Funktionen, Socket-Referenzen fallen weg).
function toPlain(v, seen = new WeakSet(), depth = 0) {
    if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
    if (depth > 8 || seen.has(v)) return undefined;
    seen.add(v);
    if (Array.isArray(v)) return v.map((x) => toPlain(x, seen, depth + 1));
    if (v instanceof Date) return v.toISOString();
    const out = {};
    for (const k of Object.keys(v)) out[k] = toPlain(v[k], seen, depth + 1);
    return out;
}
const ioEmitRaw = io.emit.bind(io);
io.emit = (ev, ...args) => ioEmitRaw(ev, ...args.map((a) => toPlain(a)));

// Broadcast- und Raum-Emits laufen ueber BroadcastOperator: den Prototyp einmal absichern,
// damit auch socket.broadcast.emit und io.to(...).emit keine zyklischen Objekte sehen.
try {
    const proto = Object.getPrototypeOf(io.to('probe'));
    const rawBroadcast = proto.emit;
    if (typeof rawBroadcast === 'function' && !proto.__cs2safeEmit) {
        proto.__cs2safeEmit = true;
        proto.emit = function (ev, ...args) { return rawBroadcast.call(this, ev, ...args.map((a) => toPlain(a))); };
    }
} catch (e) { console.warn('Emit-Schutz (broadcast) nicht aktiv:', e.message); }

// Nur Spieldateien ausliefern: Quellcode, Spielstand und node_modules bleiben verborgen.
const BLOCKED_PATH = /^\/(server\.js|server\/|scripts\/|test\/|package(-lock)?\.json|data\/|node_modules\/|\.env|\.git)/i;
app.use((req, res, next) => {
    // req.path ist noch kodiert ("/%73erver.js"), express.static dekodiert aber selbst.
    // Deshalb hier dekodieren und normalisieren, sonst laesst sich der Quellcode
    // per Prozent-Kodierung oder /js/../server.js laden.
    let p = req.path;
    try { p = decodeURIComponent(p); } catch (e) { p = req.path; }
    p = path.posix.normalize(p);
    return BLOCKED_PATH.test(p) ? res.status(404).end() : next();
});
// --- Bandbreite sparen -----------------------------------------------------
// Render Hobby enthält 5 GB ausgehenden Traffic pro Monat. Ohne Zahlungsmittel
// schaltet Render alle Free-Dienste bis Monatsende ab, sobald das Limit erreicht
// ist. Karten-GLBs (1,5-11 MB) und der Client (rund 2 MB) sind der größte Anteil.
// Deshalb: gzip für Text und GLB, dazu ETag-Cache, damit Wiederbesucher die
// Karten nicht erneut übertragen bekommen. Die komprimierten Kopien bleiben im RAM.
const GZIP_EXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.svg', '.txt', '.glb', '.gltf']);
const GZIP_MIME = {
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json'
};
const GZIP_MIN_BYTES = 1024;               // kleinere Dateien lohnen nicht
const GZIP_CACHE_LIMIT = 48 * 1024 * 1024; // komprimierte Kopien im RAM
const gzipCache = new Map();
let gzipCacheBytes = 0;

function cacheControlFor(p) {
    if (p.startsWith('/vendor/')) return 'public, max-age=604800';   // 1 Woche
    if (/^\/(img|icons)\//.test(p)) return 'public, max-age=86400'; // 1 Tag
    // Karten und Code revalidieren per ETag: kein erneuter Download, aber
    // Aenderungen an Karten und Manifest sind sofort sichtbar.
    return 'no-cache';
}

function gzipForFile(key, file, cb) {
    const hit = gzipCache.get(key);
    if (hit) { gzipCache.delete(key); gzipCache.set(key, hit); return cb(hit); } // LRU
    fs.readFile(file, (err, raw) => {
        if (err) return cb(null, err);
        zlib.gzip(raw, { level: 6 }, (gzErr, out) => {
            if (gzErr) return cb(null, gzErr);
            gzipCache.set(key, out);
            gzipCacheBytes += out.length;
            while (gzipCacheBytes > GZIP_CACHE_LIMIT) {
                const [oldKey, oldBuf] = gzipCache.entries().next().value;
                gzipCache.delete(oldKey);
                gzipCacheBytes -= oldBuf.length;
            }
            cb(out);
        });
    });
}

app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // Kein Header = kein gzip; req.acceptsEncodings beachtet gzip;q=0 korrekt.
    if (!req.headers['accept-encoding'] || !req.acceptsEncodings('gzip')) return next();
    let p = req.path;
    try { p = decodeURIComponent(p); } catch (e) { return next(); }
    if (p === '' || p === '/') p = '/index.html';   // Startseite auch komprimieren
    const ext = path.extname(p).toLowerCase();
    if (!GZIP_EXT.has(ext)) return next();
    const file = path.resolve(__dirname, '.' + p);
    const rel = path.relative(__dirname, file).split(path.sep).join('/');
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return next();
    fs.stat(file, (err, stat) => {
        if (err || !stat.isFile() || stat.size < GZIP_MIN_BYTES) return next();
        const headers = {
            'Content-Type': GZIP_MIME[ext],
            'Cache-Control': cacheControlFor('/' + rel),
            'Vary': 'Accept-Encoding',
            'ETag': `W/"gz-${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
        };
        if (String(req.headers['if-none-match'] || '') === headers.ETag) {
            res.writeHead(304, headers);
            return res.end();
        }
        const key = `${file}|${stat.size}|${stat.mtimeMs}`;
        gzipForFile(key, file, (out, gzErr) => {
            if (gzErr || !out) return next();
            headers['Content-Encoding'] = 'gzip';
            headers['Content-Length'] = out.length;
            res.writeHead(200, headers);
            res.end(req.method === 'HEAD' ? undefined : out);
        });
    });
});
app.use(express.static(__dirname, {
    setHeaders(res, filePath) {
        const rel = path.relative(__dirname, filePath).split(path.sep).join('/');
        res.setHeader('Cache-Control', cacheControlFor('/' + rel));
    }
}));

// --- Spielerdaten ---
const players = {};  // id -> { x, y, z, health, name, kills, deaths }
const sockets = new Map();   // id -> Socket (für gezielte Nachrichten wie den Kauf-Status)

// --- Spawnpunkte aus map.js lesen ---
const FALLBACK_SPAWN_POINTS = [
    { x: -177, y: 2, z: -45 }, { x: -153, y: 2, z: -45 }, { x: 153, y: 2, z: -45 }, { x: 177, y: 2, z: -45 },
    { x: -177, y: 2, z: -33 }, { x: 177, y: 2, z: -33 }, { x: -168, y: 2, z: -12 }, { x: 168, y: 2, z: -12 },
    { x: -177, y: 2, z:  0  }, { x: 177,  y: 2, z:  0  }, { x: -168, y: 2, z:  12 }, { x: 168, y: 2, z:  12 },
    { x: -177, y: 2, z:  33 }, { x: 177,  y: 2, z:  33 }, { x: -177, y: 2, z:  45 }, { x: -153, y: 2, z: 45 },
    { x:  153, y: 2, z:  45 }, { x: 177,  y: 2, z:  45 }
];

function loadSpawnPointsFromGrid(file, fallback = null) {
    try {
        const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
        const tileMatch = src.match(/const\s+TILE_SIZE\s*=\s*([\d.]+)/);
        const gridStart = src.indexOf('const NEON_VAULT_GRID = [');
        if (!tileMatch || gridStart === -1) throw new Error('TILE_SIZE oder NEON_VAULT_GRID nicht gefunden');
        const literalStart = src.indexOf('[', gridStart);
        const literalEnd = src.indexOf('];', gridStart);
        const grid = new Function('return ' + src.slice(literalStart, literalEnd + 1))();
        const tile = parseFloat(tileMatch[1]);
        const cols = grid[0].length, rows = grid.length;
        const halfW = (cols * tile) / 2, halfD = (rows * tile) / 2;
        const points = [];
        for (let r = 0; r < rows; r++)
            for (let c = 0; c < cols; c++)
                if (grid[r][c] === 'C')
                    points.push({ x: c * tile - halfW + tile / 2, y: 2, z: r * tile - halfD + tile / 2 });
        if (points.length === 0) throw new Error('keine C-Felder im Grid gefunden');
        console.log(`Spawnpunkte (${file}): ${points.length} (Grid ${cols}x${rows}, TILE_SIZE ${tile})`);
        return points;
    } catch (err) {
        console.warn(`Keine Spawnpunkte (${file}):`, err.message);
        return fallback;   // nie die Spawns einer anderen Karte
    }
}

// ---------- Karten (maps/index.json) ----------
// Alle Karten liegen im Ordner maps/. Der Server hält EINE aktive Karte für alle Spieler (Umschalten nur, wenn man allein ist).
// Start-Karte: Umgebungsvariable MAP (z.B. MAP=italy) oder "default" aus der index.json.
const FALLBACK_MANIFEST = { default: 'neon-vault', maps: [{ id: 'neon-vault', name: 'Neon Vault Megaplex', type: 'grid', file: 'maps/neon-vault.js' }] };
function loadManifest() {
    try {
        const m = JSON.parse(fs.readFileSync(path.join(__dirname, 'maps', 'index.json'), 'utf8'));
        const maps = (Array.isArray(m.maps) ? m.maps : []).filter(e => e && typeof e.id === 'string' && typeof e.file === 'string')
            .map(e => ({ ...e, name: e.name || e.id, type: e.type === 'glb' ? 'glb' : 'grid' }));
        if (!maps.length) throw new Error('keine Karten eingetragen');
        return { default: maps.some(e => e.id === m.default) ? m.default : maps[0].id, maps };
    } catch (err) {
        console.warn('maps/index.json nicht lesbar - nur die eingebaute Karte:', err.message);
        return FALLBACK_MANIFEST;
    }
}
const MANIFEST = loadManifest();
let currentMapId = MANIFEST.maps.some(m => m.id === process.env.MAP) ? process.env.MAP : MANIFEST.default;
const spawnCache = {};      // Karten-ID -> Spawnpunkte aus Raster bzw. Manifest (null = unbekannt)
const learnedSpawns = {};   // Karten-ID -> Spawnpunkte, die ein Client nach dem Laden einer .glb-Karte gemeldet hat
function currentMapEntry() { return MANIFEST.maps.find(m => m.id === currentMapId) || MANIFEST.maps[0]; }
const finitePoint = (a) => a && [a.x, a.y, a.z].every(Number.isFinite);
function activeSpawnPoints() {
    const e = currentMapEntry();
    if (!(e.id in spawnCache)) {
        let pts = null;
        // Explizite Spawns haben Vorrang: nicht jedes Raster nutzt das Neon-Vault-Format.
        if (Array.isArray(e.spawns) && e.spawns.length) pts = e.spawns.map(a => ({ x: Number(a[0]), y: Number(a[1]), z: Number(a[2]) })).filter(finitePoint);
        else if (e.type === 'grid') pts = loadSpawnPointsFromGrid(e.file, e.id === 'neon-vault' ? FALLBACK_SPAWN_POINTS : null);
        spawnCache[e.id] = pts && pts.length ? pts : null;
    }
    return spawnCache[e.id] || learnedSpawns[e.id] || null; // null: noch keine bekannt -> der Client wählt selbst
}
// ---- Kartenrotation: alle ROUND_MINUTES Minuten (Standard 5) stimmen die Spieler über die nächste Karte ab ----
// Läuft nur, wenn mindestens 2 Karten in maps/index.json stehen. Umgebungsvariable ROUND_MINUTES=0 schaltet es ab.
const ROUND_MS = (process.env.ROUND_MINUTES !== undefined ? Number(process.env.ROUND_MINUTES) : 5) * 60000;
const VOTE_MS = process.env.VOTE_MS !== undefined ? Number(process.env.VOTE_MS) : 15000;
const rotationOn = () => ROUND_MS > 0;   // Modus wechselt immer, Karte nur bei 2+ Karten wählbar
let roundEndsAt = Date.now() + ROUND_MS;
let mapVote = null; // { options: [id], votes: { socketId: mapId }, endsAt }
function mapInfoPayload() {
    return {
        id: currentMapId, maps: MANIFEST.maps.map(m => ({ id: m.id, name: m.name, modes: mapModes(m.id) })), mode: currentMode, modeName: MODE_NAMES[currentMode],
        roundLeftMs: rotationOn() && !mapVote ? Math.max(0, roundEndsAt - Date.now()) : null
    };
}
function votePayload() {
    const counts = {};
    if (mapVote) for (const id of Object.values(mapVote.votes)) counts[id] = (counts[id] || 0) + 1;
    return mapVote && {
        nextMode: mapVote.nextMode, nextModeName: MODE_NAMES[mapVote.nextMode],
        options: mapVote.options.map(id => ({ id, name: (MANIFEST.maps.find(m => m.id === id) || {}).name || id })),
        leftMs: Math.max(0, mapVote.endsAt - Date.now()), counts
    };
}
console.log('Karten:', MANIFEST.maps.map(m => m.id).join(', '), '| aktiv:', currentMapId);

// ---------- Waffen-Werte (Anti-Cheat) ----------
// Der Server rechnet Schaden, Feuerrate und Magazin SELBST aus diesen Werten - der Client darf nur melden "ich habe
// Waffe X abgefeuert / getroffen". Die Werte werden direkt aus js/weapon.js gelesen (eine Quelle der Wahrheit, wie bei
// der Map); schlägt das fehl, gilt die Rückfall-Tabelle (muss dann mit weapon.js übereinstimmen).
// Reihenfolge und Werte müssen zu WEAPON_CONFIGS in js/weapon.js passen (Index = Waffen-Slot).
const FALLBACK_WEAPONS = [
    { name: 'AK-47',        price: 2700, damage: 36,  pellets: 1, fireCooldown: 0.1,   magSize: 30, reloadDuration: 2500, armorPen: 0.775, team: 'T',    cat: 'rifle' },
    { name: 'Desert Eagle', price: 700,  damage: 53,  pellets: 1, fireCooldown: 0.225, magSize: 7,  reloadDuration: 2200, armorPen: 0.938, team: 'both', cat: 'pistol' },
    { name: 'AWP',          price: 4750, damage: 115, pellets: 1, fireCooldown: 1.46,  magSize: 5,  reloadDuration: 3700, armorPen: 0.975, team: 'both', cat: 'rifle' },
    { name: 'MP5-SD',       price: 1500, damage: 27,  pellets: 1, fireCooldown: 0.075, magSize: 30, reloadDuration: 2300, armorPen: 0.62,  team: 'both', cat: 'smg' },
    { name: 'Nova',         price: 1050, damage: 13,  pellets: 8, fireCooldown: 0.88,  magSize: 8,  reloadDuration: 2600, armorPen: 0.5,   team: 'CT',   cat: 'shotgun' },
    { name: 'R8 Revolver',  price: 600,  damage: 55,  pellets: 1, fireCooldown: 0.5,   magSize: 8,  reloadDuration: 2100, armorPen: 0.938, team: 'both', cat: 'pistol' },
    { name: 'Knife',        price: 0,    damage: 40,  pellets: 1, fireCooldown: 0.55,  magSize: 1,  reloadDuration: 1000, infinite: true, melee: 2.7, armorPen: 0, team: 'both', cat: 'knife' },
    { name: 'Glock-18',     price: 200,  damage: 30,  pellets: 1, fireCooldown: 0.15,  magSize: 20, reloadDuration: 2000, armorPen: 0.47,  team: 'T',    cat: 'pistol' },
    { name: 'USP-S',        price: 200,  damage: 35,  pellets: 1, fireCooldown: 0.17,  magSize: 12, reloadDuration: 2100, armorPen: 0.505, team: 'CT',   cat: 'pistol' },
    { name: 'P250',         price: 300,  damage: 38,  pellets: 1, fireCooldown: 0.12,  magSize: 13, reloadDuration: 2200, armorPen: 0.64,  team: 'both', cat: 'pistol' },
    { name: 'M4A4',         price: 3100, damage: 33,  pellets: 1, fireCooldown: 0.09,  magSize: 30, reloadDuration: 3000, armorPen: 0.7,   team: 'CT',   cat: 'rifle' },
    { name: 'M4A1-S',       price: 2900, damage: 38,  pellets: 1, fireCooldown: 0.1,   magSize: 20, reloadDuration: 3000, armorPen: 0.7,   team: 'CT',   cat: 'rifle' },
    { name: 'Galil AR',     price: 1800, damage: 30,  pellets: 1, fireCooldown: 0.09,  magSize: 35, reloadDuration: 2800, armorPen: 0.775, team: 'T',    cat: 'rifle' },
    { name: 'AUG',          price: 3300, damage: 28,  pellets: 1, fireCooldown: 0.09,  magSize: 30, reloadDuration: 3000, armorPen: 0.9,   team: 'CT',   cat: 'rifle' },
    { name: 'SG 553',       price: 3000, damage: 30,  pellets: 1, fireCooldown: 0.09,  magSize: 30, reloadDuration: 3000, armorPen: 0.9,   team: 'T',    cat: 'rifle' },
    { name: 'MAC-10',       price: 1050, damage: 29,  pellets: 1, fireCooldown: 0.075, magSize: 30, reloadDuration: 2200, armorPen: 0.575, team: 'T',    cat: 'smg' },
    { name: 'MP9',          price: 1250, damage: 26,  pellets: 1, fireCooldown: 0.07,  magSize: 30, reloadDuration: 2200, armorPen: 0.6,   team: 'CT',   cat: 'smg' },
    { name: 'P90',          price: 2350, damage: 26,  pellets: 1, fireCooldown: 0.07,  magSize: 50, reloadDuration: 3200, armorPen: 0.69,  team: 'both', cat: 'smg' },
    { name: 'XM1014',       price: 2000, damage: 13,  pellets: 6, fireCooldown: 0.25,  magSize: 7,  reloadDuration: 3200, armorPen: 0.8,   team: 'both', cat: 'shotgun' },
    { name: 'SSG 08',       price: 1700, damage: 88,  pellets: 1, fireCooldown: 1.5,   magSize: 10, reloadDuration: 3000, armorPen: 0.85,  team: 'both', cat: 'rifle' }
];
function loadWeaponTable() {
    try {
        const src = fs.readFileSync(path.join(__dirname, 'js', 'weapon.js'), 'utf8');
        const start = src.indexOf('export const WEAPON_CONFIGS = [');
        const end = src.indexOf('\n];', start);
        if (start === -1 || end === -1) throw new Error('WEAPON_CONFIGS nicht gefunden');
        const text = src.slice(src.indexOf('[', start), end + 3).replace(/buildModel:\s*\w+/g, 'buildModel: null');
        const table = new Function('return ' + text)().map(c => ({
            name: String(c.name), price: Number(c.price || 0), damage: Number(c.damage), pellets: Number(c.pellets || 1),
            fireCooldown: Number(c.fireCooldown), magSize: Number(c.magSize), reloadDuration: Number(c.reloadDuration),
            infinite: !!c.infiniteAmmo, melee: Number(c.melee || 0),
            team: c.team === 'T' || c.team === 'CT' ? c.team : 'both',
            cat: String(c.cat || ''),
            armorPen: Math.max(0, Math.min(1, Number(c.armorPen || 0)))
        }));
        if (!table.length || !table.every(w => [w.damage, w.pellets, w.fireCooldown, w.magSize, w.reloadDuration].every(v => Number.isFinite(v) && v > 0))) {
            throw new Error('ungültige Werte in WEAPON_CONFIGS');
        }
        console.log('Waffen-Werte aus js/weapon.js:', table.map(w => `${w.name} ${w.damage}${w.pellets > 1 ? 'x' + w.pellets : ''}`).join(', '));
        return table;
    } catch (err) {
        console.warn('Rückfall-Waffentabelle:', err.message);
        return FALLBACK_WEAPONS;
    }
}
const WEAPONS = loadWeaponTable();
// Schutz gegen stille Drift: Wenn die Quelle gelesen wurde, muss die Rückfall-Tabelle exakt dazu passen.
// Sonst würde ein vergessener Fallback bei einem späteren Parserfehler andere Anti-Cheat-Werte liefern.
const WEAPON_CHECK_FIELDS = ['name', 'price', 'damage', 'pellets', 'fireCooldown', 'magSize', 'reloadDuration', 'armorPen', 'team', 'cat'];
function fallbackMatches(table) {
    return table.length === FALLBACK_WEAPONS.length && table.every((w, i) => {
        const f = FALLBACK_WEAPONS[i];
        return WEAPON_CHECK_FIELDS.every(k => w[k] === f[k])
            && !!w.infinite === !!f.infinite
            && Number(w.melee || 0) === Number(f.melee || 0);
    });
}
if (WEAPONS !== FALLBACK_WEAPONS && !fallbackMatches(WEAPONS)) {
    throw new Error('FALLBACK_WEAPONS passt nicht zu WEAPON_CONFIGS in js/weapon.js - Rückfall-Tabelle aktualisieren');
}
// Das Messer ist NICHT mehr der letzte Eintrag (danach kommen neue Waffen), sondern der Eintrag mit melee > 0.
const KNIFE = Math.max(0, WEAPONS.findIndex(w => w.melee > 0));   // Messer: immer erlaubt, kein Magazin

// ---------- Granaten-Werte (Anti-Cheat) ----------
// Gleiches Prinzip wie bei den Waffen: der Server liest Preis, Zündzeit, Radius, Schaden und Höchstzahl
// direkt aus js/grenades.js. Der Client darf nur melden "ich kaufe/wirf Granate X" - Schaden, Anzahl und
// Wurfweite prüft der Server selbst. Schlägt das Lesen fehl, gilt die Rückfall-Tabelle (muss passen).
const FALLBACK_GRENADES = {
    he:    { name: 'HE-Granate',   price: 300, fuse: 1.6, radius: 9, damage: 98, max: 1 },
    flash: { name: 'Blendgranate', price: 200, fuse: 1.5, radius: 8, damage: 0,  max: 2 },
    smoke: { name: 'Rauchgranate', price: 300, fuse: 2.0, radius: 4, damage: 0,  max: 1 }
};
function loadGrenadeTable() {
    try {
        const src = fs.readFileSync(path.join(__dirname, 'js', 'grenades.js'), 'utf8');
        const start = src.indexOf('export const GRENADES = {');
        const end = src.indexOf('\n};', start);
        if (start === -1 || end === -1) throw new Error('GRENADES nicht gefunden');
        const raw = new Function('return ' + src.slice(src.indexOf('{', start), end + 3))();
        const table = {};
        for (const type of ['he', 'flash', 'smoke']) {
            const g = raw[type];
            if (!g) throw new Error('Granate fehlt: ' + type);
            table[type] = {
                name: String(g.name), price: Math.max(0, Number(g.price) || 0),
                fuse: Number(g.fuse), radius: Number(g.radius), damage: Number(g.damage), max: Number(g.max)
            };
            if (![table[type].fuse, table[type].radius, table[type].max].every(v => Number.isFinite(v) && v > 0)) {
                throw new Error('ungültige Werte bei ' + type);
            }
        }
        console.log('Granaten-Werte aus js/grenades.js:', Object.keys(table).map(k => `${table[k].name} ${table[k].price}$ ${table[k].fuse}s`).join(', '));
        return table;
    } catch (err) {
        console.warn('Rückfall-Granatentabelle:', err.message);
        return FALLBACK_GRENADES;
    }
}
const NADES = loadGrenadeTable();
const NADE_KEYS = ['he', 'flash', 'smoke'];
const emptyNades = () => ({ he: 0, flash: 0, smoke: 0 });
const nadeMax = (type) => (NADES[type] ? NADES[type].max : 0);
const nadePrice = (p, type) => (p && p.tester) || !isTeamMode() ? 0 : (NADES[type] ? NADES[type].price : 0);
function sanitizeNades(src) {
    const out = emptyNades();
    for (const type of NADE_KEYS) out[type] = Math.max(0, Math.min(nadeMax(type), Math.floor(Number(src && src[type]) || 0)));
    return out;
}
let nextNadeId = 1;
const nadeTimers = new Map();   // Wurf-ID -> Zünd-Timer (nur zum Aufräumen bei Rundenwechsel)
// Granaten-Occluder: Wandboxen plus exakte Flächen- und Slope-Dreiecke der aktuellen Karte,
// vorab aus der GLB erzeugt (maps/<id>.occluders.json). Fehlt sie oder passt der Quellhash
// nicht, werden alle Granatenwürfe (HE, Blitz, Rauch) abgelehnt (fail closed); der Server läuft weiter.
let occluders = null;
const occluderCache = new Map();
// Optionaler Tabellenordner, u. a. für isolierte End-to-End-Tests; Standard bleibt maps/.
const OCCLUDER_DIR = process.env.OCCLUDERS_DIR || path.join(__dirname, 'maps');
function occludersFor(mapId) {
    if (!occluderCache.has(mapId)) {
        const entry = MANIFEST.maps.find(m => m.id === mapId) || currentMapEntry();
        let expectedHash = null;
        if (entry && entry.file) {
            try { expectedHash = sourceHash(path.join(__dirname, entry.file), entry); }
            catch (err) { expectedHash = null; }
        }
        const table = expectedHash
            ? loadTable(path.join(OCCLUDER_DIR, mapId + '.occluders.json'), mapId, expectedHash)
            : null;
        if (table) console.log('Granaten-Occluder:', mapId, table.wallCount, 'Wandboxen +', table.floorCount, 'Flächen-Dreiecke +', table.slopeCount, 'Slope-Dreiecke');
        else console.warn('Granaten-Occluder: keine gültige Occluder-Tabelle für', mapId, '- Granatenwürfe werden abgelehnt');
        occluderCache.set(mapId, table);
    }
    return occluderCache.get(mapId);
}
occluders = occludersFor(currentMapId);
const HIT_WINDOW_MS = 1500;     // ein Treffer muss zu einem Schuss der letzten 1.5 s gehören
const HIT_RADIUS = 3.5;         // Meter: so weit darf der Einschlagspunkt von der (zeitversetzt gemeldeten) Zielposition entfernt sein
const SHOT_ORIGIN_MAX = 8;      // Meter: Mündung darf nicht weit vom gemeldeten Spieler entfernt sein
const SHOT_RANGE_MAX = 500;     // Meter: längster erlaubter Schuss (Map ist ca. 363 m lang)

// Kampf-Zustand eines Spielers (bei Beitritt und bei jedem Respawn zurückgesetzt, wie die vollen Magazine im Client)
function resetCombatState(p) {
    p.mags = WEAPONS.map(w => ({ ammo: w.magSize, reloadUntil: 0 }));
    p.tokens = WEAPONS.map(() => 2);          // Feuerrate: Token-Eimer, max. 2 (kleine Toleranz für Netzwerk-Schwankungen)
    p.tokenAt = WEAPONS.map(() => Date.now());
    p.shot = null;                             // letzter akzeptierter Schuss (Grundlage für Treffer)
}

// Einfache Nachrichten-Begrenzung (pro Spieler und Nachrichtenart), schützt vor Flut-Angriffen
function rateOk(p, key, perSecond) {
    const now = Date.now();
    p.rl = p.rl || {};
    const r = p.rl[key] || (p.rl[key] = { t0: now, n: 0 });
    if (now - r.t0 >= 1000) { r.t0 = now; r.n = 0; }
    return ++r.n <= perSecond;
}

// Darf dieser Schuss fallen? Prüft Waffe, Ausrüstung, Magazin, Nachladen, Feuerrate, Position und Reichweite.
function acceptShot(me, w, start, end, now) {
    const cfg = WEAPONS[w];
    if (!cfg || !(w === KNIFE || me.loadout.includes(w))) return false;   // nur die gekauften Waffen + Messer
    const mag = me.mags[w];
    if (cfg.infinite) mag.ammo = 1, mag.reloadUntil = 0;           // Messer: unbegrenzt
    if (mag.reloadUntil) {
        if (now < mag.reloadUntil) return false;                   // lädt noch nach
        mag.ammo = cfg.magSize; mag.reloadUntil = 0;
    }
    if (mag.ammo <= 0) return false;                               // Magazin leer (Client muss erst 'reloadStarted' melden)
    // Feuerrate: Token-Eimer füllt sich mit 1 Schuss pro Cooldown
    me.tokens[w] = Math.min(2, me.tokens[w] + (now - me.tokenAt[w]) / (cfg.fireCooldown * 1000));
    me.tokenAt[w] = now;
    if (me.tokens[w] < 1) return false;
    // Mündung muss in der Nähe des Spielers sein, Schuss nicht absurd lang
    if (Math.hypot(start.x - me.x, start.y - (me.y + EYE), start.z - me.z) > SHOT_ORIGIN_MAX) return false;
    if (Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) > (cfg.melee ? cfg.melee + 1.5 : SHOT_RANGE_MAX)) return false;

    me.tokens[w] -= 1;
    if (!cfg.infinite) mag.ammo -= 1;
    me.shot = { t: now, w, ends: [end], credits: cfg.pellets, tracers: cfg.pellets - 1 };
    return true;
}

// Liegt der Einschlagspunkt in der Nähe des Ziels? (Zielposition: x/z Mitte, y = Augenhöhe - 1.5; Körper ca. y-0.5 .. y+1.75)
function hitPlausible(end, target) {
    return Math.hypot(end.x - target.x, end.z - target.z) <= HIT_RADIUS && end.y >= target.y - 1.5 && end.y <= target.y + 3.0;
}
const MIN_SAFE_SPAWN_DISTANCE = 40;

// ---------- Kaufen wie in CS2: Geld, Kaufzone, Kaufzeit ----------
// Im Bomben-/Rettungsmodus kostet jede Waffe Geld (Preise stehen in js/weapon.js). Geld gibt es für Kills, das
// Legen/Entschärfen der Bombe und den Rundenausgang. Gekauft wird am eigenen Spawn (Kaufzone) während der Kaufzeit -
// oder im Tod für die nächste Runde. Im Deathmatch bleibt das Kaufen gratis, sonst steckt man dort ohne Waffe fest.
const MONEY_START = 800, MONEY_MAX = 16000, MONEY_KILL = 300, MONEY_WIN = 3250, MONEY_LOSS = 1400;
const MONEY_PLANT = 300, MONEY_DEFUSE = 300;
const ARMOR_PRICE = 1000, ARMOR_MAX = 100;
const BUY_TIME_SEC = 25, BUY_ZONE_R = 12;
// Reconnect: so lange hält der Server Geld, Weste und Loadout eines getrennten Spielers (pro Name + Client-Token).
// Danach startet er wie ein neuer Spieler mit MONEY_START. Ein Matchwechsel verwirft den Puffer; nur ein
// kurzer Leerlauf (letzter Spieler weg) behält ihn für den Reconnect.
const RECONNECT_GRACE_SEC = Number(process.env.RECONNECT_GRACE_SEC);
const RECONNECT_GRACE_MS = Math.max(0, Number.isFinite(RECONNECT_GRACE_SEC) ? RECONNECT_GRACE_SEC : 90) * 1000;
const reconnectCache = new Map();          // nameKey|token -> { money, armor, helmet, loadout, at }
const RECONNECT_CACHE_MAX = 256;            // harte Obergrenze gegen Namens-/Token-Spam
let freshMatchSocket = null;               // Auto-Start nach leerem Server: dieser Socket entscheidet, ob das Match weiterläuft
const pendingRestores = new Map();          // socketId -> { rkey, saved }: wartet auf die Entscheidung des ersten Sockets
const clampMoney = (v) => Math.max(0, Math.min(MONEY_MAX, Math.round(Number(v) || 0)));
const buyPrice = (w) => (isTeamMode() ? (WEAPONS[w] ? WEAPONS[w].price : 0) : 0);

// Slots eines Spielers immer als zwei Einträge (null = leer)
const loadoutSlots = (p) => [p.loadout[0] ?? null, p.loadout[1] ?? null];
function setLoadoutSlots(p, slots) { p.loadout = [slots[0] ?? null, slots[1] ?? null]; }
// Slot nach Waffentyp wie in CS2: Pistolen/Revolver in den Sekundär-Slot (Taste 2),
// jede andere Schusswaffe in den Primär-Slot (Taste 1).
const slotForWeapon = (w) => (WEAPONS[w] && WEAPONS[w].cat === 'pistol' ? 1 : 0);

function buyWindow(p) {
    if (!p) return { ok: false, reason: 'dead' };
    if (p.dead) return { ok: true };                          // im Tod für die nächste Runde kaufen
    if (!isTeamMode()) return { ok: true };                    // Deathmatch: keine Kaufzone/Zeit
    if (p.tester) return { ok: true };                         // Test-Account: alle Waffen überall ausprobieren
    if (obj.phase !== 'live') return { ok: false, reason: 'phase' };
    if (obj.liveStart && buyTimeLeftMs() <= 0) return { ok: false, reason: 'time' };
    const lay = curLayout();
    if (!lay || !p.team) return { ok: true };
    const base = p.team === 'T' ? lay.t : lay.ct;
    return base && near(p, base, BUY_ZONE_R) ? { ok: true } : { ok: false, reason: 'zone' };
}

function buyTimeLeftMs() {
    return isTeamMode() && obj.phase === 'live' && obj.liveStart
        ? Math.max(0, BUY_TIME_SEC * 1000 - (Date.now() - obj.liveStart)) : 0;
}

function buyStatePayload(p) {
    const win = buyWindow(p);
    return {
        money: clampMoney(p.money), armor: Math.max(0, Math.round(p.armor || 0)), helmet: !!p.helmet,
        canBuy: win.ok, reason: win.reason || '', free: !isTeamMode(),
        buyLeftMs: buyTimeLeftMs(), dead: !!p.dead,
        prices: WEAPONS.map((w, i) => (p.tester ? 0 : buyPrice(i))), armorPrice: isTeamMode() && !p.tester ? ARMOR_PRICE : 0,
        nades: sanitizeNades(p.nades),
        nadePrices: NADE_KEYS.map(t => nadePrice(p, t)), nadeMax: NADE_KEYS.map(t => nadeMax(t)),
        slots: loadoutSlots(p), team: p.team || null, tester: !!p.tester,
        weaponTeams: WEAPONS.map(w => w.team || 'both')
    };
}
function emitBuyState(id) {
    const p = players[id], s = sockets.get(id);
    if (p && s) s.emit('buyState', buyStatePayload(p));
}

// Reconnect-Stand auf einen Spieler anwenden (Geld, Weste, Helm, Loadout, Punktestand).
function applyReconnect(me, saved, socketId) {
    me.money = clampMoney(saved.money);
    me.armor = Math.max(0, Math.min(ARMOR_MAX, Math.round(saved.armor || 0)));
    me.helmet = !!saved.helmet;
    setLoadoutSlots(me, saved.loadout || [null, null]);
    // Kills/Tode/Spritzen gehören zum Spielstand: sonst fällt der Spieler im Leaderboard zurück,
    // obwohl er nur die Verbindung verloren hat.
    me.kills = Math.max(0, Math.floor(Number(saved.kills) || 0));
    me.deaths = Math.max(0, Math.floor(Number(saved.deaths) || 0));
    me.syringes = Math.max(0, Math.floor(Number(saved.syringes) || 0));
    me.nades = sanitizeNades(saved.nades);
    resetCombatState(me);
    broadcastLeaderboard();
    console.log('Reconnect übernommen:', me.name || socketId, '| Geld', me.money, '| Kills', me.kills, '| Slots', JSON.stringify(loadoutSlots(me)));
    const s = sockets.get(socketId);
    if (s) {
        s.emit('modeNotice', { text: 'Verbindung wiederhergestellt: Geld, Loadout und Punktestand übernommen' });
        // Wiederhergestellte Heilspritzen sofort im HUD zeigen (sonst steht nach einem Reload x0 da).
        s.emit('syringeUpdate', { count: me.syringes });
    }
    emitBuyState(socketId);
}

// Wartende Reconnects anwenden, nachdem der erste Socket entschieden hat, dass das Match weiterläuft.
function applyPendingReconnects() {
    for (const [sid, entry] of pendingRestores) {
        const p = players[sid];
        if (!p || !p.nameSet || !sockets.has(sid)) continue;
        if (!reconnectCache.has(entry.rkey) || Date.now() - entry.saved.at > RECONNECT_GRACE_MS) continue;
        applyReconnect(p, entry.saved, sid);
        reconnectCache.delete(entry.rkey);
    }
    pendingRestores.clear();
}
function addMoney(id, amount) {
    const p = players[id];
    if (!p || !isTeamMode() || !amount) return;
    p.money = clampMoney((p.money ?? MONEY_START) + amount);
    emitBuyState(id);
}

// ---------- Abgelegte Waffen am Boden (aufheben wie in CS2) ----------
const weaponDrops = [];      // { id, w, x, y, z, at }
let nextDropId = 1;
const MAX_DROPS = 40;
function addWeaponDrop(p, w) {
    if (!p || !WEAPONS[w] || w === KNIFE) return null;
    const d = { id: nextDropId++, w, x: +p.x, y: +p.y, z: +p.z, at: Date.now() };
    weaponDrops.push(d);
    while (weaponDrops.length > MAX_DROPS) weaponDrops.shift();
    io.emit('weaponDropped', d);
    return d;
}
function clearDrops() {
    if (!weaponDrops.length) return;
    weaponDrops.length = 0;
    io.emit('dropsCleared', {});
}

// ---------- Schaden wie in CS2: Trefferzonen + Weste ----------
// armorPen = Anteil des Schadens, den die Weste nicht abfängt (0..1); die Weste absorbiert den Rest.
const HITGROUPS = { head: 4, chest: 1, stomach: 1.25, legs: 0.75 };
function applyDamage(victim, base, part, armorPen = 0) {
    const mult = HITGROUPS[part] || 1;
    let dmg = base * mult;
    const armored = part !== 'legs' && (victim.armor || 0) > 0 && (part !== 'head' || victim.helmet);
    if (armored) {
        const pen = Math.max(0, Math.min(1, Number(armorPen) || 0));
        const absorb = Math.min(victim.armor, dmg * 0.5 * (1 - pen));
        victim.armor = Math.max(0, victim.armor - absorb);
        dmg -= absorb;
    }
    const dealt = Math.max(1, Math.round(dmg));
    victim.health -= dealt;
    return { damage: dealt, remaining: Math.max(0, victim.health), armor: Math.max(0, Math.round(victim.armor || 0)), armored };
}

// HE-Wirkung: Schaden im Umkreis. Die Geometrie kommt aus dem gemeinsamen Impact-Pfad
// (resolveNadeImpact); dieselbe geprüfte Tabelle prüft hier die Sichtlinie vom Explosionspunkt
// zur Körpermitte. Client-Kollisionen sind nicht vertrauenswürdig. Eigene Granaten machen
// deutlich weniger Schaden (kein One-Shot).
function nadeDamage(table, throwerId, at, g, dir, hitBox = -1) {
    if (!table) return;   // ohne geprüfte Tabelle keine HE-Schäden (fail closed)
    const thrower = players[throwerId];
    for (const [id, p] of Object.entries(players)) {
        if (p.dead || p.noRespawn) continue;
        if ((p.protectUntil || 0) > Date.now()) continue;
        if (isTeamMode() && thrower && p.team && thrower.team && p.team === thrower.team) continue;   // kein Teamschaden
        const dist = Math.hypot(p.x - at.x, (p.y + 1) - at.y, p.z - at.z);   // Körpermitte ca. 1 m über den Füßen
        if (dist > g.radius) continue;
        // Wand zwischen Explosion und Opfer: kein Schaden. `dir` (Auge→Explosion) sagt, ob das
        // Opfer auf der Werferseite der getroffenen Fläche steht; der Detonations-Occluder und
        // angrenzende Flächen am selben Punkt werden in Explosionsnähe ignoriert, eine zweite
        // Wand blockiert weiterhin.
        if (losBlocked(table, p.x, p.y + 1, p.z, at.x, at.y, at.z,
            dir ? dir.x : 0, dir ? dir.y : 0, dir ? dir.z : 0, 0.2, hitBox)) continue;
        const k = 1 - dist / g.radius;
        const self = id === throwerId;
        const damage = Math.max(1, Math.round(g.damage * k * k * (self ? 0.45 : 1)));
        const res = applyDamage(p, damage, 'stomach', 0.5);
        io.emit('playerHealthUpdate', { id, health: Math.max(0, p.health), armor: res.armor });
        if (p.health <= 0) killPlayer(id, throwerId, 'he');
    }
}

// --- Reset-Button-Regeln ---
const LAST_ATTACKER_WINDOW_MS = 10000; // Schaden älter als 10s zählt nicht mehr als "wurde getötet von"
const RESET_COOLDOWN_MS = 5000;
const SYRINGE_KILL_INTERVAL = 5;       // alle 5 Kills gibt es eine Heilspritze

function getRandomSpawnPoint(excludeId) {
    const SPAWN_POINTS = activeSpawnPoints();
    if (!SPAWN_POINTS) return null;
    const others = Object.values(players).filter((_, i) => Object.keys(players)[i] !== excludeId);
    const dist = (p) => others.length === 0 ? Infinity : Math.min(...others.map(o => Math.hypot(p.x - o.x, p.z - o.z)));
    let candidates = SPAWN_POINTS.filter(p => dist(p) >= MIN_SAFE_SPAWN_DISTANCE);
    if (candidates.length === 0) candidates = [SPAWN_POINTS.reduce((a, b) => dist(a) >= dist(b) ? a : b)];
    return { ...candidates[Math.floor(Math.random() * candidates.length)] };
}

// Räumlich nächster anderer Spieler (Fallback-Killer beim Reset, wenn niemand kürzlich Schaden gemacht hat)
function findNearestOtherPlayer(id) {
    const me = players[id];
    if (!me) return null;
    let best = null, bestDist = Infinity;
    for (const [otherId, o] of Object.entries(players)) {
        if (otherId === id || o.isBot) continue;
        const d = Math.hypot(me.x - o.x, me.y - o.y, me.z - o.z);
        if (d < bestDist) { bestDist = d; best = otherId; }
    }
    return best;
}

// Zentrale Kill-Logik: wird von normalen Treffern UND vom Reset-Button benutzt (Kill Feed,
// Leaderboard, Respawn laufen dadurch immer über denselben Pfad).
// killerId = null -> kein Killer (Reset, wenn man allein auf dem Server ist): keine Statistik-Änderung.
function killPlayer(victimId, killerId, reason = 'hit') {
    const victim = players[victimId];
    if (!victim) return;
    // Handy im Hintergrund (AFK): ein stehendes Ziel zählt nicht als Kill und nicht als Tod
    const victimAway = !!victim.away;
    const killer = (killerId && killerId !== victimId) ? players[killerId] : null;

    if (killer && !victimAway) {
        killer.kills = (killer.kills || 0) + 1;
        // Heilspritze als Belohnung: alle SYRINGE_KILL_INTERVAL Kills (5, 10, 15, ...)
        if (killer.kills % SYRINGE_KILL_INTERVAL === 0) {
            killer.syringes = (killer.syringes || 0) + 1;
            io.to(killerId).emit('syringeUpdate', { count: killer.syringes, awarded: true });
        }
        if (!killer.isBot && !victim.isBot) addMoney(killerId, MONEY_KILL);   // Kopfgeld nur für Spielerkills – Bots sind keine Geldquelle
    }
    if (!victimAway && (killer || reason !== 'reset')) victim.deaths = (victim.deaths || 0) + 1;

    victim.health = 100;
    victim.armor = 0; victim.helmet = false;              // Weste/Helm gehen mit dem Leben verloren (CS-like)
    victim.nades = emptyNades();                          // Granaten gehen mit dem Tod verloren (wie in CS2)
    victim.lastAttacker = null;
    victim.lastDamageTime = 0;
    victim.dead = true;                                   // wartet auf Waffenwahl/Respawn-Bestätigung des Clients
    clearTimeout(victim.deadTimer);
    victim.deadTimer = setTimeout(() => endDeadState(victimId), victim.isBot ? BOT_RESPAWN_MS : DEAD_TIMEOUT_MS); // Sicherung, falls der Client nie bestätigt (Bots: feste Wartezeit)

    // Wie in CS2: die Waffen des Toten bleiben am Boden liegen und können wieder aufgehoben werden
    if (!victimAway) {
        for (const w of loadoutSlots(victim)) if (w !== null) addWeaponDrop(victim, w);
        setLoadoutSlots(victim, [null, null]);
        emitBuyState(victimId);          // Client leert seine Slots (die Waffen liegen jetzt am Boden)
    }
    if (victimAway) emitBuyState(victimId);   // Weste/Helm sind mit dem Tod weg (HUD + Kaufmenü aktualisieren)
    victim.hold = false;
    const tsp = isTeamMode() && curLayout() ? teamSpawnPos(victim) : null;
    const randomSpawn = tsp ? null : getRandomSpawnPoint(victimId);
    // respawnPos ist eine Fußposition; der Client setzt die Kamera um EYE nach oben.
    const respawnPos = tsp ? { x: tsp.x, y: tsp.y, z: tsp.z }
        : (randomSpawn ? { x: randomSpawn.x, y: randomSpawn.y - EYE, z: randomSpawn.z } : null);
    if (respawnPos) Object.assign(victim, respawnPos);
    objectiveOnKill(victim);

    const killWeapon = reason === 'he' ? null : (killer && killer.shot && Number.isInteger(killer.shot.w) ? killer.shot.w : null);
    io.emit('playerKilled', {
        killerId: killer ? killerId : null,
        killerName: killer ? (killer.name || killerId.slice(0, 6)) : (killerId && killerId === victimId ? 'eigener Granate' : 'Reset'),
        victimId,
        victimName: victim.name || victimId.slice(0, 6),
        respawnPos,
        weapon: killWeapon,
        reason
    });
    broadcastLeaderboard();
}

// ---------- Spielstand-Speicher (Fortschritt pro Name) ----------
// Standard: JSON-Datei. ACHTUNG Render (Free): Das Dateisystem wird bei jedem Neustart/Deploy zurückgesetzt!
// Dauerhaft wird es auf zwei Wegen:
//   1) Render "Persistent Disk" einbinden und DATA_DIR auf den Mount-Pfad setzen (z.B. /var/data), oder
//   2) kostenlose Redis-Datenbank bei Upstash anlegen und UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
//      als Environment-Variablen setzen (dann wird automatisch Upstash benutzt).
// Zusätzlich hält jeder Client eine lokale Kopie (localStorage), die beim Einloggen mit dem Server abgeglichen wird
// (das jeweils höhere XP gewinnt) - so geht auch nach einem Server-Reset nichts verloren, solange man denselben Browser nutzt.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'progress.json');
const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL;
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const useUpstash = !!(UPSTASH_URL && UPSTASH_TOKEN && typeof fetch === 'function');
// "Dauerhaft" = der Spielstand überlebt Neustarts/Deploys: Upstash-Datenbank oder eingebundene Render-Disk (DATA_DIR gesetzt)
const storageDurable = useUpstash || !!process.env.DATA_DIR;
const MAX_XP = 200000000;
const MAX_XP_PER_SAVE = 5000;   // so viel XP kann zwischen zwei Speicherungen (ca. 4 s) nie legitim dazukommen
const SAVE_INTERVAL_MS = 5000;

const profileCache = new Map(); // nameKey -> { name, xp, skin, updated }
const dirtyKeys = new Set();
let fileDb = {};
if (!useUpstash) {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignorieren */ }
    try { fileDb = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) || {}; } catch (e) { fileDb = {}; }
}
console.log('Spielstand-Speicher:', useUpstash ? 'Upstash Redis (dauerhaft)'
    : process.env.DATA_DIR ? `Datei ${DATA_FILE} (DATA_DIR gesetzt - dauerhaft, falls dort eine Render Persistent Disk eingebunden ist)`
    : `Datei ${DATA_FILE} (auf Render Free NICHT dauerhaft, siehe Kommentar)`);

const nameKey = (name) => String(name || '').trim().toLowerCase().slice(0, 20);

// Kosmetik eines Spielstands prüfen: Charakter-Skin, Skin pro Waffe (alle WEAPONS), Loadout (2 verschiedene Waffen).
// Alte Profile ohne wskins/loadout: der eine Skin galt für alles, Loadout = Standard.
// Höchste Skin-ID (muss >= MAX_SKINS in js/skins.js sein). Der Katalog enthält auch die StatTrak™-Varianten;
// 512 lässt Luft für weitere Skins, ohne dass Server-Spielstände beim Merge abgeschnitten werden.
const MAX_SKIN_ID = 512;
const intIn = (v, min, max, fallback) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
function sanitizeCosmetics(src) {
    const skin = intIn(src?.skin, 0, MAX_SKIN_ID, 0);
    const wskins = Array.from({ length: WEAPONS.length }, (_, i) =>
        Array.isArray(src?.wskins) ? intIn(src.wskins[i], 0, MAX_SKIN_ID, 0) : skin);
    let loadout = [0, 1];
    if (Array.isArray(src?.loadout) && src.loadout.length === 2) {
        const [a, b] = src.loadout;
        const valid = (v) => Number.isInteger(v) && v >= 0 && v < WEAPONS.length && v !== KNIFE;
        if (valid(a) && valid(b) && a !== b) loadout = [a, b];
    }
    // Gleiche Slot-Regel wie im Spiel: Pistole in den Sekundär-Slot (Index 1), sonst Primär (Index 0).
    // Das Menü beschriftet Slot 0 als PRIMÄR und Slot 1 als SEKUNDÄR.
    const isPistol = (w) => !!(WEAPONS[w] && WEAPONS[w].cat === 'pistol');
    if (isPistol(loadout[0]) && !isPistol(loadout[1])) loadout = [loadout[1], loadout[0]];
    // Besitz (Skin-IDs aus Kisten) und Anzahl geöffneter Kisten; Kisten selbst ergeben sich aus dem Level (siehe progression.js)
    const owned = Array.isArray(src?.owned) ? [...new Set(src.owned.map(v => intIn(v, 0, MAX_SKIN_ID, 0)).filter(v => v > 0))].sort((x, y) => x - y).slice(0, MAX_SKIN_ID) : [];
    const opened = intIn(src?.opened, 0, 1000000, 0);
    const extra = {};                                                       // Duplikate: Zusatzkopien je Skin-ID
    if (src?.extra && typeof src.extra === 'object') for (const k of Object.keys(src.extra).slice(0, MAX_SKIN_ID)) {
        const id = intIn(k, 0, MAX_SKIN_ID, 0), n = intIn(src.extra[k], 0, 9999, 0);
        if (id > 0 && n > 0 && owned.includes(id)) extra[id] = n;
    }
    // cosmUpdated: Zeitpunkt der letzten Ausrüstungsänderung (Client/Server entscheiden damit, wer neuer ist)
    const cosmUpdated = intIn(src?.cosmUpdated, 0, Number.MAX_SAFE_INTEGER, 0);
    return { skin, wskins, loadout, owned, opened, extra, cosmUpdated };
}
// Ausrüstung: die Seite mit dem neueren Zeitstempel gewinnt (gleicher Stand: Server).
const newerCosm = (server, client) => {
    if (!server) return client;
    if (!client) return server;
    return (client.cosmUpdated || 0) > (server.cosmUpdated || 0) ? client : server;
};
const sameCosm = (a, b) => (a.skin || 0) === (b.skin || 0)
    && JSON.stringify(a.wskins || []) === JSON.stringify(b.wskins || [])
    && JSON.stringify(a.loadout || []) === JSON.stringify(b.loadout || [])
    && (a.cosmUpdated || 0) === (b.cosmUpdated || 0);

// Tod/Respawn: Wer stirbt, wählt seine Waffen neu und bestätigt per 'respawnReady'. Bis dahin (max. DEAD_TIMEOUT_MS)
// ist er nicht treffbar und teilt nicht aus; danach gibt es noch kurzen Spawn-Schutz.
const DEAD_TIMEOUT_MS = 15000;
const SPAWN_PROTECTION_MS = 2000;

// Test-Accounts: diese Namen bekommen beim Einloggen immer ein hohes Level (Level 100 = 99 Kisten zum Ausprobieren).
// Standard: "Tester". Ändern/erweitern per Environment-Variable TEST_ACCOUNTS (Namen mit Komma getrennt,
// Groß-/Kleinschreibung egal), z.B. TEST_ACCOUNTS=tester,nicolas. Leer lassen (TEST_ACCOUNTS=) schaltet sie ab.
// Achtung: Wer den Namen kennt, bekommt den Max-Stand - für Tests praktisch, für ein öffentliches Spiel abschalten.
const TEST_ACCOUNTS = new Set(String(process.env.TEST_ACCOUNTS ?? 'tester').split(',').map(nameKey).filter(Boolean));
const TEST_XP = 505000; // Level 100 braucht ca. 504900 XP (200 + 300 + ... , siehe progression.js)
if (TEST_ACCOUNTS.size) console.log('Test-Accounts (Max-Level):', [...TEST_ACCOUNTS].join(', '));

async function upstash(cmd) {
    const res = await fetch(UPSTASH_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${UPSTASH_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(cmd)
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    return json.result;
}

// Beim Start prüfen, ob die Upstash-Zugangsdaten stimmen (Fehler stehen dann sofort im Render-Log statt erst beim ersten Spieler)
if (useUpstash) {
    upstash(['PING'])
        .then(() => console.log('Upstash: Verbindung OK - Spielstände werden dauerhaft gespeichert.'))
        .catch(e => console.warn('Upstash: Verbindung FEHLGESCHLAGEN - bitte URL/Token prüfen:', e.message));
} else if (UPSTASH_URL || UPSTASH_TOKEN) {
    console.warn('Upstash: URL und TOKEN müssen BEIDE gesetzt sein (und Node >= 18). Es wird die Datei benutzt.');
}

// Gibt { ok, prof } zurück. ok=false heißt: Speicher nicht erreichbar (dann NICHT überschreiben!)
async function loadProfile(key) {
    if (profileCache.has(key)) return { ok: true, prof: profileCache.get(key) };
    try {
        let prof = null;
        if (useUpstash) {
            const raw = await upstash(['GET', 'nv:' + key]);
            prof = raw ? JSON.parse(raw) : null;
        } else {
            prof = fileDb[key] || null;
        }
        if (prof) profileCache.set(key, prof);
        return { ok: true, prof };
    } catch (e) {
        console.warn('Spielstand laden fehlgeschlagen:', e.message);
        return { ok: false, prof: null };
    }
}

function queueSave(key, prof) {
    profileCache.set(key, prof);
    dirtyKeys.add(key);
}

async function flushSaves() {
    if (dirtyKeys.size === 0) return;
    const keys = [...dirtyKeys];
    dirtyKeys.clear();
    try {
        if (useUpstash) {
            await Promise.all(keys.map(k => upstash(['SET', 'nv:' + k, JSON.stringify(profileCache.get(k))])));
        } else {
            keys.forEach(k => { fileDb[k] = profileCache.get(k); });
            const tmp = DATA_FILE + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(fileDb));
            fs.renameSync(tmp, DATA_FILE); // atomar: keine halb geschriebene Datei bei Absturz
        }
    } catch (e) {
        console.warn('Spielstand speichern fehlgeschlagen:', e.message);
        keys.forEach(k => dirtyKeys.add(k)); // beim nächsten Durchlauf erneut versuchen
    }
}
setInterval(flushSaves, SAVE_INTERVAL_MS);
// Render beendet den Server bei Deploy/Neustart mit SIGTERM -> vorher noch alles wegschreiben
process.on('SIGTERM', async () => { await flushSaves(); process.exit(0); });

// Tot -> wieder im Spiel (mit kurzem Spawn-Schutz)
function endDeadState(id) {
    const p = players[id];
    if (!p || !p.dead) return;
    if (p.noRespawn) { io.to(id).emit('respawnBlocked'); return; }   // Bombe liegt: erst nächste Runde
    clearTimeout(p.deadTimer);
    p.dead = false;
    p.protectUntil = Date.now() + SPAWN_PROTECTION_MS;
    resetCombatState(p); // volle Magazine (der Client füllt beim Respawn ebenfalls auf)
    // Respawn an alle melden: sonst bleibt die Spielfigur bei anderen (und für die Bots) unsichtbar,
    // bis der Spieler sich das erste Mal bewegt.
    if (!p.isBot) io.emit('playerMoved', { id, position: { x: p.x, y: p.y, z: p.z, ry: Number.isFinite(p.ry) ? p.ry : 0 } });
}

// Leaderboard an alle schicken (nach jeder Änderung von kills/deaths)
function broadcastLeaderboard() {
    const board = Object.entries(players).map(([id, p]) => ({
        id, name: p.name || id.slice(0, 6), kills: p.kills || 0, deaths: p.deaths || 0, level: p.level || 1
    })).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    io.emit('leaderboard', board);
}

function startMapVote() {
    let nextMode = MODES[(MODES.indexOf(currentMode) + 1) % MODES.length];
    let all = MANIFEST.maps.map(m => m.id).filter(id => mapModes(id).includes(nextMode));
    if (!all.length) { nextMode = 'dm'; all = MANIFEST.maps.map(m => m.id); }
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    mapVote = { options: all.slice(0, 2), votes: {}, endsAt: Date.now() + VOTE_MS, nextMode };   // 2 Karten zur Auswahl (nur Karten, die den Modus können)
    io.emit('mapVote', votePayload());
}
// Eine Karte für alle Spieler laden. Eine laufende Kartenabstimmung endet damit:
// die manuelle Wahl darf nicht später von der Rotation überschrieben werden.
function changeMap(id, mode, reason = 'Karte gewechselt') {
    currentMapId = id;
    mapVote = null;
    roundEndsAt = Date.now() + ROUND_MS;
    console.log(reason + ':', currentMapId, '| Modus:', mode);
    resetBots();
    startMode(mode);
    io.emit('mapChanged', mapInfoPayload());
}
function finishMapVote() {
    const tally = {};
    for (const id of Object.values(mapVote.votes)) tally[id] = (tally[id] || 0) + 1;
    const best = Math.max(0, ...mapVote.options.map(id => tally[id] || 0));
    const top = mapVote.options.filter(id => (tally[id] || 0) === best);
    let nextMap = top[Math.floor(Math.random() * top.length)];
    const nextMode = mapVote.nextMode;
    // Karte muss den neuen Modus unterstuetzen, sonst laufen Karte und Modus auseinander
    // (z.B. eine Karte im Deathmatch) und das Karten-Dropdown bleibt leer.
    if (!mapModes(nextMap).includes(nextMode)) {
        const passend = MANIFEST.maps.filter((m) => mapModes(m.id).includes(nextMode));
        if (passend.length) nextMap = passend[0].id;
    }
    changeMap(nextMap, nextMode, 'Rotation -> Karte');
}
setInterval(() => {
    if (!rotationOn()) return;
    if (!humanIds().length) { mapVote = null; roundEndsAt = Date.now() + ROUND_MS; return; }
    if (mapVote) { if (Date.now() >= mapVote.endsAt) finishMapVote(); }
    else if (Date.now() >= roundEndsAt) startMapVote();
}, 1000);


// ---------- Bots ----------
// BOT_COUNT Bots (Standard 10, 0 = aus). Sie stehen wie normale Spieler in "players" (Kill-Feed, Leaderboard, Treffer laufen
// über denselben Weg). Gedacht wird im Browser des "Bot-Hosts" (der erste echte Spieler): nur dort kennt man die Wände der
// Karte. Der Host meldet Bewegung ('botMoves') und Schüsse ('botShoot'); der Server rechnet Schaden und Tod selbst.
const EYE = 2;                                  // Kamerahöhe über den Füßen (wie EYE_HEIGHT_STAND im Client)
const BOT_COUNT = Math.max(0, Math.min(20, Number.isFinite(Number(process.env.BOT_COUNT)) && process.env.BOT_COUNT !== '' && process.env.BOT_COUNT !== undefined ? Math.floor(Number(process.env.BOT_COUNT)) : 10));
const BOT_NAMES = ['Viper', 'Ghost', 'Rogue', 'Blaze', 'Nova', 'Raven', 'Kilo', 'Echo', 'Hawk', 'Zero', 'Dash', 'Onyx', 'Fang', 'Pixel', 'Storm', 'Rex', 'Jinx', 'Volt', 'Mako', 'Spike'];
const BOT_WEAPONS = WEAPONS.map((w, i) => (w.melee ? -1 : i)).filter(i => i >= 0);   // alle Waffen ausser Messer (Bots nutzen die geteilten Waffen)
const BOT_DAMAGE_SCALE = 0.5;                 // Bots machen halben Schaden (sonst unfair)
const BOT_RESPAWN_MS = 3000;
const BOT_CHAR_SKINS = [0, 57, 58, 59, 60, 61, 62, 63, 64];
let botHostId = null;
const isBotId = (id) => !!(players[id] && players[id].isBot);
const humanIds = () => Object.keys(players).filter(id => !players[id].isBot);
function spawnBots() {
    if (!BOT_COUNT || Object.values(players).some(p => p.isBot)) return;
    for (let i = 0; i < BOT_COUNT; i++) {
        const id = 'bot_' + (i + 1);
        const sp = getRandomSpawnPoint(id);
        // Spawnpunkte sind Kamerahöhe (+2 m); Bots werden mit den Füßen auf dem Boden gespeichert.
        const at = sp ? { x: sp.x, y: sp.y - EYE, z: sp.z } : { x: 0, y: 0, z: 0 };
        players[id] = { ...at, health: 100, name: 'Bot ' + BOT_NAMES[i % BOT_NAMES.length], kills: 0, deaths: 0, syringes: 0,
            level: 5 + Math.floor(Math.random() * 60), skin: BOT_CHAR_SKINS[Math.floor(Math.random() * BOT_CHAR_SKINS.length)], loadout: [], nades: emptyNades(), isBot: true, lastBotShot: 0 };
    }
    console.log('Bots gestartet:', BOT_COUNT);
}
function removeBots() {
    for (const id of Object.keys(players)) if (players[id].isBot) { clearTimeout(players[id].deadTimer); delete players[id]; }
    botHostId = null;
}
function updateBotHost() {
    const h = humanIds()[0] || null;
    if (h !== botHostId) { botHostId = h; io.emit('botHost', { id: h }); }
}
// Karte gewechselt: alle Bots wieder voll am Leben (der Host setzt sie auf Spawnpunkte)
function resetBots() {
    for (const p of Object.values(players)) if (p.isBot) { p.health = 100; p.dead = false; clearTimeout(p.deadTimer); p.protectUntil = Date.now() + SPAWN_PROTECTION_MS; }
}


// ---------- Spielmodi ----------
// dm = Deathmatch (jeder gegen jeden), bomb = Bombplant (T legen die Bombe, CT entschärfen), rescue = Rettungsmission (CT bringen Geiseln zur Basis).
// Alle ROUND_MINUTES wechselt der Modus (dm -> bomb -> rescue -> ...) und die Spieler wählen dabei eine von 2 Karten.
// Die Karte kennt nur der Browser des Bot-Hosts: er legt aus dem Wegenetz T-/CT-Spawn, 2 Bombenplätze und 2 Geiseln fest ('modeLayout').
const MODES = ['dm', 'bomb', 'rescue'];
const MODE_NAMES = { dm: 'Deathmatch', bomb: 'Bombplant', rescue: 'Rettungsmission' };
// welche Modi eine Karte unterstützt (maps/index.json: "modes"; ohne Eintrag: alle)
const mapModes = (id) => { const e = MANIFEST.maps.find(m => m.id === id); return e && Array.isArray(e.modes) && e.modes.length ? e.modes.filter(m => MODES.includes(m)) : MODES; };
const MODE_ROUND_SEC = { bomb: 120, rescue: 150 };
const PLANT_SEC = 3, DEFUSE_SEC = 5, BOMB_FUSE_SEC = 40, RESCUE_HOLD_SEC = 1.5, ROUND_END_MS = 6000, USE_RANGE = 3.2, RESCUE_ZONE = 9;
let currentMode = ['dm', 'bomb', 'rescue'].includes(process.env.MODE) ? process.env.MODE : 'dm'; // Startmodus per Render-Env ueberschreibbar
const layouts = {};                     // mapId -> { t, ct, sites:[{x,y,z,name}], hostages:[{x,y,z}] } (Füße-Höhe)
const isTeamMode = () => currentMode !== 'dm';
const obj = { phase: 'idle', roundNo: 0, scoreT: 0, scoreCT: 0, liveEnds: 0, nextAt: 0, winner: null, reason: '', noRespawn: false, waitSince: 0,
    bomb: null, hostages: [], prog: null };
const curLayout = () => layouts[currentMapId] || null;
const objectiveActive = () => isTeamMode() && !!curLayout() && obj.phase !== 'idle' && obj.phase !== 'nolayout';
const jitter = (r) => (Math.random() * 2 - 1) * r;

function assignTeams(force = false) {
    if (!isTeamMode()) { for (const p of Object.values(players)) delete p.team; io.emit('teams', {}); return; }
    const ids = Object.keys(players);
    if (!force && ids.every(id => players[id].team)) return;
    const humans = ids.filter(id => !players[id].isBot).sort(() => Math.random() - 0.5);
    const bots = ids.filter(id => players[id].isBot).sort(() => Math.random() - 0.5);
    const n = { T: 0, CT: 0 };
    const put = (id, t) => { players[id].team = t; n[t]++; };
    if (force) for (const id of ids) delete players[id].team;
    for (const id of ids) if (players[id].team) n[players[id].team]++;
    humans.filter(id => !players[id].team).forEach((id, i) => put(id, n.T <= n.CT ? 'T' : 'CT'));
    bots.filter(id => !players[id].team).forEach(id => put(id, n.T <= n.CT ? 'T' : 'CT'));
    broadcastTeams();
}
function broadcastTeams() {
    const m = {};
    for (const [id, p] of Object.entries(players)) if (p.team) m[id] = p.team;
    io.emit('teams', m);
}
function teamSpawnPos(p) {                       // Füße-Position an der Basis des Teams
    const lay = curLayout();
    if (!lay || !p || !p.team) return null;
    // Der Host hat freie Punkte rund um die Basis gemeldet (nicht in Wänden). Ohne sie: Basis + kleiner
    // Versatz wie bisher (die Basis selbst ist ein freier Wegenetz-Punkt).
    const spots = p.team === 'T' ? lay.tSpawns : lay.ctSpawns;
    if (Array.isArray(spots) && spots.length) {
        const s = spots[Math.floor(Math.random() * spots.length)];
        if (s) return { x: s.x, y: s.y, z: s.z };
    }
    const b = p.team === 'T' ? lay.t : lay.ct;
    return { x: b.x + jitter(1.2), y: b.y, z: b.z + jitter(1.2) };
}
const alive = (p) => p && !p.dead;
const teamAlive = (team) => Object.values(players).filter(p => p.team === team && alive(p));
// Höhe zählt: Bombenplätze und Geiseln dürfen nicht durch die Decke bedient werden.
// 0,8 m lässt normale Bodenkanten zu, aber kein Pflanzen/Entschärfen von der Etage darunter.
const near = (p, q, r) => Math.hypot(p.x - q.x, p.z - q.z) <= r && Math.abs(p.y - q.y) < 0.8;

function modeStatePayload() {
    const now = Date.now();
    const lay = curLayout();
    const p = {
        mode: currentMode, name: MODE_NAMES[currentMode], phase: obj.phase, roundNo: obj.roundNo, scoreT: obj.scoreT, scoreCT: obj.scoreCT,
        leftMs: obj.phase === 'live' ? Math.max(0, obj.liveEnds - now) : (obj.phase === 'end' ? Math.max(0, obj.nextAt - now) : 0),
        winner: obj.winner, reason: obj.reason, noRespawn: obj.noRespawn, hasLayout: !!lay,
        buyLeftMs: buyTimeLeftMs(), buyZoneR: BUY_ZONE_R
    };
    if (currentMode === 'bomb' && obj.bomb) {
        const b = obj.bomb;
        p.bomb = { state: b.state, carrier: b.carrier, x: b.x, y: b.y, z: b.z, site: b.site, fuseMs: b.state === 'planted' ? Math.max(0, b.explodeAt - now) : 0 };
    }
    if (currentMode === 'rescue') p.hostages = obj.hostages.map(h => ({ x: h.x, y: h.y, z: h.z, carrier: h.carrier, rescued: h.rescued }));
    if (obj.prog) p.prog = obj.prog;
    return p;
}
const layoutPayload = () => ({ mapId: currentMapId, layout: curLayout(), buyZoneR: BUY_ZONE_R });
function broadcastMode() { io.emit('modeState', modeStatePayload()); }

function resetPlayerForRound(p, pos) {
    p.health = 100; p.dead = false; p.noRespawn = false; p.hold = false; p.lastAttacker = null; p.lastDamageTime = 0;
    clearTimeout(p.deadTimer);
    p.protectUntil = Date.now() + SPAWN_PROTECTION_MS;
    resetCombatState(p);
    if (pos) { p.x = pos.x; p.y = pos.y; p.z = pos.z; }
}
function startRound() {
    const lay = curLayout();
    if (!lay) return;
    obj.roundNo++; obj.winner = null; obj.reason = ''; obj.noRespawn = false; obj.prog = null;
    obj.phase = 'live';
    obj.liveStart = Date.now();
    obj.buyOver = false;
    obj.liveEnds = Date.now() + MODE_ROUND_SEC[currentMode] * 1000;
    clearDrops();                       // Waffen vom letzten Kampf gehören nicht in die neue Runde
    for (const t of nadeTimers.values()) clearTimeout(t);   // Granaten aus der alten Runde zünden nicht mehr
    nadeTimers.clear();
    const pos = {};
    for (const [id, p] of Object.entries(players)) { if (!p.team) continue; const sp = teamSpawnPos(p); resetPlayerForRound(p, sp); if (sp) pos[id] = sp; }
    if (currentMode === 'bomb') {
        const ts = Object.entries(players).filter(([, p]) => p.team === 'T');
        const humansFirst = ts.filter(([, p]) => !p.isBot);
        const pool = humansFirst.length && Math.random() < 0.6 ? humansFirst : ts;
        const carrier = pool.length ? pool[Math.floor(Math.random() * pool.length)][0] : null;
        obj.bomb = { state: carrier ? 'carried' : 'dropped', carrier, x: lay.t.x, y: lay.t.y, z: lay.t.z, site: -1, explodeAt: 0, plantP: 0, defP: 0 };
    } else if (currentMode === 'rescue') {
        obj.hostages = lay.hostages.map(h => ({ x: h.x, y: h.y, z: h.z, home: { x: h.x, y: h.y, z: h.z }, carrier: null, rescued: false, prog: 0 }));
    }
    io.emit('roundStart', { pos, state: modeStatePayload() });
    broadcastLeaderboard();
    for (const id of humanIds()) emitBuyState(id);   // offenes Kaufmenü: neue Kaufzeit/Geld sofort anzeigen
}
function endRound(winner, reason) {
    if (obj.phase !== 'live') return;
    obj.phase = 'end'; obj.winner = winner; obj.reason = reason; obj.nextAt = Date.now() + ROUND_END_MS; obj.prog = null;
    if (winner === 'T') obj.scoreT++; else obj.scoreCT++;
    if (isTeamMode()) for (const [id, p] of Object.entries(players)) if (p.team) addMoney(id, winner === p.team ? MONEY_WIN : MONEY_LOSS);
    for (const p of Object.values(players)) p.hold = false;
    broadcastMode();
    for (const id of humanIds()) emitBuyState(id);   // offenes Menü: Runde vorbei = KAUFPAUSE/neues Geld
}
function startMode(mode, keepReconnect = false) {
    if (!keepReconnect) { reconnectCache.clear(); freshMatchSocket = null; pendingRestores.clear(); }   // neues Match: alte Reconnect-Stände verfallen
    currentMode = mode;
    occluders = occludersFor(currentMapId);   // Kartenwechsel: passende Occluder-Boxen laden (Cache)
    clearDrops();                       // Positionen der alten Karte sind hier wertlos
    for (const t of nadeTimers.values()) clearTimeout(t);   // Granaten aus dem alten Match zünden nicht mehr
    nadeTimers.clear();
    obj.phase = mode === 'dm' ? 'idle' : 'nolayout'; obj.roundNo = 0; obj.scoreT = 0; obj.scoreCT = 0; obj.winner = null; obj.noRespawn = false; obj.bomb = null; obj.hostages = []; obj.prog = null;
    obj.waitSince = Date.now();
    for (const p of Object.values(players)) { p.hold = false; p.noRespawn = false; p.money = MONEY_START; p.armor = 0; p.helmet = false; setLoadoutSlots(p, [null, null]); p.nades = emptyNades(); }
    for (const id of humanIds()) emitBuyState(id);   // neues Match: frisches Geld, keine Weste, kein Loadout
    assignTeams(true);
    console.log('Modus:', mode, '| Karte:', currentMapId);
    io.emit('layout', layoutPayload());
    broadcastMode();
}
// Spieler stirbt: im Teammodus nach Platzierung der Bombe kein Respawn mehr bis zur nächsten Runde
function objectiveOnKill(victim) {
    if (!objectiveActive()) return;
    if (obj.bomb && obj.bomb.carrier && players[obj.bomb.carrier] === victim) { /* Bombe wird im Tick fallen gelassen */ }
    if (obj.noRespawn) victim.noRespawn = true;
}

function modeTick(dt) {
    if (!isTeamMode() || !humanIds().length) return;
    const now = Date.now(), lay = curLayout();
    if (!lay) {                                           // noch keine Kartenvermessung vom Host
        if (obj.phase !== 'nolayout') obj.phase = 'nolayout';
        if (now - obj.waitSince > 40000) { console.log('Kein Layout für', currentMapId, '- zurück zu Deathmatch'); io.emit('modeNotice', { text: 'Karte konnte nicht für den Modus vorbereitet werden – Deathmatch' }); startMode('dm'); }
        return;
    }
    if (obj.phase === 'nolayout' || obj.phase === 'idle') { assignTeams(); startRound(); return; }
    if (obj.phase === 'end') { if (now >= obj.nextAt) { assignTeams(); startRound(); } return; }
    if (obj.phase !== 'live') return;
    // Kaufzeit gerade abgelaufen: ein offen gebliebenes Kaufmenü soll das sofort sehen
    if (!obj.buyOver && obj.liveStart && now - obj.liveStart > BUY_TIME_SEC * 1000) {
        obj.buyOver = true;
        for (const id of humanIds()) emitBuyState(id);
    }
    const list = Object.entries(players);
    obj.prog = null;

    if (currentMode === 'bomb') {
        const b = obj.bomb;
        if (!b) return;
        // Träger weg/tot -> Bombe fällt
        if (b.state === 'carried') {
            const c = players[b.carrier];
            if (!c || c.dead || c.team !== 'T') { b.state = 'dropped'; b.carrier = null; if (c) { b.x = c.x; b.y = c.y; b.z = c.z; } b.plantP = 0; b.noPickupUntil = now + 1200; }
            else { b.x = c.x; b.y = c.y; b.z = c.z; }
        }
        if (b.state === 'dropped') {                      // jeder lebende T in der Nähe hebt sie auf
            if (b.noPickupUntil && now < b.noPickupUntil) { /* gerade abgelegt: nicht sofort wieder aufheben */ }
            else for (const [id, p] of list) if (p.team === 'T' && alive(p) && near(p, b, 2.2)) { b.state = 'carried'; b.carrier = id; b.noPickupUntil = 0; break; }
        }
        if (b.state === 'carried') {
            const c = players[b.carrier];
            const site = lay.sites.findIndex(s => near(c, s, 3.4));
            if (c.hold && site >= 0) {
                b.plantP += dt;
                obj.prog = { kind: 'plant', owner: b.carrier, p: Math.min(1, b.plantP / PLANT_SEC) };
                if (b.plantP >= PLANT_SEC) {
                    addMoney(b.carrier, MONEY_PLANT);
                    b.state = 'planted'; b.site = site; b.x = c.x; b.y = c.y; b.z = c.z; b.explodeAt = now + BOMB_FUSE_SEC * 1000; b.defP = 0; b.carrier = null;
                    obj.noRespawn = true;
                    io.emit('modeNotice', { text: 'Die Bombe wurde bei ' + lay.sites[site].name + ' platziert!' });
                }
            } else b.plantP = 0;
        }
        if (b.state === 'planted') {
            let defuser = null;
            for (const [id, p] of list) if (p.team === 'CT' && alive(p) && p.hold && near(p, b, USE_RANGE)) { defuser = id; break; }
            if (defuser) { b.defP += dt; obj.prog = { kind: 'defuse', owner: defuser, p: Math.min(1, b.defP / DEFUSE_SEC) }; }
            else b.defP = 0;
            if (b.defP >= DEFUSE_SEC) { addMoney(defuser, MONEY_DEFUSE); b.state = 'defused'; endRound('CT', 'Die Bombe wurde entschärft'); return; }
            if (now >= b.explodeAt) { b.state = 'exploded'; endRound('T', 'Die Bombe ist explodiert'); return; }
            if (!teamAlive('CT').length) { endRound('T', 'Alle Anti-Terror-Einheiten sind ausgeschaltet'); return; }
        } else if (now >= obj.liveEnds) { endRound('CT', 'Zeit abgelaufen – keine Bombe gelegt'); return; }
    } else if (currentMode === 'rescue') {
        for (const h of obj.hostages) {
            if (h.rescued) continue;
            if (h.carrier) {
                const c = players[h.carrier];
                if (!c || c.dead) { h.carrier = null; continue; }
                h.x = c.x + 0.8; h.y = c.y; h.z = c.z + 0.8;
                if (near(c, lay.ct, RESCUE_ZONE)) { h.rescued = true; h.carrier = null; io.emit('modeNotice', { text: 'Eine Geisel wurde gerettet!' }); }
                continue;
            }
            let holder = null;
            for (const [id, p] of list) if (p.team === 'CT' && alive(p) && p.hold && near(p, h, USE_RANGE) && !obj.hostages.some(o => o.carrier === id)) { holder = id; break; }
            if (holder) { h.prog += dt; obj.prog = { kind: 'rescue', owner: holder, p: Math.min(1, h.prog / RESCUE_HOLD_SEC) }; if (h.prog >= RESCUE_HOLD_SEC) { h.carrier = holder; h.prog = 0; } }
            else h.prog = 0;
        }
        if (obj.hostages.every(h => h.rescued)) { endRound('CT', 'Alle Geiseln gerettet'); return; }
        if (now >= obj.liveEnds) { endRound('T', 'Zeit abgelaufen – Geiseln nicht gerettet'); return; }
    }
}
let _lastModeTick = Date.now();
setInterval(() => {
    const now = Date.now(), dt = Math.min(0.5, (now - _lastModeTick) / 1000); _lastModeTick = now;
    try { modeTick(dt); } catch (e) { console.error('modeTick', e); }
    if (isTeamMode() && humanIds().length) broadcastMode();
}, 200);

io.on('connection', (socket) => {
    const socketEmitRaw = socket.emit.bind(socket);
    socket.emit = (ev, ...args) => socketEmitRaw(ev, ...args.map((a) => toPlain(a)));
    console.log('Verbunden:', socket.id);
    sockets.set(socket.id, socket);
    let lastResetTime = 0;

    // Spieler registrieren (Name kommt kurz danach via 'setName')
    if (!humanIds().length) { spawnBots(); startMode(currentMode, true); freshMatchSocket = socket.id; }   // erster Spieler: Bots starten, nur dieser Socket darf noch als Reconnect gelten
    const spawn = getRandomSpawnPoint(socket.id);
    // Spielerpositionen werden serverseitig IMMER als Fußposition gespeichert; die Kamera kommt erst im Client dazu.
    const spawnFeet = spawn ? { x: spawn.x, y: spawn.y - EYE, z: spawn.z } : { x: 0, y: 0, z: 0 };
    players[socket.id] = { ...spawnFeet, hasSpawn: !!spawn, health: 100, armor: 0, helmet: false, money: MONEY_START, name: 'Player', kills: 0, deaths: 0, syringes: 0, level: 1, skin: 0, loadout: [null, null], nades: emptyNades() };   // Start nur mit Messer, Waffen per Kaufmenü (B)
    resetCombatState(players[socket.id]);
    if (isTeamMode()) {
        assignTeams();
        const sp = teamSpawnPos(players[socket.id]);
        if (sp) { Object.assign(players[socket.id], { x: sp.x, y: sp.y, z: sp.z, hasSpawn: true }); }
    }

    socket.emit('mapInfo', mapInfoPayload());
    socket.emit('layout', layoutPayload());
    socket.emit('modeState', modeStatePayload());
    { const tm = {}; for (const [id, p] of Object.entries(players)) if (p.team) tm[id] = p.team; socket.emit('teams', tm); }
    // Mitten in die laufende Runde eingestiegen: an die eigene Basis stellen. Sonst bleibt der Client an einem
    // zufaelligen Karten-Spawn (oft ausserhalb der Kaufzone oder in einer Wand) und kann nichts kaufen.
    if (isTeamMode() && obj.phase === 'live' && curLayout()) {
        const sp = teamSpawnPos(players[socket.id]);
        if (sp) {
            Object.assign(players[socket.id], { x: sp.x, y: sp.y, z: sp.z, hasSpawn: true });
            socket.emit('roundStart', { pos: { [socket.id]: sp }, state: modeStatePayload() });   // pos = Fußposition
        }
    }
    if (mapVote) socket.emit('mapVote', votePayload());
    socket.emit('currentPlayers', players);
    socket.emit('drops', weaponDrops);          // Waffen, die gerade am Boden liegen
    emitBuyState(socket.id);                    // Geld, Weste und Kaufzone
    updateBotHost();
    socket.emit('botHost', { id: botHostId });
    socket.broadcast.emit('newPlayer', { id: socket.id, position: players[socket.id], name: players[socket.id].name });
    broadcastLeaderboard();

    // Karte wählen: der Wechsel gilt für alle Spieler (jeder Client lädt die neue Karte).
    socket.on('selectMap', (d) => {
        const id = typeof d === 'string' ? d : d && d.id;
        const mode = d && typeof d === 'object' && MODES.includes(d.mode) ? d.mode : currentMode;
        const entry = MANIFEST.maps.find(m => m.id === id);
        if (!entry) return;
        if (!mapModes(entry.id).includes(mode)) { socket.emit('mapDenied', { id: currentMapId, reason: 'mode' }); return; }
        if (entry.id === currentMapId && mode === currentMode) { socket.emit('mapInfo', mapInfoPayload()); return; }
        changeMap(entry.id, mode);
    });
    socket.on('mapVoteCast', (id) => {
        if (!mapVote || !mapVote.options.includes(id)) return;
        mapVote.votes[socket.id] = id;
        io.emit('mapVoteUpdate', votePayload());
    });
    // .glb-Karten ohne feste Spawns: der erste Client meldet die automatisch gefundenen Spawnpunkte.
    // Der Bot-Host darf sie später ersetzen (dann stammen sie aus dem Wegenetz und liegen sicher auf der
    // Spielebene); andere Clients dürfen bekannte Punkte nicht überschreiben.
    socket.on('mapSpawns', (d) => {
        const me = players[socket.id];
        if (!me || !rateOk(me, 'mapSpawns', 3) || !d || d.id !== currentMapId || !Array.isArray(d.spawns)) return;
        if (activeSpawnPoints() && socket.id !== botHostId) return;
        const pts = d.spawns.slice(0, 32).map(a => ({ x: Number(a?.x), y: Number(a?.y), z: Number(a?.z) })).filter(finitePoint);
        if (!pts.length) return;
        learnedSpawns[currentMapId] = pts;
        console.log('Spawnpunkte für', currentMapId, 'vom Client:', pts.length);
        // Spieler und Bots, die ohne bekannten Spawn beigetreten sind, jetzt richtig hinstellen (sonst standen
        // sie auf 0/0/0 neben der Karte). Die Client-Spawns sind Kamerahöhe -> Bots brauchen Fußhöhe.
        const moved = [];
        for (const [id, p] of Object.entries(players)) {
            if (p.hasSpawn) continue;
            const sp = getRandomSpawnPoint(id);
            if (!sp) break;
            if (p.isBot) {
                Object.assign(p, { x: sp.x, y: sp.y - EYE, z: sp.z, hasSpawn: true });
                moved.push({ id, x: p.x, y: p.y, z: p.z, ry: p.ry || 0 });
            } else {
                Object.assign(p, { x: sp.x, y: sp.y - EYE, z: sp.z, hasSpawn: true });
                const s = sockets.get(id);
                if (s) s.emit('spawnAssigned', { x: p.x, y: p.y + EYE, z: p.z });   // Kamera; Server speichert Füße
            }
        }
        if (moved.length) io.emit('botsMoved', moved);
    });

    // Testaccount prüfen, ohne einen Spieler anzulegen: Menü-Inventar soll die Skins
    // schon vor dem ersten Spielstart zeigen (TEST_ACCOUNTS kann per Env abgeschaltet werden).
    socket.on('checkTestAccount', (rawName) => {
        const key = nameKey(rawName);
        if (!key) return;
        socket.emit('testAccountChecked', { name: key, testAccount: TEST_ACCOUNTS.has(key) });
    });

    // Name setzen (Client schickt direkt nach Connect)
    socket.on('setName', (rawName, clientId) => {
        const name = String(rawName).trim().slice(0, 20) || 'Player';
        const token = String(clientId || '').slice(0, 64);
        if (players[socket.id]) {
            const me = players[socket.id];
            me.name = name;
            me.nameSet = true;
            me.clientToken = token;
            me.tester = TEST_ACCOUNTS.has(nameKey(name));   // Test-Account: alle Waffen gratis, beide Seiten kaufbar
            pendingRestores.delete(socket.id);
            // Server-autoritativ: Ein Reconnect bekommt den zuletzt vom Server gehaltenen Zustand,
            // nicht das, was der Client behauptet. Nur innerhalb der Gnadenfrist.
            const rkey = token ? nameKey(name) + '|' + token : '';
            const saved = rkey ? reconnectCache.get(rkey) : null;
            const pendingStart = freshMatchSocket;
            const pendingOwner = pendingStart === socket.id;
            let restored = false;
            if (saved && Date.now() - saved.at <= RECONNECT_GRACE_MS) {
                if (pendingStart && !pendingOwner) {
                    // Der erste Socket nach einem leeren Server hat noch nicht entschieden. Nicht
                    // sofort in ein mögliches neues Match hineinrestaurieren, sondern warten.
                    pendingRestores.set(socket.id, { rkey, saved });
                } else {
                    applyReconnect(me, saved, socket.id);
                    reconnectCache.delete(rkey);
                    restored = true;
                    if (pendingStart) {
                        freshMatchSocket = null;   // Match läuft weiter: wartende Mitspieler auch übernehmen
                        applyPendingReconnects();
                    }
                }
            }
            // Nur der erste Socket nach einem leeren Server darf alte Stände verwerfen, wenn er
            // selbst nichts wiederherstellen konnte (echtes neues Match).
            if (pendingStart && pendingOwner && !restored) {
                reconnectCache.clear();
                pendingRestores.clear();
                freshMatchSocket = null;
            }
            io.emit('playerNameUpdate', { id: socket.id, name });
            broadcastLeaderboard();
        }
    });

    // Profil: Level (Anzeige im Leaderboard) und gewählter Skin (sichtbar für alle). Nur Zahlen im erlaubten Bereich.
    const clampInt = (v, min, max, fallback) => {
        const n = Math.floor(Number(v));
        return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    };
    socket.on('setProfile', (p) => {
        const me = players[socket.id];
        if (!me) return;
        me.level = clampInt(p?.level, 1, 9999, 1);
        me.skin = clampInt(p?.skin, 0, MAX_SKIN_ID, 0);
        io.emit('playerProfile', { id: socket.id, level: me.level, skin: me.skin });
        broadcastLeaderboard();
    });

    // Spielstand beim Einloggen abgleichen: der höhere XP-Wert (Server oder Client-Backup) gewinnt.
    // Wird nur gesendet, wenn der Spieler einen Namen eingegeben hat (Gäste werden nicht gespeichert).
    socket.on('syncProgress', async (d) => {
        const me = players[socket.id];
        if (!me) return;
        const key = nameKey(me.name);
        if (!key) return;
        const clientXp = clampInt(d?.xp, 0, MAX_XP, 0);
        const clientCosm = sanitizeCosmetics(d);

        const isTest = TEST_ACCOUNTS.has(key);
        const { ok, prof } = await loadProfile(key);
        if (!players[socket.id]) return; // währenddessen getrennt
        if (!ok) { // Speicher down: nichts überschreiben (Test-Accounts bekommen trotzdem Max-Level)
            socket.emit('progressSynced', { xp: isTest ? Math.max(clientXp, TEST_XP) : clientXp, ...clientCosm, saved: false, storageWarning: isTest, testAccount: isTest });
            return;
        }

        const serverCosm = prof ? sanitizeCosmetics(prof) : null;
        let chosen, needSave = false;
        if (!prof || clientXp > prof.xp) {
            chosen = { name: me.name, xp: clientXp, ...clientCosm, updated: Date.now() };
            needSave = true;
        } else {
            chosen = { ...prof, ...serverCosm }; // ältere Profile ohne Waffen-Skins/Loadout werden ergänzt
        }
        // Besitz nie verlieren: Skins beider Seiten vereinigen, geöffnete Kisten = Maximum
        const merged = [...new Set([...(chosen.owned || []), ...clientCosm.owned])].sort((x, y) => x - y);
        const openedMax = Math.max(chosen.opened || 0, clientCosm.opened);
        const extraMax = { ...(chosen.extra || {}) };
        for (const k of Object.keys(clientCosm.extra)) extraMax[k] = Math.max(extraMax[k] || 0, clientCosm.extra[k]);
        if (merged.length !== (chosen.owned || []).length || openedMax !== (chosen.opened || 0) || JSON.stringify(extraMax) !== JSON.stringify(chosen.extra || {})) {
            chosen = { ...chosen, owned: merged, opened: openedMax, extra: extraMax, updated: Date.now() };
            needSave = true;
        }
        // Ausrüstung: unabhängig vom XP-Sieger gewinnt die zuletzt geänderte Seite. Sonst könnte ein
        // Client mit höherem Offline-XP die neuere Ausrüstung eines anderen Geräts überschreiben.
        const cosmetics = newerCosm(serverCosm, clientCosm);
        if (!sameCosm(chosen, cosmetics)) {
            chosen = { ...chosen, skin: cosmetics.skin, wskins: cosmetics.wskins, loadout: cosmetics.loadout, cosmUpdated: cosmetics.cosmUpdated || 0, updated: Date.now() };
            needSave = true;
        }
        if (needSave) queueSave(key, chosen);
        if (isTest && chosen.xp < TEST_XP) { // Test-Account: immer Maximal-Level
            chosen = { name: me.name, xp: TEST_XP, ...sanitizeCosmetics(chosen), updated: Date.now() };
            queueSave(key, chosen);
        }
        me.persistKey = key;
        me.progressXp = chosen.xp;
        // storageWarning: nur Test-Accounts (= du als Entwickler) sehen den Hinweis, normale Spieler nicht
        socket.emit('progressSynced', { xp: chosen.xp, ...sanitizeCosmetics(chosen), saved: true, restored: !!prof && prof.xp >= clientXp, storageWarning: isTest && !storageDurable, testAccount: isTest });
    });

    // Laufende Speicherung (Client sendet gedrosselt alle paar Sekunden + bei Level-Up/Skinwechsel)
    socket.on('saveProgress', (d) => {
        const me = players[socket.id];
        if (!me || !me.persistKey) return;
        let xp = clampInt(d?.xp, 0, MAX_XP, -1);
        if (xp < 0 || xp < (me.progressXp || 0)) return;                 // XP gehen nie zurück
        xp = Math.min(xp, (me.progressXp || 0) + MAX_XP_PER_SAVE);       // und wachsen nur plausibel
        // Auch hier zusammenführen: ein alter Tab darf weder neuere Skins noch die neuere Ausrüstung
        // eines anderen Geräts überschreiben. Die Zeitstempel entscheiden, was neuer ist.
        const clientCosm = sanitizeCosmetics(d);
        const base = profileCache.get(me.persistKey) || null;
        const serverCosm = base ? sanitizeCosmetics(base) : null;
        const cosmetics = newerCosm(serverCosm, clientCosm);
        const owned = [...new Set([...(base?.owned || []), ...clientCosm.owned])].sort((x, y) => x - y);
        const opened = Math.max(base?.opened || 0, clientCosm.opened);
        const extra = { ...(base?.extra || {}) };
        for (const k of Object.keys(clientCosm.extra)) extra[k] = Math.max(extra[k] || 0, clientCosm.extra[k]);
        const xpMax = Math.max(xp, Number(base?.xp) || 0);
        me.progressXp = Math.max(me.progressXp || 0, xpMax);
        queueSave(me.persistKey, { ...(base || {}), name: me.name, xp: xpMax,
            skin: cosmetics.skin, wskins: cosmetics.wskins, loadout: cosmetics.loadout,
            owned, opened, extra, cosmUpdated: cosmetics.cosmUpdated || 0, updated: Date.now() });
    });

    // ---- Ziel-Interaktion (Taste E gehalten: Bombe legen/entschärfen, Geisel befreien) ----
    socket.on('useHold', (d) => { const p = players[socket.id]; if (p) p.hold = !!(d && d.on) && !p.dead; });
    socket.on('botHold', (arr) => {
        if (socket.id !== botHostId || !Array.isArray(arr)) return;
        for (const m of arr.slice(0, 30)) { const b = players[m && m.id]; if (b && b.isBot) b.hold = !!m.on && !b.dead; }
    });
    // Der Bot-Host hat die Karte vermessen: Spawns, Bombenplätze, Geiseln
    socket.on('modeLayout', (d) => {
        if (socket.id !== botHostId || !d || d.mapId !== currentMapId || layouts[currentMapId]) return;
        const pt = (a) => finitePoint(a) ? { x: Number(a.x), y: Number(a.y), z: Number(a.z) } : null;
        const t = pt(d.t), ct = pt(d.ct);
        const sites = Array.isArray(d.sites) ? d.sites.slice(0, 2).map(pt) : [];
        const hostages = Array.isArray(d.hostages) ? d.hostages.slice(0, 2).map(pt) : [];
        if (!t || !ct || sites.length < 2 || sites.some(x => !x) || hostages.length < 1 || hostages.some(x => !x)) return;
        // Freie Spawnpunkte rund um T-/CT-Basis (vom Host aus dem Wegenetz); leer = Basis + Versatz.
        const spawnList = (list) => Array.isArray(list) ? list.slice(0, 12).map(pt).filter(Boolean) : [];
        layouts[currentMapId] = { t, ct, sites: sites.map((s, i) => ({ ...s, name: i ? 'B' : 'A' })), hostages,
            tSpawns: spawnList(d.tSpawns), ctSpawns: spawnList(d.ctSpawns) };
        console.log('Modus-Layout für', currentMapId, 'vom Host erhalten');
        io.emit('layout', layoutPayload());
    });

    // ---- Bot-Host meldet Bewegung und Schüsse der Bots ----
    socket.on('botMoves', (arr) => {
        if (socket.id !== botHostId || !Array.isArray(arr) || !rateOk(players[socket.id], 'botmove', 40)) return;
        const out = [];
        for (const m of arr.slice(0, 30)) {
            const b = players[m && m.id];
            if (!b || !b.isBot || b.dead) continue;
            const x = Number(m.x), y = Number(m.y), z = Number(m.z), ry = Number(m.ry);
            if (![x, y, z].every(Number.isFinite)) continue;
            b.x = x; b.y = y; b.z = z;
            out.push({ id: m.id, x, y, z, ry: Number.isFinite(ry) ? ry : 0 });
        }
        if (out.length) io.emit('botsMoved', out);
    });
    socket.on('botShoot', (d) => {
        if (socket.id !== botHostId || !d || !rateOk(players[socket.id], 'botshoot', 80)) return;
        const bot = players[d.id];
        if (!bot || !bot.isBot || bot.dead) return;
        const w = Number.isInteger(d.w) && BOT_WEAPONS.includes(d.w) && WEAPONS[d.w] ? d.w : -1;
        if (w < 0) return;
        const cfg = WEAPONS[w], now = Date.now();
        if (now - bot.lastBotShot < cfg.fireCooldown * 1000 * 0.7) return;     // Feuerrate
        bot.lastBotShot = now;
        const start = toVec(d.start), end = toVec(d.end);
        if (!start || !end) return;
        const target = d.targetId ? players[d.targetId] : null;
        const n = Math.min(cfg.pellets, Math.max(0, Math.floor(Number(d.n)) || 0));
        const hit = !!(target && n > 0 && d.targetId !== d.id && !(isTeamMode() && bot.team && bot.team === target.team));
        io.emit('playerShot', { id: d.id, start, end, w, c: null, n: null, hitPlayer: hit, silent: false });
        if (!hit || target.dead || (target.protectUntil || 0) > now) return;
        if (Math.hypot(bot.x - target.x, bot.z - target.z) > 90) return;
        const res = applyDamage(target, cfg.damage * n * BOT_DAMAGE_SCALE, 'chest', WEAPONS[cfg.w]?.armorPen || 0);
        target.lastAttacker = d.id;
        target.lastDamageTime = now;
        if (target.health <= 0) killPlayer(d.targetId, d.id, 'hit');
        else io.emit('playerHealthUpdate', { id: d.targetId, health: target.health, armor: res.armor });
    });

    socket.on('playerMove', (data) => {
        const p = players[socket.id];
        if (!p || !rateOk(p, 'move', 200)) return;
        const x = Number(data?.x), y = Number(data?.y), z = Number(data?.z);
        if (![x, y, z].every(Number.isFinite)) return;
        const ry = Number.isFinite(Number(data.ry)) ? Number(data.ry) : 0; // Blickrichtung (Yaw) für den Spieler-Skin
        p.x = x; p.y = y; p.z = z;
        socket.broadcast.emit('playerMoved', { id: socket.id, position: { x, y, z, ry } });
    });

    // Heilspritze benutzen: heilt voll. Der Server prüft Besitz und ob Heilung überhaupt nötig ist.
    socket.on('useSyringe', () => {
        const me = players[socket.id];
        if (!me) return;
        if (!me.syringes || me.syringes <= 0) {
            socket.emit('syringeUpdate', { count: 0, denied: 'none' });
            return;
        }
        if (me.health >= 100) {
            socket.emit('syringeUpdate', { count: me.syringes, denied: 'full' });
            return;
        }
        me.syringes -= 1;
        me.health = 100;
        socket.emit('syringeUpdate', { count: me.syringes, used: true });
        io.emit('playerHealthUpdate', { id: socket.id, health: 100 });
    });

    // Schuss-Effekte weiterreichen (Tracer, Bullet Hole). Alles wird validiert, damit kein Client
    // Müll/riesige Objekte an alle anderen schicken kann.
    const toVec = (v) => {
        if (!v) return null;
        const x = Number(v.x), y = Number(v.y), z = Number(v.z);
        return [x, y, z].every(Number.isFinite) ? { x, y, z } : null;
    };
    // Granaten: ohne Koerzierung, nur echte endliche Zahlen. Der gemeinsame
    // Impact-Pfad prüft danach zusätzlich Tabelle, Kartenrand und Endlichkeit.
    const toStrictVec = (v) => {
        if (!v) return null;
        return [v.x, v.y, v.z].every(n => typeof n === 'number' && Number.isFinite(n))
            ? { x: v.x, y: v.y, z: v.z } : null;
    };
    // Loadout ist server-autoritativ: Käufe, Ablegen, Aufheben und Reconnect setzen die Slots.
    // Ein Client-Sync (früher setLoadout) darf keine Waffen gewähren.

    // ---- Kaufen (Taste B) mit Geld, Kaufzone und Kaufzeit ----
    socket.on('requestBuyState', () => { if (players[socket.id]) emitBuyState(socket.id); });
    socket.on('buyWeapon', (d) => {
        const me = players[socket.id];
        if (!me || !rateOk(me, 'buy', 8)) return;
        const w = Number.isInteger(d && d.w) ? d.w : -1;
        if (!WEAPONS[w] || w === KNIFE || WEAPONS[w].melee) return;
        if (isTeamMode() && WEAPONS[w].team && WEAPONS[w].team !== 'both' && WEAPONS[w].team !== me.team && !me.tester) {
            socket.emit('buyDenied', { reason: 'team' }); emitBuyState(socket.id); return;   // T-/CT-Waffe der falschen Seite (nur im Team-Modus)
        }
        const win = buyWindow(me);
        if (!win.ok) { socket.emit('buyDenied', { reason: win.reason }); emitBuyState(socket.id); return; }
        const slots = loadoutSlots(me);
        if (slots.includes(w)) return;                                  // schon im Inventar
        const slot = slotForWeapon(w);                                  // Pistole -> 2, sonst -> 1
        const price = me.tester ? 0 : buyPrice(w);
        if (clampMoney(me.money) < price) { socket.emit('buyDenied', { reason: 'money', price }); emitBuyState(socket.id); return; }
        me.money = clampMoney((me.money ?? MONEY_START) - price);
        if (slots[slot] !== null) addWeaponDrop(me, slots[slot]);      // alte Waffe dieses Slots fällt auf den Boden
        slots[slot] = w;
        setLoadoutSlots(me, slots);
        me.mags[w] = { ammo: WEAPONS[w].magSize, reloadUntil: 0 };
        me.tokens[w] = 2; me.tokenAt[w] = Date.now();
        socket.emit('weaponBought', { w, slot, price });
        emitBuyState(socket.id);
    });
    socket.on('buyArmor', () => {
        const me = players[socket.id];
        if (!me || !rateOk(me, 'buy', 8)) return;
        const win = buyWindow(me);
        if (!win.ok) { socket.emit('buyDenied', { reason: win.reason }); emitBuyState(socket.id); return; }
        if ((me.armor || 0) >= ARMOR_MAX && me.helmet) return;           // schon voll ausgerüstet
        const price = isTeamMode() && !me.tester ? ARMOR_PRICE : 0;
        if (clampMoney(me.money) < price) { socket.emit('buyDenied', { reason: 'money', price }); emitBuyState(socket.id); return; }
        me.money = clampMoney((me.money ?? MONEY_START) - price);
        me.armor = ARMOR_MAX; me.helmet = true;
        socket.emit('armorBought', { armor: me.armor, helmet: true });
        emitBuyState(socket.id);
    });

    // ---- Granaten kaufen (im Kaufmenü per Karten-Klick) ----
    socket.on('buyNade', (d) => {
        const me = players[socket.id];
        if (!me || !rateOk(me, 'buy', 8)) return;
        const type = d && typeof d.nade === 'string' ? d.nade : '';
        if (!NADE_KEYS.includes(type)) return;   // nur bekannte Granaten, keine Prototype-Keys
        const win = buyWindow(me);
        if (!win.ok) { socket.emit('buyDenied', { reason: win.reason }); emitBuyState(socket.id); return; }
        if (!me.nades) me.nades = emptyNades();
        const owned = me.nades[type] || 0;
        if (owned >= NADES[type].max) return;                                  // mehr passen nicht ins Gepäck
        const price = nadePrice(me, type);
        if (clampMoney(me.money) < price) { socket.emit('buyDenied', { reason: 'money', price }); emitBuyState(socket.id); return; }
        me.money = clampMoney((me.money ?? MONEY_START) - price);
        me.nades[type] = owned + 1;
        socket.emit('nadeBought', { nade: type, count: me.nades[type], price });
        emitBuyState(socket.id);
    });

    // ---- Granate werfen (Taste 4/5/6) ----
    // Der Client meldet Start (Mündung) und Ende (Blickziel). Der Server prüft Nähe, Reichweite und Bestand,
    // prüft für HE, Blitz und Rauch dieselbe Impact-/Bounds-Geometrie, zündet selbst nach der Zündzeit und
    // rechnet den HE-Schaden. So kann kein Client Schaden erfinden.
    socket.on('throwNade', (d) => {
        const me = players[socket.id];
        if (!me || me.dead || me.noRespawn || !rateOk(me, 'nade', 4)) return;
        const type = d && typeof d.nade === 'string' ? d.nade : '';
        if (!NADE_KEYS.includes(type)) return;
        const g = NADES[type];
        if (!me.nades || (me.nades[type] || 0) <= 0) return;
        const start = toStrictVec(d.start), end = toStrictVec(d.end);
        if (!start || !end) return;
        const eye = { x: me.x, y: me.y + EYE, z: me.z };
        if (Math.hypot(start.x - eye.x, start.y - eye.y, start.z - eye.z) > 3.5) return;   // Start muss an der Mündung liegen
        const dist = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
        if (dist < 0.5 || dist > 46) return;                                               // nicht weiter als 46 m werfen
        if (start.y < me.y - 3 || start.y > me.y + 8) return;
        if (end.y < me.y - 30 || end.y > me.y + 40) return;
        // Alle drei Granaten (HE, Blitz, Rauch) laufen durch DENSELBEN serverseitigen
        // Impact-/Bounds-Pfad. `start` kommt vom Client und ist für die Anti-Cheat-Prüfung
        // wertlos; die Bahn beginnt deshalb am serverseitig bekannten Auge. Fehlt eine gültige
        // Tabelle, liegt das Ziel außerhalb der Kartenbox oder ist die Geometrie unbrauchbar,
        // wird der Wurf fail-closed abgelehnt. Nur die Wirkung ist typabhängig.
        const impact = resolveNadeImpact(occluders, eye, end);
        if (!impact.ok) {
            socket.emit('nadeDenied', { nade: type, reason: impact.reason });
            return;
        }
        const at = { x: impact.x, y: impact.y, z: impact.z };
        const dir = impact.dir;
        const hitBox = impact.index;
        const table = occluders;   // dieselbe geprüfte Tabelle nutzt später die HE-Wirkung
        me.nades[type] -= 1;
        const id = nextNadeId++;
        io.emit('nadeThrown', { id, by: socket.id, type, start, end: at, fuseMs: Math.round(g.fuse * 1000) });
        emitBuyState(socket.id);   // HUD zeigt den neuen Bestand sofort
        const timer = setTimeout(() => {
            nadeTimers.delete(id);
            io.emit('nadeExploded', { id, by: socket.id, type, x: at.x, y: at.y, z: at.z });
            // Nur die Wirkung ist typabhängig: HE rechnet Schaden, Blitz/Rauch nicht.
            if (type === 'he') nadeDamage(table, socket.id, at, g, dir, hitBox);   // zündet auch, wenn der Werfer die Verbindung verliert
        }, Math.round(g.fuse * 1000));
        nadeTimers.set(id, timer);
    });
    // ---- Waffe ablegen (G) und wieder aufheben ----
    socket.on('dropWeapon', (d) => {
        const me = players[socket.id];
        if (!me || me.dead || !rateOk(me, 'drop', 6)) return;
        const w = Number.isInteger(d && d.w) ? d.w : -1;
        const slots = loadoutSlots(me);
        const i = slots.indexOf(w);
        if (w < 0 || w === KNIFE || i < 0) return;
        slots[i] = null;
        setLoadoutSlots(me, slots);
        if (me.shot && me.shot.w === w) me.shot = null;
        addWeaponDrop(me, w);
        emitBuyState(socket.id);
    });
    socket.on('pickupWeapon', (d) => {
        const me = players[socket.id];
        if (!me || me.dead) return;
        const id = Number(d && d.id);
        const i = weaponDrops.findIndex(x => x.id === id);
        if (i < 0) return;
        const drop = weaponDrops[i];
        if (Math.hypot(drop.x - me.x, drop.z - me.z) > 6) return;        // Position kommt zeitversetzt -> großer Radius
        const slots = loadoutSlots(me);
        if (slots.includes(drop.w)) { weaponDrops.splice(i, 1); io.emit('weaponPicked', { id, by: socket.id }); return; }
        const slot = slotForWeapon(drop.w);                             // Pistole -> 2, sonst -> 1
        if (slots[slot] !== null) { socket.emit('pickupDenied', { reason: 'slot', slot }); return; }
        weaponDrops.splice(i, 1);
        slots[slot] = drop.w;
        setLoadoutSlots(me, slots);
        me.mags[drop.w] = { ammo: WEAPONS[drop.w].magSize, reloadUntil: 0 };
        me.tokens[drop.w] = 2; me.tokenAt[drop.w] = Date.now();
        socket.emit('weaponBought', { w: drop.w, slot, picked: true });
        io.emit('weaponPicked', { id, by: socket.id });
        emitBuyState(socket.id);
    });
    // Bombe ablegen (G, wenn man sie trägt)
    socket.on('dropBomb', () => {
        const me = players[socket.id];
        if (!me || me.dead || currentMode !== 'bomb' || !obj.bomb) return;
        const b = obj.bomb;
        if (b.state !== 'carried' || b.carrier !== socket.id) return;
        b.state = 'dropped'; b.carrier = null; b.plantP = 0;
        b.x = me.x; b.y = me.y; b.z = me.z;
        b.noPickupUntil = Date.now() + 1500;                            // nicht sofort selbst wieder aufheben
        io.emit('modeNotice', { text: 'Bombe abgelegt' });
    });

    // Nachladen gemeldet: erst nach Ablauf der Nachladezeit (minus kleiner Toleranz) darf wieder geschossen werden
    socket.on('reloadStarted', (d) => {
        const me = players[socket.id];
        const w = Number.isInteger(d?.w) ? d.w : -1;
        if (!me || me.dead || !WEAPONS[w] || WEAPONS[w].infinite || !me.loadout.includes(w)) return;
        const mag = me.mags[w];
        if (mag.reloadUntil || mag.ammo >= WEAPONS[w].magSize) return;   // lädt schon / Magazin voll
        mag.reloadUntil = Date.now() + WEAPONS[w].reloadDuration * 0.85;
    });

    // Schuss: wird nur weitergegeben (Tracer/Sound bei den anderen), wenn der Server ihn für möglich hält
    socket.on('shoot', (shotData) => {
        const me = players[socket.id];
        if (!me || me.dead || !rateOk(me, 'shoot', 60)) return;
        const start = toVec(shotData?.start), end = toVec(shotData?.end);
        if (!start || !end) return;
        const w = Number.isInteger(shotData.w) && WEAPONS[shotData.w] ? shotData.w : -1;
        if (w < 0) return;
        const now = Date.now();
        if (!shotData.silent) {
            if (!acceptShot(me, w, start, end, now)) return;
        } else {
            // weitere Schrotkugeln desselben Schusses: nur so viele, wie die Waffe Kugeln hat
            const s = me.shot;
            if (!s || s.w !== w || now - s.t > 400 || s.tracers <= 0) return;
            s.tracers--;
            s.ends.push(end);
        }
        const c = Number.isInteger(shotData.c) && shotData.c >= 0 && shotData.c <= 0xffffff ? shotData.c : null;
        socket.broadcast.emit('playerShot', {
            id: socket.id, start, end, w, c,
            n: toVec(shotData.n), hitPlayer: !!shotData.hitPlayer,
            silent: !!shotData.silent // weitere Schrotkugeln desselben Schusses: Effekt ja, Sound nein
        });
    });

    // Treffer: der Client meldet nur WEN (und wie viele Kugeln). Schaden berechnet der Server aus der Waffe des
    // zuletzt akzeptierten Schusses; ohne passenden, frischen Schuss in Zielnähe passiert nichts.
    socket.on('hitPlayer', (data) => {
        const shooter = players[socket.id];
        if (!shooter || shooter.dead || !rateOk(shooter, 'hit', 60)) return;
        const targetId = data && typeof data === 'object' ? data.targetId : null;
        const target = players[targetId];
        if (!target || targetId === socket.id) return;
        if (isTeamMode() && shooter.team && shooter.team === target.team) return;   // kein Friendly Fire
        if (target.dead || (target.protectUntil || 0) > Date.now()) return; // wartet auf Respawn / Spawn-Schutz

        const now = Date.now();
        const shot = shooter.shot;
        if (!shot || shot.credits <= 0 || now - shot.t > HIT_WINDOW_MS) return;          // kein passender Schuss
        if (!shot.ends.some(e => hitPlausible(e, target))) return;                        // Einschlag nicht beim Ziel
        const n = Math.min(Math.max(1, Math.floor(Number(data.n)) || 1), shot.credits);  // höchstens so viele Kugeln wie übrig
        shot.credits -= n;
        // Trefferzone (Kopf/Brust/Bauch/Beine) und Weste: der Schaden entsteht komplett hier, nie im Client
        const part = typeof data.part === 'string' && HITGROUPS[data.part] ? data.part : 'chest';
        const res = applyDamage(target, WEAPONS[shot.w].damage * n, part, WEAPONS[shot.w].armorPen);
        target.lastAttacker = socket.id;   // für den Reset-Button
        target.lastDamageTime = now;

        // Schaden-Feedback an den Schützen (Treffermeldung im Client)
        socket.emit('hitConfirm', { targetId, damage: res.damage, part, armored: res.armored, armor: res.armor, remaining: res.remaining });

        if (target.health <= 0) {
            killPlayer(targetId, socket.id, part === 'head' ? 'head' : 'hit');
        } else {
            io.emit('playerHealthUpdate', { id: targetId, health: target.health, armor: res.armor });
        }
    });

    // Client hat die Waffen gewählt und respawnt jetzt
    // App im Hintergrund / Bildschirm gesperrt: als AFK melden (Handy-Spieler wechseln ständig die App)
    socket.on('setAway', (away) => {
        const me = players[socket.id];
        if (me) me.away = !!away;
    });

    socket.on('respawnReady', () => endDeadState(socket.id));

    // Reset-Button: Spieler "stirbt" freiwillig. Kill geht an den letzten Schadensverursacher
    // (innerhalb des Zeitfensters, noch verbunden), sonst an den räumlich nächsten Spieler.
    socket.on('requestReset', () => {
        const me = players[socket.id];
        if (!me || me.dead) return;

        const now = Date.now();
        const wait = RESET_COOLDOWN_MS - (now - lastResetTime);
        if (wait > 0) {
            socket.emit('resetDenied', { remainingMs: wait });
            return;
        }
        lastResetTime = now;

        let killerId = null;
        if (me.lastAttacker && players[me.lastAttacker] && now - me.lastDamageTime <= LAST_ATTACKER_WINDOW_MS) {
            killerId = me.lastAttacker;
        } else {
            killerId = findNearestOtherPlayer(socket.id); // null, wenn man allein ist
        }
        killPlayer(socket.id, killerId, 'reset');
    });

    socket.on('disconnect', () => {
        console.log('Getrennt:', socket.id);
        sockets.delete(socket.id);
        const gone = players[socket.id];
        if (gone && !gone.isBot && gone.nameSet) {
            const rkey = gone.clientToken ? nameKey(gone.name) + '|' + gone.clientToken : '';
            if (rkey) {
                reconnectCache.set(rkey, {
                    money: gone.money, armor: gone.armor, helmet: gone.helmet, loadout: loadoutSlots(gone),
                    nades: sanitizeNades(gone.nades),
                    kills: gone.kills || 0, deaths: gone.deaths || 0, syringes: gone.syringes || 0, at: Date.now()
                });
                for (const [k, v] of reconnectCache) if (Date.now() - v.at > RECONNECT_GRACE_MS) reconnectCache.delete(k);
                while (reconnectCache.size > RECONNECT_CACHE_MAX) reconnectCache.delete(reconnectCache.keys().next().value);
                console.log('Reconnect-Puffer:', gone.name, '| Geld', gone.money);
            }
        }
        if (players[socket.id]) clearTimeout(players[socket.id].deadTimer);
        delete players[socket.id];
        pendingRestores.delete(socket.id);
        // Der erste Socket nach leerem Server ist weg, ohne entschieden zu haben: Wartende dürfen übernehmen.
        if (freshMatchSocket === socket.id) {
            freshMatchSocket = null;
            applyPendingReconnects();
        }
        if (!humanIds().length) removeBots(); else updateBotHost();
        if (mapVote) { delete mapVote.votes[socket.id]; io.emit('mapVoteUpdate', votePayload()); }
        io.emit('playerDisconnected', socket.id);
        broadcastLeaderboard();
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server läuft auf Port ${PORT}`));

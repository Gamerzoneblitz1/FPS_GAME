// End-to-End-Test des gemeinsamen serverseitigen Granaten-Impact-/Bounds-Pfads über den
// echten Socket.IO-Server. Startet server.js auf einem freien Port und prüft über
// WebSocket-Clients für HE, Blitz und Rauch:
// - alle drei werden an derselben Wand gekappt und zünden am geprüften Punkt
// - HE-Schaden (nur die Wirkung) schirmt Opfer hinter Wänden/Flächen/Slopes ab
// - fehlende/veraltete Occluder-Tabellen und ein falscher Quellhash lehnen alle drei
//   Granatenwürfe fail-closed ab
// - Client-Hilfsboden y=-0.015 wird akzeptiert, ein Ziel außerhalb der Kartenbox abgelehnt.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const { loadTable, resolveNadeImpact, losBlocked, inMapBounds } = require('../server/occluders.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let WS = globalThis.WebSocket;
if (typeof WS !== 'function') {
    try { WS = require('ws'); } catch (e) { WS = null; }   // Node < 22: ws ist über socket.io/engine.io vorhanden
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const EYE = 2;   // Server-Kamerahöhe über den Füßen

function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on('error', reject);
        s.listen(0, '127.0.0.1', () => {
            const port = s.address().port;
            s.close(() => resolve(port));
        });
    });
}

function httpOk(url) {
    return new Promise((resolve) => {
        const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode === 200); });
        req.on('error', () => resolve(false));
        req.setTimeout(500, () => { req.destroy(); resolve(false); });
    });
}

async function startServer(mapId = 'italy', extraEnv = {}) {
    const port = await freePort();
    const child = spawn(process.execPath, ['server.js'], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(port), MAP: mapId, BOT_COUNT: '0', ...extraEnv },
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let log = '';
    child.stdout.on('data', d => { log += d; });
    child.stderr.on('data', d => { log += d; });
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
        if (await httpOk(`http://127.0.0.1:${port}/`)) return { child, port, log: () => log };
        if (child.exitCode !== null) break;
        await sleep(100);
    }
    child.kill('SIGKILL');
    throw new Error('Serverstart fehlgeschlagen:\n' + log);
}

async function stopServer(srv) {
    if (!srv || !srv.child || srv.child.exitCode !== null) return;
    const exited = new Promise(r => srv.child.once('exit', r));
    srv.child.kill('SIGTERM');
    await Promise.race([exited, sleep(1500)]);
    if (srv.child.exitCode === null) srv.child.kill('SIGKILL');
}

function bind(ws, type, fn) {
    if (typeof ws.on === 'function') ws.on(type, fn);
    else ws.addEventListener(type, fn);
}

function connect(port) {
    return new Promise((resolve, reject) => {
        const ws = new WS(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
        const events = [], waiters = [];
        let sid = null, settled = false;
        const fail = (err) => { if (!settled) { settled = true; try { ws.close(); } catch (e) { /* ignore */ } reject(err); } };
        const emit = (name, data) => {
            // Ein Event, das einen wartenden Aufruf bedient, darf nicht zusätzlich in der Queue
            // bleiben - sonst liefert ein späteres waitFor() denselben alten Treffer erneut.
            let consumed = false;
            for (const w of waiters.slice()) {
                if (w.name !== name || (w.pred && !w.pred(data))) continue;
                consumed = true;
                const i = waiters.indexOf(w);
                if (i >= 0) waiters.splice(i, 1);
                clearTimeout(w.timer);
                w.resolve(data);
            }
            if (!consumed) events.push({ name, data });
        };
        const timer = setTimeout(() => fail(new Error('Socket.IO-Verbindung Timeout')), 5000);
        bind(ws, 'error', (err) => fail(err instanceof Error ? err : new Error('WebSocket-Fehler')));
        bind(ws, 'close', () => fail(new Error('Socket.IO-Verbindung geschlossen')));
        bind(ws, 'message', (raw) => {
            // Global WebSocket liefert MessageEvent, das ws-Paket direkt String/Buffer.
            const msg = typeof raw === 'string' ? raw
                : raw && typeof raw.data === 'string' ? raw.data
                : raw && raw.data != null ? Buffer.from(raw.data).toString('utf8')
                : Buffer.from(raw).toString('utf8');
            if (msg[0] === '0') { ws.send('40'); return; }             // Engine.IO open -> Namespace verbinden
            if (msg.startsWith('40')) {                                // Socket.IO connected
                try { sid = JSON.parse(msg.slice(2)).sid; } catch (e) { sid = null; }
                if (!settled) {
                    settled = true; clearTimeout(timer);
                    resolve({
                        sid,
                        send: (name, data) => ws.send('42' + JSON.stringify([name, data])),
                        waitFor: (name, ms = 2000, pred = null) => {
                            const found = events.find(e => e.name === name && (!pred || pred(e.data)));
                            if (found) { events.splice(events.indexOf(found), 1); return Promise.resolve(found.data); }
                            return new Promise(res => {
                                const w = { name, pred, resolve: res, timer: null };
                                w.timer = setTimeout(() => {
                                    const i = waiters.indexOf(w); if (i >= 0) waiters.splice(i, 1);
                                    res(null);
                                }, ms);
                                waiters.push(w);
                            });
                        },
                        close: () => { settled = true; try { ws.close(); } catch (e) { /* ignore */ } }
                    });
                }
                return;
            }
            if (msg === '2') { ws.send('3'); return; }                 // Ping -> Pong
            if (msg.startsWith('42')) {
                try { const a = JSON.parse(msg.slice(2)); emit(a[0], a[1]); } catch (e) { /* ignore */ }
            }
        });
    });
}

function findTestPlate(table) {
    assert.ok(Number.isInteger(table.wallCount) && table.floorCount > 0, 'kombinierte Tabelle mit Flächen fehlt');
    for (let j = 0; j < table.floorCount; j++) {
        const o = j * 9;
        const x = (table.floors[o] + table.floors[o + 3] + table.floors[o + 6]) / 3;
        const z = (table.floors[o + 2] + table.floors[o + 5] + table.floors[o + 8]) / 3;
        const y = (table.floors[o + 1] + table.floors[o + 4] + table.floors[o + 7]) / 3;
        const index = table.count + j;
        // Freie senkrechte Bahnen ober- und unterhalb der echten Fläche; keine Wand im Weg.
        const topClear = !losBlocked(table, x, y + 2, z, x, y + 0.001, z, 0, -1, 0, 0.2, index);
        const bottomClear = !losBlocked(table, x, y - 2, z, x, y - 0.001, z, 0, 1, 0, 0.2, index);
        if (topClear && bottomClear) return { x, z, top: y, bottom: y, index };
    }
    return null;
}

async function runPlateTest(t, mapId, direction) {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const table = loadTable(path.join(ROOT, 'maps', mapId + '.occluders.json'), mapId);
    const plate = findTestPlate(table);
    assert.ok(plate, 'keine freie horizontale Testfläche in ' + mapId);

    const srv = await startServer(mapId);
    t.after(() => stopServer(srv));
    const clients = [];
    try {
        const thrower = await connect(srv.port); clients.push(thrower);
        if (direction === 'above') {
            const above = await connect(srv.port); clients.push(above);
            const below = await connect(srv.port); clients.push(below);
            thrower.send('playerMove', { x: plate.x, y: plate.top, z: plate.z, ry: 0 });
            above.send('playerMove', { x: plate.x, y: plate.top, z: plate.z, ry: 0 });
            below.send('playerMove', { x: plate.x, y: plate.bottom - 2, z: plate.z, ry: 0 });
            await sleep(150);

            thrower.send('buyNade', { nade: 'he' });
            assert.ok(await thrower.waitFor('nadeBought', 1500), 'HE kaufen');
            thrower.send('throwNade', {
                nade: 'he',
                start: { x: plate.x, y: plate.top + 2, z: plate.z },
                end: { x: plate.x, y: plate.top, z: plate.z }
            });
            const thrown = await thrower.waitFor('nadeThrown', 2000);
            assert.ok(thrown, 'Wurf auf die Plattenoberseite wird angenommen');
            assert.ok(Math.abs(thrown.end.y - plate.top) < 0.02, 'Server kappt an der Plattenoberseite');
            assert.ok(await thrower.waitFor('nadeExploded', 2500), 'Granate zündet an der Platte');
            const hit = await above.waitFor('playerHealthUpdate', 1500, d => d.id === above.sid && d.health < 100);
            assert.ok(hit, 'Opfer auf der Detonationsseite nimmt Schaden');
            assert.equal(await below.waitFor('playerHealthUpdate', 600, d => d.id === below.sid), null, 'Opfer unter der Platte bleibt unverletzt');
        } else {
            const below = await connect(srv.port); clients.push(below);
            const above = await connect(srv.port); clients.push(above);
            thrower.send('playerMove', { x: plate.x, y: plate.bottom - 3, z: plate.z, ry: 0 });
            below.send('playerMove', { x: plate.x, y: plate.bottom - 2, z: plate.z, ry: 0 });
            above.send('playerMove', { x: plate.x, y: plate.top, z: plate.z, ry: 0 });
            await sleep(150);

            thrower.send('buyNade', { nade: 'he' });
            assert.ok(await thrower.waitFor('nadeBought', 1500), 'HE kaufen');
            thrower.send('throwNade', {
                nade: 'he',
                start: { x: plate.x, y: plate.bottom - 1, z: plate.z },
                end: { x: plate.x, y: plate.bottom, z: plate.z }
            });
            const thrown = await thrower.waitFor('nadeThrown', 2000);
            assert.ok(thrown, 'Wurf auf die Plattenunterseite wird angenommen');
            assert.ok(Math.abs(thrown.end.y - plate.bottom) < 0.02, 'Server kappt an der Plattenunterseite');
            assert.ok(await thrower.waitFor('nadeExploded', 2500), 'Granate zündet an der Platte');
            const hit = await below.waitFor('playerHealthUpdate', 1500, d => d.id === below.sid && d.health < 100);
            assert.ok(hit, 'Opfer unter der Platte nimmt Schaden');
            assert.equal(await above.waitFor('playerHealthUpdate', 600, d => d.id === above.sid), null, 'Opfer über der Platte bleibt unverletzt');
        }
    } finally {
        for (const c of clients) c.close();
    }
}

async function expectOccluderDenial(srv, mapId = 'italy') {
    assert.match(srv.log(), new RegExp('keine gültige Occluder-Tabelle für ' + mapId), 'Server meldet die fehlende Tabelle');
    const c = await connect(srv.port);
    try {
        c.send('playerMove', { x: 0, y: 0, z: 0, ry: 0 });
        await sleep(150);
        for (const type of ['he', 'flash', 'smoke']) {
            c.send('buyNade', { nade: type });
            assert.ok(await c.waitFor('nadeBought', 1500, d => d && d.nade === type), type + ' kaufen');
            c.send('throwNade', { nade: type, start: { x: 0, y: 2, z: 0 }, end: { x: 0, y: 0, z: 0 } });
            const denied = await c.waitFor('nadeDenied', 1500, d => d && d.nade === type);
            assert.ok(denied, type + '-Wurf wird abgelehnt');
            assert.equal(denied.reason, 'occluders');
            assert.equal(await c.waitFor('nadeThrown', 300, d => d && d.type === type), null, 'kein nadeThrown ohne gültige Tabelle');
        }
        // Kein Verbrauch: HE und Rauch sind voll, beim Blitz ist ein zweiter Kauf erlaubt.
        for (const type of ['he', 'smoke']) {
            c.send('buyNade', { nade: type });
            assert.equal(await c.waitFor('nadeBought', 300, d => d && d.nade === type), null,
                type + '-Bestand bleibt nach der Ablehnung unverändert');
        }
        c.send('buyNade', { nade: 'flash' });
        const flashAgain = await c.waitFor('nadeBought', 800, d => d && d.nade === 'flash');
        assert.ok(flashAgain && flashAgain.count === 2, 'Blitz-Bestand bleibt nach der Ablehnung unverändert');
    } finally {
        c.close();
    }
}

function findTestWall(table) {
    for (let i = 0; i < table.count; i++) {
        const x0 = table.boxes[i * 6], y0 = table.boxes[i * 6 + 1], z0 = table.boxes[i * 6 + 2];
        const x1 = table.boxes[i * 6 + 3], y1 = table.boxes[i * 6 + 4], z1 = table.boxes[i * 6 + 5];
        if (x1 - x0 < 0.35 || x1 - x0 > 0.7 || y1 - y0 < 2.5 || z1 - z0 < 4) continue;
        const z = (z0 + z1) / 2;
        const eye = { x: x0 - 4, y: 2, z }, target = { x: x1 + 2, y: 1, z };
        const impact = resolveNadeImpact(table, eye, target);
        if (!impact.ok || !impact.hit || impact.index !== i) continue;
        const dir = impact.dir;
        const behind = losBlocked(table, x1 + 2, 1, z, impact.x, impact.y, impact.z, dir.x, dir.y, dir.z, 0.2, impact.index);
        const front = { x: x0 - 3, y: 1, z: z + 1 };
        const frontBlocked = losBlocked(table, front.x, front.y, front.z, impact.x, impact.y, impact.z, dir.x, dir.y, dir.z, 0.2, impact.index);
        const frontImpact = resolveNadeImpact(table, eye, front);
        if (!behind || frontBlocked || !frontImpact.ok || frontImpact.hit) continue;
        return { x0, x1, z, eye, target, front };
    }
    return null;
}

function findTestSlope(table, normalYSign = 0) {
    assert.ok(table && table.slopeCount > 0, 'kombinierte Tabelle mit Slopes fehlt');
    for (let j = 0; j < table.slopeCount; j++) {
        const o = j * 9, s = table.slopes;
        const ax = s[o], ay = s[o + 1], az = s[o + 2];
        const bx = s[o + 3], by = s[o + 4], bz = s[o + 5];
        const cx = s[o + 6], cy = s[o + 7], cz = s[o + 8];
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz);
        if (!(nl > 1e-6)) continue;
        nx /= nl; ny /= nl; nz /= nl;
        if (normalYSign && Math.sign(ny) !== normalYSign) continue;
        const px = (ax + bx + cx) / 3, py = (ay + by + cy) / 3, pz = (az + bz + cz) / 3;
        for (const sign of [1, -1]) {
            const d = 0.8;
            const front = { x: px + nx * sign * d, y: py + ny * sign * d, z: pz + nz * sign * d };
            const back = { x: px - nx * sign * d, y: py - ny * sign * d, z: pz - nz * sign * d };
            if (!inMapBounds(table.bounds, front.x, front.y, front.z)
                || !inMapBounds(table.bounds, back.x, back.y, back.z)) continue;
            const impact = resolveNadeImpact(table, front, back);
            if (!impact.ok || !impact.hit || impact.index !== table.count + table.floorCount + j) continue;
            if (Math.hypot(impact.x - px, impact.y - py, impact.z - pz) > 0.2) continue;
            const dir = impact.dir;
            const frontOpen = !losBlocked(table, front.x, front.y, front.z, impact.x, impact.y, impact.z,
                dir.x, dir.y, dir.z, 0.2, impact.index);
            const backBlocked = losBlocked(table, back.x, back.y, back.z, impact.x, impact.y, impact.z,
                dir.x, dir.y, dir.z, 0.2, impact.index);
            if (frontOpen && backBlocked) return { front, back, impact };
        }
    }
    return null;
}

test('HE, Blitz und Rauch nutzen denselben gekappten Impact-Punkt', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const table = loadTable(path.join(ROOT, 'maps', 'italy.occluders.json'), 'italy');
    assert.ok(table, 'Italy-Occluder fehlen');
    const wall = findTestWall(table);
    assert.ok(wall, 'keine geeignete Testwand in Italy');

    const srv = await startServer();
    t.after(() => stopServer(srv));
    const c = await connect(srv.port);
    try {
        c.send('playerMove', { x: wall.eye.x, y: 0, z: wall.eye.z, ry: 0 });
        await sleep(150);
        for (const type of ['he', 'flash', 'smoke']) {
            c.send('buyNade', { nade: type });
            assert.ok(await c.waitFor('nadeBought', 1500, d => d && d.nade === type), type + ' kaufen');
        }
        // Koerzierbare Koordinaten (Strings) werden nicht als Zahlen akzeptiert.
        c.send('throwNade', { nade: 'he', start: { x: String(wall.eye.x), y: 2, z: wall.eye.z }, end: wall.target });
        assert.equal(await c.waitFor('nadeThrown', 300, d => d && d.type === 'he'), null,
            'String-Koordinaten werden fail-closed abgelehnt');
        const thrown = [];
        for (const type of ['he', 'flash', 'smoke']) {
            c.send('throwNade', {
                nade: type,
                start: { x: wall.eye.x, y: 2, z: wall.eye.z },
                end: { x: wall.target.x, y: wall.target.y, z: wall.target.z }
            });
            const ev = await c.waitFor('nadeThrown', 2000, d => d && d.type === type);
            assert.ok(ev, type + '-Wurf wird angenommen');
            assert.ok(Math.abs(ev.end.x - wall.x0) < 0.02, type + ' wird an derselben Wand gekappt');
            assert.ok(Math.abs(ev.end.x - wall.target.x) > 1, type + ' übernimmt das Client-Ziel nicht');
            thrown.push(ev);
        }
        // Identische geprüfte Geometrie: derselbe Detonationspunkt für alle drei.
        const reference = thrown[0].end;
        for (const ev of thrown) {
            assert.ok(Math.hypot(ev.end.x - reference.x, ev.end.y - reference.y, ev.end.z - reference.z) < 1e-9,
                ev.type + ' nutzt exakt denselben Detonationspunkt');
        }
        const exploded = [];
        for (const type of ['he', 'flash', 'smoke']) {
            const ev = await c.waitFor('nadeExploded', 3000, d => d && d.type === type);
            assert.ok(ev, type + ' zündet');
            exploded.push(ev);
        }
        for (const ev of exploded) {
            assert.ok(Math.hypot(ev.x - reference.x, ev.y - reference.y, ev.z - reference.z) < 1e-9,
                ev.type + ' zündet am geprüften Impact-Punkt');
        }
        // Die Geometrie ist gemeinsam, die Wirkung nicht: nur HE schadet.
        const hurt = await c.waitFor('playerHealthUpdate', 1000, d => d && d.id === c.sid && d.health < 100);
        assert.ok(hurt, 'HE verursacht Schaden');
        assert.equal(await c.waitFor('playerHealthUpdate', 500, d => d && d.id === c.sid), null,
            'Blitz und Rauch verursachen keinen Schaden');
    } finally {
        c.close();
    }
});

for (const mapId of ['italy', 'foundry']) {
    for (const [kind, normalYSign] of [['Rampe', 1], ['schräge Decke', -1]]) {
    test(`HE-Abschirmung an einer echten ${kind === 'Rampe' ? 'Rampe' : 'schrägen Decke'} (${mapId}): Detonationsseite trifft, Rückseite bleibt frei`, async (t) => {
        assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
        const table = loadTable(path.join(ROOT, 'maps', mapId + '.occluders.json'), mapId);
        const slope = findTestSlope(table, normalYSign);
        assert.ok(slope, 'keine freie Testfläche in ' + mapId);

        const srv = await startServer(mapId);
        t.after(() => stopServer(srv));
        const clients = [];
        try {
            const thrower = await connect(srv.port); clients.push(thrower);
            const front = await connect(srv.port); clients.push(front);
            const back = await connect(srv.port); clients.push(back);
            thrower.send('playerMove', { x: slope.front.x, y: slope.front.y - EYE, z: slope.front.z, ry: 0 });
            front.send('playerMove', { x: slope.front.x, y: slope.front.y - 1, z: slope.front.z, ry: 0 });
            back.send('playerMove', { x: slope.back.x, y: slope.back.y - 1, z: slope.back.z, ry: 0 });
            await sleep(150);

            thrower.send('buyNade', { nade: 'he' });
            assert.ok(await thrower.waitFor('nadeBought', 1500), 'HE kaufen');
            thrower.send('throwNade', {
                nade: 'he',
                start: { x: slope.front.x, y: slope.front.y, z: slope.front.z },
                end: { x: slope.back.x, y: slope.back.y, z: slope.back.z }
            });
            const thrown = await thrower.waitFor('nadeThrown', 2000);
            assert.ok(thrown, 'Wurf auf die Testfläche wird angenommen');
            assert.ok(Math.hypot(thrown.end.x - slope.impact.x, thrown.end.y - slope.impact.y, thrown.end.z - slope.impact.z) < 0.05,
                'Server kappt am Slope-Dreieck');
            assert.ok(await thrower.waitFor('nadeExploded', 2500), 'Granate zündet am Slope');
            const frontHit = await front.waitFor('playerHealthUpdate', 1500, d => d.id === front.sid && d.health < 100);
            assert.ok(frontHit, 'Opfer auf der Detonationsseite nimmt Schaden');
            assert.equal(await back.waitFor('playerHealthUpdate', 600, d => d.id === back.sid), null, 'Opfer hinter der Fläche bleibt unverletzt');
        } finally {
            for (const c of clients) c.close();
        }
    });
    }
}

test('HE-Abschirmung: echter Server kappt Wurf, schützt Opfer dahinter und trifft davor', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const table = loadTable(path.join(ROOT, 'maps', 'italy.occluders.json'), 'italy');
    assert.ok(table, 'Italy-Occluder fehlen');
    const wall = findTestWall(table);
    assert.ok(wall, 'keine geeignete Testwand in Italy');

    const srv = await startServer();
    t.after(() => stopServer(srv));
    const clients = [];
    try {
        const thrower = await connect(srv.port); clients.push(thrower);
        const victim = await connect(srv.port); clients.push(victim);
        thrower.send('playerMove', { x: wall.eye.x, y: 0, z: wall.eye.z, ry: 0 });
        victim.send('playerMove', { x: wall.target.x, y: 0, z: wall.z, ry: 0 });
        await sleep(150);

        thrower.send('buyNade', { nade: 'he' });
        assert.ok(await thrower.waitFor('nadeBought', 1500), 'HE kaufen');
        thrower.send('throwNade', {
            nade: 'he',
            start: { x: wall.eye.x, y: 2, z: wall.eye.z },
            end: { x: wall.target.x, y: wall.target.y, z: wall.target.z }
        });
        const thrown = await thrower.waitFor('nadeThrown', 2000);
        assert.ok(thrown, 'Wurf wird angenommen');
        assert.ok(Math.abs(thrown.end.x - wall.x0) < 0.02, 'Server kappt am ersten Wandtreffer');
        assert.ok(Math.abs(thrown.end.x - wall.target.x) > 1, 'Ziel hinter der Wand wird nicht übernommen');
        const exploded = await thrower.waitFor('nadeExploded', 2500);
        assert.ok(exploded && exploded.id === thrown.id, 'Granate zündet am gekappten Punkt');
        const behindHit = await victim.waitFor('playerHealthUpdate', 500, d => d.id === victim.sid);
        assert.equal(behindHit, null, 'Opfer hinter der Wand bleibt unverletzt');

        victim.send('playerMove', { x: wall.front.x, y: 0, z: wall.front.z, ry: 0 });
        await sleep(150);
        thrower.send('buyNade', { nade: 'he' });
        assert.ok(await thrower.waitFor('nadeBought', 1500), 'zweite HE kaufen');
        thrower.send('throwNade', {
            nade: 'he',
            start: { x: wall.eye.x, y: 2, z: wall.eye.z },
            end: { x: wall.front.x, y: wall.front.y, z: wall.front.z }
        });
        assert.ok(await thrower.waitFor('nadeThrown', 2000), 'zweiter Wurf wird angenommen');
        assert.ok(await thrower.waitFor('nadeExploded', 2500), 'zweite Granate zündet');
        const frontHit = await victim.waitFor('playerHealthUpdate', 1500, d => d.id === victim.sid && d.health < 100);
        assert.ok(frontHit, 'Opfer vor der Wand nimmt Schaden');
    } finally {
        for (const c of clients) c.close();
    }
});

for (const mapId of ['italy', 'foundry']) {
    test(`HE-Abschirmung über einer echten horizontalen Fläche (${mapId}): Detonationsseite trifft, Unterseite bleibt frei`, async (t) => {
        await runPlateTest(t, mapId, 'above');
    });
    test(`HE-Abschirmung unter einer echten horizontalen Fläche (${mapId}): Unterseite trifft, Oberseite bleibt frei`, async (t) => {
        await runPlateTest(t, mapId, 'below');
    });
}

test('Granaten werden bei fehlender Occluder-Tabelle fail-closed abgelehnt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'occluders-missing-'));
    try {
        const srv = await startServer('italy', { OCCLUDERS_DIR: dir });
        try {
            await expectOccluderDenial(srv);
        } finally {
            await stopServer(srv);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('Granaten werden bei veralteter reiner Wandtabelle fail-closed abgelehnt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'occluders-stale-'));
    try {
        // Echte Wandtabelle aus der Zeit vor den Flächenmetadaten nachbauen.
        const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'italy.occluders.json'), 'utf8'));
        const stale = { ...current, boxes: current.boxes.slice(0, current.wallCount), count: current.wallCount };
        for (const key of ['wallCount', 'floorCount', 'floors', 'floorSlope']) delete stale[key];
        fs.writeFileSync(path.join(dir, 'italy.occluders.json'), JSON.stringify(stale));

        const srv = await startServer('italy', { OCCLUDERS_DIR: dir });
        try {
            await expectOccluderDenial(srv);
        } finally {
            await stopServer(srv);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('Granaten werden bei falschem Quellhash fail-closed abgelehnt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'occluders-hash-'));
    try {
        const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'italy.occluders.json'), 'utf8'));
        fs.writeFileSync(path.join(dir, 'italy.occluders.json'), JSON.stringify({ ...current, sourceHash: '0'.repeat(64) }));

        const srv = await startServer('italy', { OCCLUDERS_DIR: dir });
        try {
            await expectOccluderDenial(srv);
        } finally {
            await stopServer(srv);
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('Granaten-Randprüfung: Client-Boden akzeptiert, Ziel außerhalb der Kartenbox abgelehnt', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const table = loadTable(path.join(ROOT, 'maps', 'italy.occluders.json'), 'italy');
    assert.ok(table && table.bounds);
    const srv = await startServer();
    t.after(() => stopServer(srv));
    const clients = [];
    // Jeder Typ bekommt einen eigenen Client, damit die Wurf-Ratenbegrenzung nicht greift.
    const throwAt = async (pos, type, end) => {
        const c = await connect(srv.port);
        clients.push(c);
        c.send('playerMove', { x: pos.x, y: pos.y, z: pos.z, ry: 0 });
        await sleep(150);
        c.send('buyNade', { nade: type });
        const bought = await c.waitFor('nadeBought', 1500, d => d && d.nade === type);
        assert.ok(bought, type + ' kaufen');
        c.send('throwNade', { nade: type, start: { x: pos.x, y: pos.y + 2, z: pos.z }, end });
        return c;
    };
    try {
        // Client-Hilfsboden liegt 15 mm unter der Modell-Box; für alle drei gültig.
        for (const type of ['he', 'flash', 'smoke']) {
            const c = await throwAt({ x: 0, y: 0, z: 0 }, type, { x: 0, y: table.bounds.min[1] - 0.015, z: 0 });
            assert.ok(await c.waitFor('nadeThrown', 2000, d => d && d.type === type), type + ': Bodenpunkt y=-0.015 wird akzeptiert');
        }
        // Ziel außerhalb der Box, aber innerhalb der 46-m-Wurfweite: alle drei fail-closed.
        for (const type of ['he', 'flash', 'smoke']) {
            const c = await throwAt({ x: table.bounds.min[0] + 5, y: 0, z: 0 }, type,
                { x: table.bounds.min[0] - 5, y: 1, z: 0 });
            const denied = await c.waitFor('nadeDenied', 1500, d => d && d.nade === type);
            assert.ok(denied, type + ': Wurf außerhalb der Karte wird abgelehnt');
            assert.equal(denied.reason, 'bounds');
            assert.equal(await c.waitFor('nadeThrown', 300, d => d && d.type === type), null, 'kein Wurf außerhalb der Karte');
        }
    } finally {
        for (const c of clients) c.close();
    }
});

test('Kartenwechsel gilt auch mit zwei Spielern für beide', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const srv = await startServer('italy');
    t.after(() => stopServer(srv));
    const a = await connect(srv.port);
    const b = await connect(srv.port);
    try {
        a.send('selectMap', { id: 'terminal', mode: 'dm' });
        const [ca, cb] = await Promise.all([a.waitFor('mapChanged', 3000), b.waitFor('mapChanged', 3000)]);
        assert.ok(ca, 'erster Client bekommt mapChanged');
        assert.ok(cb, 'zweiter Client bekommt mapChanged');
        assert.equal(ca.id, 'terminal');
        assert.equal(cb.id, 'terminal');
        assert.equal(await a.waitFor('mapDenied', 300, d => d && d.reason === 'players'), null, 'kein Ablehnungsgrund players');
    } finally {
        a.close();
        b.close();
    }
});

test('manueller Kartenwechsel beendet eine laufende Kartenabstimmung', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const srv = await startServer('italy', { ROUND_MINUTES: '0.05', VOTE_MS: '1000' });
    t.after(() => stopServer(srv));
    const c = await connect(srv.port);
    try {
        assert.ok(await c.waitFor('mapVote', 5000), 'Kartenabstimmung startet');
        c.send('selectMap', { id: 'terminal', mode: 'dm' });
        const changed = await c.waitFor('mapChanged', 2000);
        assert.ok(changed && changed.id === 'terminal', 'manuelle Karte wird geladen');
        assert.equal(await c.waitFor('mapChanged', 1500), null, 'keine zweite Kartenänderung nach der manuellen Wahl');
    } finally {
        c.close();
    }
});

test('Kartenwechsel lädt die passende Occluder-Tabelle für den gemeinsamen Impact-Pfad', async (t) => {
    assert.equal(typeof WS, 'function', 'Node mit WebSocket-Unterstützung erforderlich');
    const srv = await startServer('foundry');
    t.after(() => stopServer(srv));
    const c = await connect(srv.port);
    try {
        c.send('selectMap', { id: 'italy', mode: 'dm' });
        assert.ok(await c.waitFor('mapChanged', 2500), 'Kartenwechsel bestätigt');
        await sleep(150);
        assert.match(srv.log(), /Granaten-Occluder: italy 2635 Wandboxen \+ 6532 Flächen-Dreiecke \+ 4033 Slope-Dreiecke/, 'Italy-Occluder nach Kartenwechsel geladen');
    } finally {
        c.close();
    }
});

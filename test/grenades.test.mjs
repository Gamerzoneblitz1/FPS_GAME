// Permanente Node-Tests für die Granaten (Werte, Bestand und Schaden). Start: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
    GRENADES, NADE_KEYS, MAX_THROW_DIST,
    emptyNades, nadeMax, nadeCanBuy, nadeThrowEnd
} from '../js/grenades.js';

test('jede Granate hat Preis, Zündzeit, Radius und Höchstzahl', () => {
    assert.deepEqual(NADE_KEYS, ['he', 'flash', 'smoke']);
    for (const type of NADE_KEYS) {
        const g = GRENADES[type];
        assert.ok(g, 'Granate fehlt: ' + type);
        assert.equal(typeof g.name, 'string');
        assert.ok(g.name.length > 0);
        for (const key of ['price', 'fuse', 'radius', 'damage', 'max']) {
            assert.ok(Number.isFinite(g[key]), type + '.' + key + ' muss eine Zahl sein');
            assert.ok(g[key] >= 0, type + '.' + key + ' darf nicht negativ sein');
        }
        assert.ok(g.max >= 1, type + ' muss mindestens einmal ins Gepäck passen');
        assert.ok(g.fuse > 0 && g.radius > 0);
    }
    assert.equal(GRENADES.he.damage > 0, true, 'HE muss Schaden machen');
    assert.equal(GRENADES.flash.damage, 0, 'Blitz macht keinen Schaden');
    assert.equal(GRENADES.smoke.damage, 0, 'Rauch macht keinen Schaden');
});

test('leeres Gepäck hat für jede Granate null Stück', () => {
    const nades = emptyNades();
    assert.deepEqual(nades, { he: 0, flash: 0, smoke: 0 });
    assert.notEqual(emptyNades(), nades); // jedes Gepäck ist ein eigenes Objekt
});

test('nadeMax liefert die Höchstzahl aus der Tabelle', () => {
    for (const type of NADE_KEYS) assert.equal(nadeMax(type), GRENADES[type].max);
    assert.equal(nadeMax('unbekannt'), 0);
});

test('nadeCanBuy erlaubt nur bis zur Höchstzahl', () => {
    const nades = emptyNades();
    assert.equal(nadeCanBuy(nades, 'he'), true);
    nades.he = GRENADES.he.max;
    assert.equal(nadeCanBuy(nades, 'he'), false, 'mehr als das Maximum geht nicht');
    assert.equal(nadeCanBuy(nades, 'flash'), true, 'andere Granaten bleiben unabhängig');
    assert.equal(nadeCanBuy(nades, 'unbekannt'), false);
});

test('Wurfende liegt in Blickrichtung und nie weiter als MAX_THROW_DIST', () => {
    const start = { x: 1, y: 2, z: 3 };
    const end = nadeThrowEnd(start, { x: 0, y: 0, z: -1 }, 25);
    assert.equal(end.x, 1);
    assert.equal(end.z, -22);
    assert.equal(end.y, 2);
    const far = nadeThrowEnd(start, { x: 0, y: 0, z: -2 }, 200);
    const dist = Math.hypot(far.x - start.x, far.y - start.y, far.z - start.z);
    assert.ok(Math.abs(dist - MAX_THROW_DIST) < 1e-9, 'weiter als 45 m wird nie geworfen');
});

test('nadeThrowEnd ohne Richtung bleibt am Start', () => {
    const start = { x: 4, y: 5, z: 6 };
    assert.deepEqual(nadeThrowEnd(start, { x: 0, y: 0, z: 0 }, 25), start);
});

test('Server-Rückfalltabelle passt zu js/grenades.js', () => {
    // server.js liest die Tabelle aus js/grenades.js; der Fallback darf nicht unbemerkt abweichen.
    const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    const m = src.match(/const FALLBACK_GRENADES = (\{[\s\S]*?\n\});/);
    assert.ok(m, 'FALLBACK_GRENADES in server.js nicht gefunden');
    const fallback = new Function('return ' + m[1])();
    for (const type of NADE_KEYS) {
        assert.ok(fallback[type], 'Fallback fehlt: ' + type);
        for (const key of ['name', 'price', 'fuse', 'radius', 'damage', 'max']) {
            assert.equal(fallback[type][key], GRENADES[type][key], `server.js ${type}.${key} weicht von js/grenades.js ab`);
        }
    }
});

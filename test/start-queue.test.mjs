// Permanente Node-Tests für die Start-Warteschlange (PLAY während des Kartenladens). Start: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingStartAction } from '../js/start-queue.js';

const base = {
    pending: { mapId: 'italy', mode: 'dm', at: 1000 },
    hasEntered: false,
    mapLoading: false,
    currentMapId: 'mirage-cs2',
    curModeId: 'dm',
    now: 2000
};
const run = (over = {}) => pendingStartAction({ ...base, ...over });

test('ohne vorgemerkten Start passiert nichts', () => {
    assert.equal(run({ pending: null }), 'none');
});

test('bereits im Spiel: Vormerkung verwerfen', () => {
    assert.equal(run({ hasEntered: true }), 'clear');
});

test('während die Karte lädt wird gewartet, auch bei Ablehnung', () => {
    assert.equal(run({ mapLoading: true, pending: { ...base.pending, denied: true } }), 'wait');
});

test('während die Karte lädt wird auch das Zeitlimit nicht verwerfen', () => {
    assert.equal(run({ mapLoading: true, now: 999999 }), 'wait');
});

test('abgelehnter Kartenwechsel startet nach dem Laden auf der aktuellen Karte', () => {
    assert.equal(run({ pending: { ...base.pending, denied: true } }), 'start');
});

test('passende Karte und Modus starten sofort', () => {
    assert.equal(run({ currentMapId: 'italy', curModeId: 'dm' }), 'start');
});

test('falsche Karte vor dem Zeitlimit wartet', () => {
    assert.equal(run({ now: 5000 }), 'wait');
});

test('falsche Karte nach dem Zeitlimit startet auf der aktuellen', () => {
    assert.equal(run({ now: 1000 + 14001 }), 'start');
});

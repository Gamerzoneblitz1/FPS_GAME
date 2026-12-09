import test from 'node:test';
import assert from 'node:assert/strict';
import {
    sprayOffset, sprayResetFor, SprayState, SPRAY_PATTERNS, SPRAY_RESET_SECONDS
} from '../js/spray.js';

test('Spray: erster Schuss sitzt bei jedem Muster exakt auf dem Visier', () => {
    for (const p of SPRAY_PATTERNS) {
        assert.deepEqual(sprayOffset(p, 0), { x: 0, y: 0 }, p);
    }
});

test('Spray: unbekanntes Muster und negative Schüsse bleiben exakt', () => {
    assert.deepEqual(sprayOffset('does-not-exist', 7), { x: 0, y: 0 });
    assert.deepEqual(sprayOffset('ak47', -2), { x: 0, y: 0 });
});

test('Spray: 15 Waffen haben 15 unterschiedliche, steigende Muster', () => {
    assert.equal(SPRAY_PATTERNS.length, 15);
    const signatures = new Set(SPRAY_PATTERNS.map((p) => {
        const o = sprayOffset(p, 8);
        return o.x.toFixed(6) + ',' + o.y.toFixed(6);
    }));
    assert.equal(signatures.size, SPRAY_PATTERNS.length, 'Muster sind nicht alle gleich');
    for (const p of SPRAY_PATTERNS) assert.ok(sprayOffset(p, 10).y > 0.01, p + ' steigt nicht');
});

test('Spray: AK steigt stärker als M4A4 und MP5', () => {
    const ak = sprayOffset('ak47', 15).y;
    const m4 = sprayOffset('m4a4', 15).y;
    const mp5 = sprayOffset('mp5', 15).y;
    assert.ok(ak > m4 && m4 > mp5, `Ordnung AK > M4A4 > MP5 (${ak}, ${m4}, ${mp5})`);
});

test('Spray: Pause ist mindestens so lang wie der Feuerabstand', () => {
    assert.ok(SPRAY_RESET_SECONDS > 0 && SPRAY_RESET_SECONDS < 1);
    assert.equal(sprayResetFor(0.1), SPRAY_RESET_SECONDS);
    assert.ok(sprayResetFor(0.5) > 0.5, 'R8 braucht eine längere Pause als sein Cooldown');
});

test('SprayState: erster Schuss exakt, danach steigt das Muster', () => {
    const s = new SprayState('ak47', 0.35);
    s.fire(1.0);
    assert.deepEqual({ x: s.x, y: s.y }, { x: 0, y: 0 });
    s.fire(1.1);
    assert.ok(s.y > 0, 'zweiter Schuss muss steigen');
    assert.equal(s.shot, 2);
});

test('SprayState: Pause und reset() setzen auf den exakten ersten Schuss zurück', () => {
    const s = new SprayState('ak47', 0.35);
    s.fire(1.0); s.fire(1.1); s.fire(1.2);
    s.fire(2.0); // Pause > 0.35
    assert.deepEqual({ x: s.x, y: s.y }, { x: 0, y: 0 });
    assert.equal(s.shot, 1);
    s.fire(2.1);
    s.reset();
    assert.deepEqual({ x: s.x, y: s.y }, { x: 0, y: 0 });
    assert.equal(s.shot, 0);
});

test('SprayState: R8-Muster läuft bei jedem Schuss weiter', () => {
    const s = new SprayState('r8', sprayResetFor(0.5));
    s.fire(1.0); s.fire(1.5); s.fire(2.0);
    assert.equal(s.shot, 3);
    assert.ok(s.y > 0, 'R8 darf nicht bei jedem Schuss auf 0 zurückspringen');
    s.fire(3.0); // Pause > 0.52
    assert.deepEqual({ x: s.x, y: s.y }, { x: 0, y: 0 });
});

test('SprayState: P90-Muster friert nach 30 Schüssen nicht ein', () => {
    const s = new SprayState('p90', 0.35);
    let t = 1.0;
    for (let i = 0; i < 50; i++) { s.fire(t); t += 0.06; }
    const last = sprayOffset('p90', 49);
    assert.ok(Math.abs(s.x - last.x) < 1e-12 && Math.abs(s.y - last.y) < 1e-12);
    const shot30 = sprayOffset('p90', 29);
    assert.ok(Math.abs(s.x - shot30.x) > 1e-6, 'Schuss 50 muss sich von Schuss 30 unterscheiden');
});

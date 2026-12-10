import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aimForSpawn } from '../js/spawn-aim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EYE = 2;

// Same invisible outer boundary that js/glbmap.js adds to the client colliders.
function boundaryBoxes(bounds) {
    const T = 3, H = 150;
    const y0 = bounds.min[1] - 20;
    const x0 = bounds.min[0] - T - 1, x1 = bounds.max[0] + T + 1;
    const z0 = bounds.min[2] - T - 1, z1 = bounds.max[2] + T + 1;
    const B = (a, b, c, d) => [a, y0, b, c, y0 + H, d];
    return [
        B(x0, z0, x1, bounds.min[2] - 1),
        B(x0, bounds.max[2] + 1, x1, z1),
        B(x0, bounds.min[2] - 1, bounds.min[0] - 1, bounds.max[2] + 1),
        B(bounds.max[0] + 1, bounds.min[2] - 1, x1, bounds.max[2] + 1)
    ];
}

test('Spawn-Ziele schauen in die Karte (alle GLB-Karten)', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    let checked = 0;
    const failures = [];
    for (const entry of manifest.maps) {
        if (entry.type !== 'glb') continue;
        const file = path.join(ROOT, 'maps', entry.id + '.occluders.json');
        if (!fs.existsSync(file)) continue;
        const occ = JSON.parse(fs.readFileSync(file, 'utf8'));
        const boxes = occ.boxes.concat(boundaryBoxes(occ.bounds));
        const cases = [];
        for (const s of entry.spawns || []) cases.push({ name: 'DM', x: s[0], z: s[2], eye: s[1] });
        const L = entry.bombLayout;
        if (L) {
            for (const [name, p] of [['T-Basis', L.t], ['CT-Basis', L.ct]]) {
                if (p) cases.push({ name, x: p.x, z: p.z, eye: p.y + EYE });
            }
            for (const [name, list] of [['T-Spawn', L.tSpawns], ['CT-Spawn', L.ctSpawns]]) {
                for (const p of list || []) cases.push({ name, x: p.x, z: p.z, eye: p.y + EYE });
            }
        }
        for (const c of cases) {
            const aim = aimForSpawn(c.x, c.z, c.eye, boxes);
            const d = Math.hypot(aim.targetX - c.x, aim.targetZ - c.z);
            const inside = aim.targetX > occ.bounds.min[0] && aim.targetX < occ.bounds.max[0] &&
                           aim.targetZ > occ.bounds.min[2] && aim.targetZ < occ.bounds.max[2];
            if (aim.clear < 2.5) failures.push(`${entry.id} ${c.name} (${c.x}, ${c.z}): Sicht nach ${aim.clear.toFixed(1)} m zu`);
            if (!inside) failures.push(`${entry.id} ${c.name} (${c.x}, ${c.z}): Ziel ${aim.targetX.toFixed(1)},${aim.targetZ.toFixed(1)} liegt außerhalb der Karte`);
            if (!(aim.pitch <= 0.5)) failures.push(`${entry.id} ${c.name} (${c.x}, ${c.z}): Blick ${aim.pitch.toFixed(1)}° nach oben`);
            if (d < 2.9) failures.push(`${entry.id} ${c.name} (${c.x}, ${c.z}): Ziel zu nah (${d.toFixed(1)} m)`);
            checked++;
        }
    }
    assert.ok(checked >= 60, `zu wenige Spawnpunkte geprüft: ${checked}`);
    assert.deepEqual(failures, [], 'Spawn-Ziele mit Wand davor:\n' + failures.join('\n'));
});

test('Vertigo: T- und CT-Spawns zielen in den offenen Weg', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'index.json'), 'utf8'));
    const entry = manifest.maps.find(m => m.id === 'vertigo');
    assert.ok(entry && entry.bombLayout, 'Vertigo-Bombenlayout fehlt');
    const occ = JSON.parse(fs.readFileSync(path.join(ROOT, 'maps', 'vertigo.occluders.json'), 'utf8'));
    const boxes = occ.boxes.concat(boundaryBoxes(occ.bounds));
    for (const [team, list] of [['T', entry.bombLayout.tSpawns], ['CT', entry.bombLayout.ctSpawns]]) {
        for (const p of list || []) {
            const eye = p.y + EYE;
            const aim = aimForSpawn(p.x, p.z, eye, boxes);
            assert.ok(aim.clear >= 3, `Vertigo ${team} (${p.x}, ${p.z}): Sicht nach ${aim.clear.toFixed(1)} m zu`);
            assert.ok(aim.pitch < 0, `Vertigo ${team} (${p.x}, ${p.z}): Blick zeigt nach oben`);
            assert.ok(aim.targetX > occ.bounds.min[0] && aim.targetX < occ.bounds.max[0] && aim.targetZ > occ.bounds.min[2] && aim.targetZ < occ.bounds.max[2], `Vertigo ${team}: Ziel außerhalb der Karte`);
        }
    }
});

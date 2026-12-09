// Permanente Node-Tests für die Hände in der Inventar-Inspect-Ansicht und in der Ego-Ansicht (js/hands.js).
// Start: npm test — lädt das echte Three.js wie im Browser in den globalen Kontext.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

globalThis.self = globalThis;
globalThis.window = globalThis;
vm.runInThisContext(fs.readFileSync(new URL('../vendor/three.min.js', import.meta.url), 'utf8'), { filename: 'three.min.js' });
assert.ok(globalThis.THREE, 'Three.js wurde nicht geladen');

const { buildWeaponHands, GRIPS, PREVIEW_PALETTE, PLAYER_PALETTE } = await import('../js/hands.js');
const { Weapon, buildPreviewWeapon, WEAPON_CONFIGS, KNIFE_INDEX, viewSettings, setKnifeVariant } = await import('../js/weapon.js');
const { modelFit, centerObject, fitDistance, WEAPON_PITCH } = await import('../js/framing.js');
const { resetPlayerIdle, updatePlayerAnimations, createPlayerMesh, applySkin, disposePlayerMesh, playerHitPart, HEAD_HIT_RADIUS, HEAD_HIT_CENTER } = await import('../js/player.js');
const { SKINS } = await import('../js/skins.js');

const countHands = (group) => {
    const hands = [];
    group.traverse(o => { if (o.userData && o.userData.hands) hands.push(o); });
    return hands;
};

// Ego-Ansicht wie im Spiel aufbauen: Kamera im Ursprung, Waffe hängt als Kind an der Kamera.
const makeWeapon = (index, fov = 75) => {
    const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 6000);
    const w = new Weapon(camera, new THREE.Scene(), WEAPON_CONFIGS[index], null, index);
    w.active = true;
    w.weaponGroup.visible = true;
    w.drawT = 1;
    return { w, camera };
};

// Welt-Box einer Hand; mit skipArm ohne den Unterarm (nur die Faust).
const handBox = (hand, skipArm) => {
    const box = new THREE.Box3();
    hand.updateMatrixWorld(true);
    hand.traverse(o => {
        if (!o.isMesh) return;
        if (skipArm) for (let p = o; p && p !== hand; p = p.parent) if (p.userData && p.userData.arm) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    });
    return box;
};

const inArm = (o, hand) => {
    for (let p = o; p && p !== hand; p = p.parent) if (p.userData && p.userData.arm) return true;
    return false;
};

const meshStats = (hand) => {
    let meshes = 0, verts = 0;
    hand.traverse(o => { if (o.isMesh) { meshes++; verts += o.geometry.attributes.position.count; } });
    return { meshes, verts };
};

// Zerlegt die hellen Polster der Vorschaufaust in zusammenhängende Teile (Positionen verschweißt):
// vier Fingerspitzen, vier Knöchelpolster und die Daumenkuppe. So fällt eine Hand ohne einzelne
// Finger oder ohne Daumen im Test auf, nicht erst im Screenshot.
const padBlobs = (hand) => {
    const blobs = [];
    hand.traverse(o => {
        if (!o.isMesh || !o.material || !o.material.color || o.material.color.getHex() !== PREVIEW_PALETTE.pad) return;
        const g = o.geometry, p = g.attributes.position, idx = g.index ? g.index.array : null;
        const n = p.count, parent = new Int32Array(n);
        for (let i = 0; i < n; i++) parent[i] = i;
        const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
        const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
        const seen = new Map();
        for (let i = 0; i < n; i++) {
            const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
            if (seen.has(k)) uni(i, seen.get(k)); else seen.set(k, i);
        }
        const tris = (idx ? idx.length : n) / 3;
        for (let t = 0; t < tris; t++) {
            const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
            uni(a, b); uni(a, c);
        }
        const groups = new Map();
        for (let i = 0; i < n; i++) {
            const r = find(i);
            let e = groups.get(r);
            if (!e) { e = { n: 0, x: 0, y: 0, z: 0 }; groups.set(r, e); }
            e.n++; e.x += p.getX(i); e.y += p.getY(i); e.z += p.getZ(i);
        }
        for (const e of groups.values()) blobs.push({ n: e.n, x: e.x / e.n, y: e.y / e.n, z: e.z / e.n });
    });
    return blobs;
};

// Zählt Handschuh-Vertices, die im Bild liegen UND nicht von Waffenteilen verdeckt sind.
// Nur echte Vertices statt AABB-Ecken: eine Box kann im Bild sein, während die Hand verdeckt ist.
// near zählt Vertices, die im Bildbereich lägen, aber näher als die Near-Plane sind (Löcher).
const visibleGloveVertices = (w, camera, hand, perMesh = 48) => {
    w.weaponGroup.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const origin = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const ray = new THREE.Raycaster();
    const p = new THREE.Vector3();
    let visible = 0, near = 0;
    hand.traverse(o => {
        if (!o.isMesh || !o.geometry.attributes.position || inArm(o, hand)) return;
        const pos = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(pos.count / perMesh));
        for (let i = 0; i < pos.count; i += step) {
            p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
            const ndc = p.clone().project(camera);
            if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue;
            const dir = p.clone().sub(origin);
            const dist = dir.length();
            if (dist < camera.near + 0.0005) { near++; continue; }
            if (ndc.z <= -1 || ndc.z >= 1) continue;
            ray.set(origin, dir.normalize());
            ray.near = 0.01;
            ray.far = Math.max(0.01, dist - 0.001);
            if (ray.intersectObjects(w.bodyMeshes, false).length === 0) visible++;
        }
    });
    return { visible, near };
};

const boxGap = (a, b) => Math.max(0, Math.max(
    a.min.x - b.max.x, b.min.x - a.max.x,
    a.min.y - b.max.y, b.min.y - a.max.y,
    a.min.z - b.max.z, b.min.z - a.max.z));

// Abstand zur nächsten Waffengeometrie, nicht zur Box der ganzen Waffe: eine Hand kann in der
// Gesamtbox stecken und trotzdem neben dem Griff schweben.
const nearestBodyGap = (bodyMeshes, box) => {
    let best = Infinity;
    for (const m of bodyMeshes) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        best = Math.min(best, boxGap(box, m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)));
    }
    return best;
};

test('jede Waffe bekommt Hände am Modell', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const hands = countHands(buildWeaponHands(i, i === KNIFE_INDEX));
        assert.equal(hands.length, 1, `Waffe ${i} hat keine Handgruppe`);
        assert.ok(hands[0].children.length >= 1, `Waffe ${i} hat eine leere Handgruppe`);
        for (const hand of hands[0].children) {
            const { meshes, verts } = meshStats(hand);
            assert.ok(meshes >= 4, `Waffe ${i}: Hand hat nur ${meshes} Meshes`);
            assert.ok(verts > 300, `Waffe ${i}: Hand ist unvollständig (${verts} Vertices)`);
        }
    }
});

test('Hände liegen am Griff und nicht im Nichts', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const weapon = buildPreviewWeapon(i, { hands: true }).group;
        weapon.updateMatrixWorld(true);
        const body = [];
        weapon.traverse(o => { if (o.isMesh && o.userData.body) body.push(o); });
        const hands = countHands(weapon);
        assert.equal(hands.length, 1);
        for (const hand of hands[0].children) {
            const gap = nearestBodyGap(body, handBox(hand, true));
            assert.ok(gap < 0.05, `Waffe ${i}: Hand schwebt ${gap.toFixed(3)} m neben dem Modell`);
        }
    }
});

test('Griffpunkte decken genau alle Waffen ab', () => {
    const keys = Object.keys(GRIPS).map(Number).sort((a, b) => a - b);
    assert.deepEqual(keys, WEAPON_CONFIGS.map((_, i) => i), 'GRIPS passt nicht zu WEAPON_CONFIGS');
    for (const k of keys) {
        const g = GRIPS[k];
        assert.ok(Array.isArray(g.r) && g.r.length === 2 && g.r.every(Number.isFinite), `Waffe ${k}: rechter Griff fehlt`);
        assert.ok(g.l === undefined || (Array.isArray(g.l) && g.l.length === 2 && g.l.every(Number.isFinite)), `Waffe ${k}: linker Griff ungültig`);
        assert.deepEqual(Object.keys(g).filter(key => key !== 'r' && key !== 'l'), [], `Waffe ${k}: View-Felder in GRIPS`);
    }
});

test('Messervarianten bekommen genau eine Hand, lange Waffen zwei', () => {
    assert.equal(buildWeaponHands(KNIFE_INDEX, true).children.length, 1, 'Messer hat mehr als eine Hand');
    assert.equal(buildWeaponHands(0).children.length, 2, 'AK hat nicht zwei Hände');
    assert.equal(buildWeaponHands(1).children.length, 1, 'Desert Eagle hat mehr als eine Hand');
});

test('Hände bestehen nur aus endlichen Koordinaten', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const hands = buildWeaponHands(i, i === KNIFE_INDEX);
        hands.traverse(o => {
            if (!o.isMesh || !o.geometry.attributes.position) return;
            for (const v of o.geometry.attributes.position.array) assert.ok(Number.isFinite(v), `Waffe ${i}: ungültige Koordinate`);
        });
    }
});

// ---------- Ego-Ansicht (im Spiel) ----------

test('Ego-Ansicht: jede Waffe hält ihre Hände mit Unterarm am Modell', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const { w } = makeWeapon(i);
        assert.ok(w.handsGroup, `Waffe ${i}: keine Handgruppe im Viewmodel`);
        assert.equal(w.handsGroup.userData.viewHands, true);
        assert.equal(w.handsGroup.parent, w.weaponGroup, `Waffe ${i}: Hände hängen nicht an der Waffe`);
        assert.equal(w.handsGroup.children.length, buildWeaponHands(i, i === KNIFE_INDEX).children.length);
        for (const hand of w.handsGroup.children) {
            assert.equal(hand.children.filter(c => c.userData.arm).length, 1, `Waffe ${i}: Hand ohne Unterarm`);
        }
        // Hände sind keine Skin-Meshes und bekommen deshalb kein Muster.
        assert.ok(!w.bodyMeshes.some(o => { for (let p = o; p; p = p.parent) if (p.userData && p.userData.hands) return true; return false; }), `Waffe ${i}: Hände stecken in den Skin-Meshes`);
        w.handsGroup.traverse(o => { if (o.isMesh) assert.equal(o.userData.body, false, `Waffe ${i}: Hand-Mesh ist als Körper markiert`); });
    }
});

test('Ego-Ansicht: Hände verändern die Mündung nicht', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const raw = new THREE.Group();
        const m = WEAPON_CONFIGS[i].buildModel(raw);   // unveränderter Builder, ohne Hände
        const { w } = makeWeapon(i);
        assert.deepEqual(w.muzzle.position.toArray(), [m[0], m[1], m[2]], `Waffe ${i}: Mündung verschoben`);
        assert.equal(w.muzzle.parent, w.weaponGroup, `Waffe ${i}: Mündung hängt nicht mehr an der Waffe`);
    }
});

test('Ego-Ansicht: die Hände liegen am Griff', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const { w } = makeWeapon(i);
        w.weaponGroup.updateMatrixWorld(true);
        for (const hand of w.handsGroup.children) {
            const gap = nearestBodyGap(w.bodyMeshes, handBox(hand, true));
            assert.ok(gap < 0.03, `Waffe ${i}: Viewmodel-Hand schwebt ${gap.toFixed(3)} m neben dem Modell`);
        }
    }
});

test('Ego-Ansicht: Hände sind beim Spielen im Bild', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const { w, camera } = makeWeapon(i);
        w.update(1 / 60);
        for (const [n, hand] of w.handsGroup.children.entries()) {
            const r = visibleGloveVertices(w, camera, hand);
            assert.ok(r.visible >= 3, `Waffe ${i}: Hand ${n} ist verdeckt oder außerhalb des Bildes`);
            assert.equal(r.near, 0, `Waffe ${i}: Hand ${n} wird von der Near-Plane angeschnitten`);
        }
    }
});

test('Ego-Ansicht: beim Zielen bleibt eine Hand sichtbar', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        const { w, camera } = makeWeapon(i);
        if (WEAPON_CONFIGS[i].scopeOverlay) continue;   // Zielfernrohr-Overlay verdeckt die 3D-Ansicht
        w.aiming = true;
        for (let k = 0; k < 240; k++) w.update(1 / 60);
        camera.fov = w.aimFov;                          // wie im Spiel: Ziel-Zoom
        camera.updateProjectionMatrix();
        const res = w.handsGroup.children.map(hand => visibleGloveVertices(w, camera, hand));
        assert.ok(res.some(r => r.visible >= 3), `Waffe ${i}: beim Zielen ist keine Hand sichtbar`);
        assert.ok(res.every(r => r.near === 0), `Waffe ${i}: Hand wird beim Zielen von der Near-Plane angeschnitten`);
    }
});

// Jede Kombination aus Zielen/Ducken/Sliden/Linkshänder darf die Waffe nicht ohne sichtbare Hand lassen.
test('Ego-Ansicht: Bewegungszustände lassen eine Hand sichtbar', () => {
    const states = [
        ['hip', {}], ['crouch', { crouch: 1 }], ['slide', { slide: 1 }],
        ['aim', { aim: true }], ['aim+crouch', { aim: true, crouch: 1 }], ['aim+slide', { aim: true, slide: 1 }],
        ['left', { left: true }], ['aim+left', { aim: true, left: true }]
    ];
    const weapons = [0, 10, 2, 4, 17, 1, KNIFE_INDEX];   // AK, M4, AWP, Nova, P90, Deagle, Messer
    try {
        for (const i of weapons) {
            const cfg = WEAPON_CONFIGS[i];
            for (const [name, st] of states) {
                if (st.aim && cfg.scopeOverlay) continue;
                viewSettings.crouch = st.crouch || 0;
                viewSettings.slide = st.slide || 0;
                viewSettings.left = !!st.left;
                const { w, camera } = makeWeapon(i);
                w.aiming = !!st.aim;
                for (let k = 0; k < 240; k++) w.update(1 / 60);
                if (st.aim) { camera.fov = w.aimFov; camera.updateProjectionMatrix(); }
                const res = w.handsGroup.children.map(hand => visibleGloveVertices(w, camera, hand));
                assert.ok(res.some(r => r.visible >= 3), `${cfg.name} ${name}: keine Hand sichtbar`);
                assert.equal(res.reduce((s, r) => s + r.near, 0), 0, `${cfg.name} ${name}: Near-Plane schneidet eine Hand an`);
            }
        }
    } finally {
        viewSettings.crouch = 0; viewSettings.slide = 0; viewSettings.left = false;
    }
});

test('Ego-Ansicht: Hände bleiben beim Messer-Neubau erhalten', () => {
    const { w } = makeWeapon(KNIFE_INDEX);
    const hands = w.handsGroup, count = hands.children.length;
    w.rebuildModel();
    assert.equal(w.handsGroup, hands);
    assert.equal(hands.parent, w.weaponGroup, 'Handgruppe wurde beim Neubau entfernt');
    assert.equal(hands.children.length, count, 'Hände wurden beim Neubau doppelt angehängt');
    assert.equal(w.weaponGroup.children.filter(c => c === hands).length, 1);
    assert.ok(!w.bodyMeshes.some(o => { for (let p = o; p; p = p.parent) if (p.userData && p.userData.hands) return true; return false; }), 'Hände wurden beim Neubau zu Skin-Meshes');
});

test('Vorschau ohne Hände bleibt unverändert (Thumbnails)', () => {
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        assert.equal(countHands(buildPreviewWeapon(i).group).length, 0, `Waffe ${i}: Vorschaubild hat Hände`);
    }
});

// Der Karambit-Ring sitzt am hinteren Griffende. Die Vorschaufaust wird extra zum Blatt geschoben
// und ein Stück gedreht; dadurch muss die ganze Hand vor der Ringebene liegen und der Ring frei bleiben.
test('Karambit: der Fingerring bleibt vor der Hand frei', () => {
    setKnifeVariant(2);                                            // Karambit
    try {
        const weapon = buildPreviewWeapon(KNIFE_INDEX, { hands: true }).group;
        weapon.updateMatrixWorld(true);
        const hands = countHands(weapon);
        assert.equal(hands.length, 1, 'Karambit hat keine Handgruppe');
        const hand = hands[0].children[0];
        const handBounds = handBox(hand, true);
        // Die Ringgeometrie liegt im Waffenraum um [0, -0.014, 0.12] (Torus + Stahlfutter).
        const ringCenter = new THREE.Vector3(0, -0.014, 0.12);
        const ringBounds = new THREE.Box3();
        let ringMeshes = 0;
        weapon.traverse(o => {
            if (!o.isMesh || !o.userData.body || o.geometry.type !== 'TorusGeometry') return;
            const world = o.getWorldPosition(new THREE.Vector3());
            if (world.distanceTo(ringCenter) > 0.001) return;
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            ringBounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
            ringMeshes++;
        });
        assert.ok(ringMeshes >= 2, `Fingerring-Geometrie nicht gefunden (${ringMeshes})`);
        const gap = ringBounds.min.z - handBounds.max.z;
        assert.ok(gap > 0.02, `Hand überlappt den Fingerring (Abstand ${gap.toFixed(3)} m)`);
    } finally {
        setKnifeVariant(0);                                         // Standardmesser wiederherstellen
    }
});

// ---------- Vorschau: Kamera, Zentrierung und Figuren-Pose ----------

// Der Fit muss Körper UND Hände in jeder Drehung im Bild halten. Die modellierte Box wird an den
// acht Ecken durch die echte Kamera projiziert; damit fallen auch Perspektive und die nahe
// Messerspitze auf. Die alten Fit-Sonderfälle (nur Waffenkörper) schnitten die Faust des
// Kampfmessers bei ~345° unten ab.
test('Kamera-Fit: Körper und Hände bleiben in jeder Drehung im Bild', () => {
    const aspects = [521.078125 / 380, 364 / 229];          // Desktop- und Handy-Canvas
    const check = (group, label) => {
        group.updateMatrixWorld(true);
        const { center, half } = modelFit(group);
        const all = new THREE.Box3().setFromObject(group);
        for (const ax of ['x', 'y', 'z']) {
            assert.ok(all.max[ax] - center[ax] <= half[ax] + 1e-6, `${label}: Hände ragen aus der Fit-Box (${ax})`);
            assert.ok(center[ax] - all.min[ax] <= half[ax] + 1e-6, `${label}: Hände ragen aus der Fit-Box (${ax})`);
        }
        const corners = [];
        for (const x of [all.min.x, all.max.x]) for (const y of [all.min.y, all.max.y]) for (const z of [all.min.z, all.max.z]) {
            corners.push(new THREE.Vector3(x, y, z).sub(center));
        }
        for (const aspect of aspects) {
            const tanV = Math.tan(30 * Math.PI / 360), tanH = tanV * aspect;
            const rot = new THREE.Matrix4();
            for (let deg = 0; deg < 360; deg += 5) {
                const yaw = deg * Math.PI / 180;
                rot.makeRotationFromEuler(new THREE.Euler(WEAPON_PITCH, yaw, 0));
                const d = fitDistance(half, yaw, WEAPON_PITCH, 30, aspect);
                for (const corner of corners) {
                    const p = corner.clone().applyMatrix4(rot);
                    const depth = d - p.z;
                    assert.ok(Math.abs(p.x / (depth * tanH)) <= 1.000001, `${label} ${deg}° @${aspect.toFixed(3)}: seitlich angeschnitten`);
                    assert.ok(Math.abs(p.y / (depth * tanV)) <= 1.000001, `${label} ${deg}° @${aspect.toFixed(3)}: oben/unten angeschnitten`);
                }
            }
        }
    };
    try {
        for (const variant of [0, 1, 2, 3]) {
            setKnifeVariant(variant);
            check(buildPreviewWeapon(KNIFE_INDEX, { hands: true }).group, `Messer ${variant}`);
        }
    } finally {
        setKnifeVariant(0);
    }
    for (let i = 0; i < WEAPON_CONFIGS.length; i++) {
        if (i === KNIFE_INDEX) continue;
        check(buildPreviewWeapon(i, { hands: true }).group, `Waffe ${i}`);
    }
});

test('Vorschau: Zentrierung löst alte Wraps und hält den Körper in der Mitte', () => {
    const parent = new THREE.Group();
    parent.position.set(4, -2, 3);
    const obj = buildPreviewWeapon(KNIFE_INDEX, { hands: true }).group;
    parent.add(obj);
    const wrap = new THREE.Group();
    const half = centerObject(obj, wrap);
    wrap.updateMatrixWorld(true);
    const fit = modelFit(obj);
    assert.equal(obj.parent, wrap, 'Objekt hängt nicht am neuen Wrap');
    assert.ok(fit.center.length() < 1e-6, `Körpermitte liegt bei ${fit.center.toArray().join(', ')}`);
    assert.ok(obj.position.length() === 0, 'obj.position wurde für die Zentrierung benutzt');
    assert.ok(half.x > 0 && half.y > 0 && half.z > 0, 'Fit-Box ist leer');
});

// Die Daumenkuppe muss in der echten Vorschau-Kamera sichtbar sein, nicht nur als Geometrie
// existieren. Geprüft werden die Fälle aus dem README: Messer-Haupthand und die Stützhand (AWP).
// Der Daumen liegt mit seiner Kuppe vor den Fingern (z > 0.025) und darf nicht vom Waffenkörper
// verdeckt werden. Die Deagle-Haupthand umschließt den Griff von der Rückseite; ihre Daumenkuppe
// liegt dort hinter dem Griff und ist kein Sichtbarkeits-Claim (siehe README).
test('Vorschau: Daumenkuppe liegt an Messer und Stützhand vor dem Waffenkörper', () => {
    const aspect = 521.078125 / 380;
    const cases = [
        { index: KNIFE_INDEX, hand: 0, label: 'Messer' },
        { index: 2, hand: 1, label: 'AWP-Stützhand' }
    ];
    for (const { index, hand: handIndex, label } of cases) {
        const group = buildPreviewWeapon(index, { hands: true }).group;
        group.updateMatrixWorld(true);
        const hands = countHands(group)[0].children;
        const hand = hands[handIndex];
        const thumb = padBlobs(hand).find(b => b.z > 0.025);
        assert.ok(thumb, `${label}: Daumenkuppe fehlt`);
        const { center, half } = modelFit(group);
        const camera = new THREE.PerspectiveCamera(30, aspect, 0.05, 60);
        const d = fitDistance(half, Math.PI / 2, WEAPON_PITCH, 30, aspect);
        camera.position.set(0, 0, d);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld(true);
        camera.updateProjectionMatrix();
        const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(WEAPON_PITCH, Math.PI / 2, 0));
        const tipWorld = new THREE.Vector3(thumb.x, thumb.y, thumb.z).applyMatrix4(hand.matrixWorld);
        const tip = tipWorld.clone().sub(center).applyMatrix4(rot);
        const ndc = tip.clone().project(camera);
        assert.ok(Math.abs(ndc.x) < 0.98 && Math.abs(ndc.y) < 0.98, `${label}: Daumenkuppe außerhalb des Bildes (${ndc.x.toFixed(2)}, ${ndc.y.toFixed(2)})`);
        // Die Körper-Meshes liegen noch im Gruppenraum (nicht zentriert/gedreht). Die Kamera wird
        // deshalb für den Okklusionstest in diesen Raum zurückgerechnet: sonst zeigt der Strahl ins
        // Leere und der Test wäre immer grün.
        const origin = camera.position.clone().applyMatrix4(rot.clone().invert()).add(center);
        const dir = tipWorld.clone().sub(origin);
        const dist = dir.length();
        dir.normalize();
        const ray = new THREE.Raycaster(origin, dir, 0.01, dist - 0.001);
        const body = [];
        group.traverse(o => { if (o.isMesh && o.userData.body) body.push(o); });
        assert.equal(ray.intersectObjects(body, false).length, 0, `${label}: Waffe verdeckt die Daumenkuppe`);
    }
});

test('Vorschau: resetPlayerIdle setzt auch Gliedmaßen und Gewehr zurück', () => {
    const mesh = createPlayerMesh('reset-pose');
    const { body, legs, arms, rifle } = mesh.userData.parts;
    legs[0].rotation.x = 0.7; legs[1].rotation.x = -0.7;
    arms[0].rotation.x = 1.5; arms[1].rotation.x = 1.2;
    rifle.position.y = 1.1; body.position.y = 0.3; body.rotation.y = 2;
    resetPlayerIdle(mesh);
    assert.equal(legs[0].rotation.x, 0);
    assert.equal(legs[1].rotation.x, 0);
    assert.ok(Math.abs(arms[0].rotation.x - 0.0) < 1e-6, 'linker Arm bleibt in Laufpose');
    assert.ok(Math.abs(arms[1].rotation.x - 0.0) < 1e-6, 'rechter Arm bleibt in Laufpose');
    assert.ok(Math.abs(rifle.position.y - 0.98) < 1e-6, 'Gewehr bleibt angehoben');
    assert.equal(body.rotation.y, 0);
    assert.equal(body.position.y, 0);
});

test('Vorschau: resetPlayerIdle hält die Figur frontal und still', () => {
    const body = { rotation: { y: Math.PI }, position: { y: 0.3 } };
    const mesh = {
        position: new THREE.Vector3(3, 0, -2),
        userData: {
            yaw: Math.PI, targetYaw: Math.PI, hasNetYaw: true, blend: 1, phase: 1, lastMove: performance.now(),
            parts: { body, legs: [{ rotation: { x: 1 } }, { rotation: { x: -1 } }], arms: [{ rotation: { x: 0 } }, { rotation: { x: 0 } }], rifle: { position: { y: 0.9 } } }
        }
    };
    resetPlayerIdle(mesh);
    updatePlayerAnimations([mesh], 1 / 60);
    assert.equal(mesh.userData.yaw, 0);
    assert.equal(mesh.userData.blend, 0);
    assert.equal(body.rotation.y, 0, 'Figur dreht sich nach dem Zentrieren wieder weg');
    assert.equal(body.position.y, 0);
});

// Die Inventarfaust muss aus einzelnen Fingern bestehen. Die hellen Polster sind getrennte
// Geometrieteile: mindestens vier Fingerspitzen und die Daumenkuppe. Ein alter Blob-Handschuh
// (nur eine Kugel/ein Zylinder) oder eine Hand ohne Daumen fällt hier durch.
test('Vorschau-Faust: vier Fingerspitzen und Daumenkuppe sind getrennt', () => {
    const group = buildWeaponHands(KNIFE_INDEX, true);
    const hands = countHands(group);
    assert.equal(hands.length, 1, 'Messer hat keine Handgruppe');
    const blobs = padBlobs(hands[0].children[0]);
    assert.ok(blobs.length >= 5, `zu wenige Polsterteile: ${blobs.map(b => b.n).join(', ')}`);
    const tips = blobs.filter(b => b.z > 0.004);                    // Kuppen auf der Handvorderseite
    assert.equal(tips.length, 5, 'nicht vier Fingerspitzen plus Daumenkuppe');
    const thumb = tips.filter(b => b.z > 0.025);
    assert.equal(thumb.length, 1, 'Daumenkuppe liegt nicht vor den Fingern');
    const fingers = tips.filter(b => b.z < 0.025).map(b => b.x).sort((a, b) => a - b);
    assert.equal(fingers.length, 4, 'nicht vier getrennte Fingerspitzen');
    for (let i = 1; i < fingers.length; i++) {
        assert.ok(fingers[i] - fingers[i - 1] > 0.01, `Fingerspitzen liegen zu dicht: ${fingers.map(x => x.toFixed(3)).join(', ')}`);
    }
});

// ---------- Third-Person: behandschuhte Hände am Spielermodell ----------

// Alle Hände einer Spielerfigur. Die Markierung unterscheidet sie von den Waffen-Händen
// (userData.hands), die aus der Waffensilhouette herausgerechnet werden.
const playerHands = (mesh) => {
    const hands = [];
    mesh.traverse(o => { if (o.userData && o.userData.playerHand) hands.push(o); });
    return hands;
};

// Die alte Figur hatte an jedem Arm eine dunkle 0.15-Box als Hand. Jetzt muss an beiden Armen
// eine Faust aus hands.js mit Lederhandschuh, Polstern und Fingern hängen — in der Farbe der
// Spieler-Palette, nicht in der Rüstungsfarbe des Skins.
test('Spielermodell: beide Arme enden in einer behandschuhten Faust', () => {
    const mesh = createPlayerMesh('hands-player');
    mesh.updateMatrixWorld(true);
    const hands = playerHands(mesh);
    assert.equal(hands.length, 2, 'Figur hat nicht zwei Hände');
    const { arms } = mesh.userData.parts;
    assert.deepEqual(hands.map(h => h.parent.parent), arms, 'Hände hängen nicht an den beiden Armen');
    const gloveColors = new Set([PLAYER_PALETTE.glove, PLAYER_PALETTE.gloveL, PLAYER_PALETTE.pad, PLAYER_PALETTE.palm, PLAYER_PALETTE.cuff]);
    for (const [i, hand] of hands.entries()) {
        assert.equal(hand.userData.playerHand, true);
        assert.equal(hand.userData.hands, undefined, `Hand ${i} trägt die Waffen-Markierung`);
        let meshes = 0;
        hand.traverse(o => {
            if (!o.isMesh) return;
            meshes++;
            assert.equal(o.userData.body, false, `Hand ${i}: Hand-Mesh zählt als Körper`);
            assert.equal(o.material.vertexColors, true, `Hand ${i}: Handschuh ohne Vertex-Schattierung`);
            assert.ok(gloveColors.has(o.material.color.getHex()), `Hand ${i}: Mesh ohne Handschuhfarbe (#${o.material.color.getHex().toString(16)})`);
        });
        // Keine einzelne Box mehr: Handrücken, Handfläche, Finger und Polster sind eigene Meshes.
        assert.ok(meshes >= 4, `Hand ${i}: nur ${meshes} Handschuh-Meshes`);
        const b = new THREE.Box3().setFromObject(hand);
        const size = b.getSize(new THREE.Vector3());
        assert.ok(size.x > 0.1 && size.y > 0.1 && size.z > 0.08, `Hand ${i} ist zu klein (${size.toArray().map(n => n.toFixed(3)).join(', ')})`);
        assert.ok(size.x < 0.25 && size.y < 0.25 && size.z < 0.25, `Hand ${i} ist zu groß (${size.toArray().map(n => n.toFixed(3)).join(', ')})`);
        // Die Faust muss am Unterarm-Ende sitzen, nicht daneben schweben: der Endpunkt des
        // Unterarms (lokal y = -0.64) liegt höchstens 3 cm von der Handbox entfernt, die Handmitte
        // höchstens 8 cm. Die Box allein ist zu großzügig, weil die gedrehte Faust ihre AABB
        // aufbläht — eine 10 cm seitlich versetzte Hand fiele sonst noch durch.
        const joint = hand.parent;
        const armEnd = joint.localToWorld((joint.userData.handAnchor ?? new THREE.Vector3(0, -0.64, 0)).clone());
        const nearest = armEnd.clone().clamp(b.min, b.max);
        assert.ok(nearest.distanceTo(armEnd) < 0.03, `Hand ${i} sitzt nicht am Unterarm-Ende (Abstand ${nearest.distanceTo(armEnd).toFixed(3)} m)`);
        const handCenter = hand.getWorldPosition(new THREE.Vector3());
        assert.ok(handCenter.distanceTo(armEnd) < 0.08, `Hand ${i} schwebt am Armende (Abstand ${handCenter.distanceTo(armEnd).toFixed(3)} m)`);
    }
});

// Die Fäuste müssen an ihren eigenen Griffpunkten sitzen: rechte Hand am Pistolengriff, linke
// am Handschutz. Ein Test gegen das ganze Gewehr-AABB würde ein Vorbeigreifen nicht bemerken.
test('Spielermodell: die Fäuste sitzen am Griff und am Handschutz', () => {
    const mesh = createPlayerMesh('hands-grip');
    mesh.updateMatrixWorld(true);
    const rifle = mesh.userData.parts.rifle;
    const hands = playerHands(mesh);
    const boxes = hands.map(h => new THREE.Box3().setFromObject(h));
    const centers = boxes.map(b => b.getCenter(new THREE.Vector3()));
    const left = centers[0].x < centers[1].x ? 0 : 1;
    const right = 1 - left;
    const anchorBox = (obj, sx, sy, sz) => {
        const c = obj.getWorldPosition(new THREE.Vector3());
        const half = new THREE.Vector3(sx / 2, sy / 2, sz / 2);
        return new THREE.Box3(c.clone().sub(half), c.clone().add(half));
    };
    const gripBox = anchorBox(rifle.userData.gripAnchor, 0.10, 0.10, 0.10);
    const supportBox = anchorBox(rifle.userData.supportAnchor, 0.15, 0.10, 0.28);
    assert.ok(boxes[right].intersectsBox(gripBox), 'rechte Hand sitzt nicht am Pistolengriff');
    assert.ok(boxes[left].intersectsBox(supportBox), 'linke Hand sitzt nicht am Handschutz');
    // Der Handmittelpunkt muss am Griffpunkt liegen, nicht nur irgendwo die Prüfbox berühren.
    const gripAnchor = rifle.userData.gripAnchor.getWorldPosition(new THREE.Vector3());
    assert.ok(centers[right].distanceTo(gripAnchor) < 0.08, 'rechte Hand liegt neben dem Pistolengriff');
    // Beim Pistolengriff müssen Daumen und Zeigefinger oben liegen, das Handgelenk unten.
    const thumb = hands[right].getObjectByName('thumbTip').getWorldPosition(new THREE.Vector3());
    const index = hands[right].getObjectByName('indexTip').getWorldPosition(new THREE.Vector3());
    assert.ok(thumb.y > gripAnchor.y + 0.01, 'rechter Daumen sitzt unter dem Pistolengriff');
    assert.ok(index.y > gripAnchor.y + 0.01, 'rechter Zeigefinger sitzt unter dem Pistolengriff');
    const supportAnchor = rifle.userData.supportAnchor.getWorldPosition(new THREE.Vector3());
    assert.ok(boxes[left].containsPoint(supportAnchor), 'linke Hand umschließt den Handschutz nicht');
    assert.ok(centers[left].distanceTo(supportAnchor) < 0.09, 'linke Hand liegt neben dem Handschutz');
    assert.ok(centers[left].distanceTo(centers[right]) > 0.08, 'Hände halten das Gewehr am selben Punkt');
    assert.ok(centers[left].x < 0 && centers[right].x > 0, 'beide Hände sitzen auf derselben Gewehrseite');
});

// Die vier Modelle teilen die Arm-IK. Ein neuer Kopf, Rucksack oder Schulterpanzer darf die
// Fäuste nicht vom Griff wegschieben.
test('Spielermodell: alle vier Modelle halten das Gewehr mit beiden Händen', () => {
    for (let v = 0; v < 4; v++) {
        const mesh = createPlayerMesh('grip-model-' + v, 0, v);
        mesh.updateMatrixWorld(true);
        const hands = playerHands(mesh);
        assert.equal(hands.length, 2, `Modell ${v}: falsche Handzahl`);
        const rifle = mesh.userData.parts.rifle;
        const boxes = hands.map(h => new THREE.Box3().setFromObject(h));
        const centers = boxes.map(b => b.getCenter(new THREE.Vector3()));
        const left = centers[0].x < centers[1].x ? 0 : 1;
        const right = 1 - left;
        const anchorBox = (obj, sx, sy, sz) => {
            const c = obj.getWorldPosition(new THREE.Vector3());
            const half = new THREE.Vector3(sx / 2, sy / 2, sz / 2);
            return new THREE.Box3(c.clone().sub(half), c.clone().add(half));
        };
        assert.ok(boxes[right].intersectsBox(anchorBox(rifle.userData.gripAnchor, 0.10, 0.10, 0.10)), `Modell ${v}: rechte Hand verliert den Griff`);
        assert.ok(boxes[left].intersectsBox(anchorBox(rifle.userData.supportAnchor, 0.15, 0.10, 0.28)), `Modell ${v}: linke Hand verliert den Handschutz`);
        const grip = rifle.userData.gripAnchor.getWorldPosition(new THREE.Vector3());
        const support = rifle.userData.supportAnchor.getWorldPosition(new THREE.Vector3());
        assert.ok(centers[right].distanceTo(grip) < 0.08, `Modell ${v}: rechte Hand liegt neben dem Griff`);
        assert.ok(centers[left].distanceTo(support) < 0.09, `Modell ${v}: linke Hand liegt neben dem Handschutz`);
        disposePlayerMesh(mesh);
    }
});

// Die Hände hängen an den Armpivots und machen deren Wippe mit; die Lauf-Animation darf sie
// weder abhängen noch verschieben.
test('Spielermodell: Hände wippen mit den Armen der Lauf-Animation', () => {
    const mesh = createPlayerMesh('hands-anim');
    const hand = playerHands(mesh)[1];
    const arm = hand.parent;
    mesh.userData.blend = 1;
    mesh.userData.phase = 0.4;
    mesh.userData.lx = 0;
    mesh.userData.lz = 0;
    mesh.position.set(0.5, 0, 0);                       // Positionssprung => "läuft"
    mesh.updateMatrixWorld(true);
    const before = hand.getWorldPosition(new THREE.Vector3());
    updatePlayerAnimations([mesh], 1 / 60);
    mesh.updateMatrixWorld(true);
    const after = hand.getWorldPosition(new THREE.Vector3());
    assert.equal(hand.parent, arm, 'Hand wurde von ihrem Arm gelöst');
    assert.ok(before.distanceTo(after) > 1e-4, 'Hand macht die Arm-Wippe nicht mit');
    assert.equal(playerHands(mesh).length, 2, 'Animation hat Hände verloren oder verdoppelt');
});

// Die Fäuste müssen auch während der Idle- und Laufanimation am Gewehr bleiben — ein statischer
// AABB-Test allein deckt die unabhängige Gewehrtwippe nicht ab.
test('Spielermodell: Fäuste bleiben in Idle und Lauf am Gewehr', () => {
    const mesh = createPlayerMesh('grip-anim');
    const hands = playerHands(mesh);
    const rifle = mesh.userData.parts.rifle;
    const anchorBox = (obj, sx, sy, sz) => {
        const c = obj.getWorldPosition(new THREE.Vector3());
        const half = new THREE.Vector3(sx / 2, sy / 2, sz / 2);
        return new THREE.Box3(c.clone().sub(half), c.clone().add(half));
    };
    const check = (label) => {
        mesh.updateMatrixWorld(true);
        const boxes = hands.map(h => new THREE.Box3().setFromObject(h));
        const centers = boxes.map(b => b.getCenter(new THREE.Vector3()));
        const left = centers[0].x < centers[1].x ? 0 : 1;
        const right = 1 - left;
        assert.ok(boxes[right].intersectsBox(anchorBox(rifle.userData.gripAnchor, 0.10, 0.10, 0.10)), `${label}: rechte Hand verliert den Griff`);
        assert.ok(boxes[left].intersectsBox(anchorBox(rifle.userData.supportAnchor, 0.15, 0.10, 0.28)), `${label}: linke Hand verliert den Handschutz`);
        assert.ok(centers[left].distanceTo(centers[right]) > 0.08, `${label}: Hände rutschen zusammen`);
    };
    for (let i = 0; i < 180; i++) { updatePlayerAnimations([mesh], 1 / 60); check('Idle'); }
    mesh.userData.lastMove = performance.now();
    for (let i = 0; i < 180; i++) {
        mesh.userData.blend = 1;
        updatePlayerAnimations([mesh], 1 / 60);
        check('Lauf');
    }
});

// ---------- Spielermodell: Aussehen der Figur ----------

// Der alte Soldat war eine Sammlung von Quadern mit eckigem Kopf. Die Figur soll jetzt einen
// gerundeten Helm, runde Schultern und Ellbogen-/Knieschoner haben — nicht nur andere Farben.
test('Spielermodell: runder Helm und runde Schutzpolster statt reiner Boxen', () => {
    const mesh = createPlayerMesh('look-shape');
    mesh.updateMatrixWorld(true);
    const spheres = [], cylinders = [];
    mesh.traverse(o => {
        if (!o.isMesh) return;
        if (o.geometry.type === 'SphereGeometry') spheres.push(o);
        if (o.geometry.type === 'CylinderGeometry') cylinders.push(o);
    });
    const radius = (o) => o.geometry.parameters.radius * Math.max(o.scale.x, o.scale.y, o.scale.z);
    const helmet = spheres.find(o => o.getWorldPosition(new THREE.Vector3()).y > 1.45 && radius(o) > 0.18);
    assert.ok(helmet, 'Helmkalotte fehlt');
    assert.ok(radius(helmet) >= 0.19, `Helm ist zu klein (${radius(helmet).toFixed(3)})`);
    // Helm + zwei Schultern + zwei Ellbogen + zwei Knie + Antennenspitze
    assert.ok(spheres.length >= 7, `zu wenige gerundete Teile (${spheres.length})`);
    assert.ok(cylinders.length >= 10, `zu wenige runde Gliedmaßen (${cylinders.length})`);
});

// Weste, Magazintaschen, Gürtelschloss und der leuchtende Visierschlitz machen die Figur aus
// der Entfernung lesbar; das Visier und die Streifen müssen die Akzentfarbe des Spielers tragen.
test('Spielermodell: Ausrüstung und leuchtende Akzente sind vorhanden', () => {
    const mesh = createPlayerMesh('look-gear');
    mesh.updateMatrixWorld(true);
    let accentMeshes = 0, visor = false, buckle = false, shoulderStripes = 0;
    mesh.traverse(o => {
        if (!o.isMesh || !o.userData.accent) return;
        accentMeshes++;
        const p = o.getWorldPosition(new THREE.Vector3());
        if (p.y > 1.48 && p.z < -0.24) visor = true;                   // Visierschlitz
        if (p.y < 0.6 && p.z < -0.19) buckle = true;                   // Gürtelschloss
        if (p.y > 1.1 && Math.abs(p.x) > 0.34) shoulderStripes++;      // Neonstreifen auf den Schultern
    });
    assert.ok(accentMeshes >= 5, `zu wenige Akzentteile (${accentMeshes})`);
    assert.ok(visor, 'leuchtendes Visier fehlt');
    assert.ok(buckle, 'Gürtelschloss fehlt');
    assert.ok(shoulderStripes >= 2, `Schulterstreifen fehlen (${shoulderStripes})`);
    // Gebatchte Rüstung: nicht die Zahl der Meshes, sondern die Ausrüstungsgeometrie zählt.
    let triangles = 0;
    mesh.traverse(o => { if (o.isMesh && o.geometry.attributes.position) triangles += o.geometry.attributes.position.count / 3; });
    assert.ok(triangles >= 4000, `zu wenig Ausrüstungsgeometrie (${Math.round(triangles)} Dreiecke)`);
});

// Die Figur darf durch die neuen Teile nicht größer oder breiter werden (Kamera-Fit, Nametag und
// die Kollision im Spiel hängen an den bisherigen Maßen).
test('Spielermodell: Proportionen und Bodenkontakt bleiben erhalten', () => {
    for (let v = 0; v < 4; v++) {
        const mesh = createPlayerMesh('look-size-' + v, 0, v);
        mesh.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(mesh);
        assert.ok(Math.abs(box.min.y + 0.5) < 0.02, `Modell ${v}: Füße nicht am Gruppen-Boden (${box.min.y.toFixed(3)})`);
        assert.ok(box.max.y <= 1.95, `Modell ${v}: Figur zu hoch (${box.max.y.toFixed(3)})`);
        assert.ok(box.max.x - box.min.x < 1.3, `Modell ${v}: Figur zu breit (${(box.max.x - box.min.x).toFixed(3)})`);
        let helmetY = null;
        mesh.traverse(o => {
            if (!o.isMesh || o.geometry.type !== 'SphereGeometry') return;
            if (o.geometry.parameters.radius < 0.18) return;
            helmetY = o.getWorldPosition(new THREE.Vector3()).y;
        });
        assert.ok(helmetY !== null && Math.abs(helmetY - 1.55) < 0.06, `Modell ${v}: Kopfhöhe verschoben (${helmetY})`);
        disposePlayerMesh(mesh);
    }
});

// Die runden Silhouette-Teile (Helm, Polster, Gliedmaßen) kommen aus den geteilten Caches; nur
// die gebatchte Rüstung ist pro Figur eigen und wird beim Entfernen wieder freigegeben.
test('Spielermodell: Rüstungsteile teilen Geometrie zwischen Figuren', () => {
    const geos = (m) => {
        const s = new Set();
        m.traverse(o => { if (o.isMesh && o.geometry.type !== 'BufferGeometry') s.add(o.geometry); });
        return s;
    };
    const a = geos(createPlayerMesh('share-a')), b = geos(createPlayerMesh('share-b'));
    let shared = 0;
    for (const g of a) if (b.has(g)) shared++;
    assert.ok(a.size >= 10, `zu wenige einzelne Rüstungsgeometrien (${a.size})`);
    assert.equal(shared, a.size, `nur ${shared} von ${a.size} Rüstungsgeometrien werden geteilt`);
});

// Die Rüstung ist je Material gebatcht: eine Figur bleibt bei ~70 Draw-Objekten, damit viele
// Bots die Bildrate nicht auffressen (vorher: 103, alte Boxenfigur: 55). Das detailliertere
// Modell bündelt dafür auch Innenfugen, Ohrmuscheln, Schlafrollen und das Zielfernrohr.
test('Spielermodell: Rüstung ist gebatcht (Draw-Objekte pro Figur)', () => {
    for (let v = 0; v < 4; v++) {
        const mesh = createPlayerMesh('batch-' + v, 0, v);
        let draw = 0;
        mesh.traverse(o => { if ((o.isMesh || o.isLineSegments) && o.visible !== false) draw++; });
        assert.ok(draw <= 73, `Modell ${v}: zu viele Draw-Objekte pro Figur (${draw})`);
        disposePlayerMesh(mesh);
    }
});

// Ein Batch muss alle Vertex-Attribute behalten: ohne UV wurde aus Muster-Skins eine Fläche
// in einer einzigen Farbe; ohne Farben verliert die Rüstung ihre gebackene Helligkeit.
test('Spielermodell: gebatchte Rüstung behält Position, Normale, Farbe und UV', () => {
    const mesh = createPlayerMesh('batch-attrs');
    let checked = 0;
    mesh.traverse(o => {
        if (!o.isMesh || !o.geometry.userData || !o.geometry.userData.merged) return;
        checked++;
        const g = o.geometry, n = g.attributes.position.count;
        assert.ok(n > 0, 'leerer Batch');
        for (const name of ['normal', 'color', 'uv']) {
            assert.ok(g.attributes[name], `Attribut ${name} fehlt im Batch`);
            assert.equal(g.attributes[name].count, n, `Attribut ${name} hat eine andere Vertexzahl`);
        }
        for (const name of ['position', 'normal', 'color', 'uv']) {
            const arr = g.attributes[name].array;
            for (let i = 0; i < Math.min(arr.length, 24); i++) assert.ok(Number.isFinite(arr[i]), `${name} enthält ungültige Werte`);
        }
    });
    assert.ok(checked >= 5, `zu wenige gebatchte Meshes (${checked})`);
});

// Pro Figur gebatchte Geometrien dürfen beim Skinwechsel/Disconnect nicht im Speicher bleiben;
// die geteilten Hand- und Rundteil-Geometrien gehören weiterhin dem Cache.
test('Spielermodell: Entfernen gibt nur die eigenen Batch-Geometrien frei', () => {
    const mesh = createPlayerMesh('dispose-check');
    const merged = [];
    mesh.traverse(o => { if (o.geometry && o.geometry.userData && o.geometry.userData.merged) merged.push(o.geometry); });
    assert.ok(merged.length >= 10, `zu wenige Batch-Geometrien (${merged.length})`);
    let mergedDisposed = 0;
    for (const g of merged) g.addEventListener('dispose', () => mergedDisposed++);
    const handGeos = new Set();
    mesh.traverse(o => { if (o.userData && o.userData.playerHand) o.traverse(h => { if (h.isMesh) handGeos.add(h.geometry); }); });
    let handDisposed = 0;
    for (const g of handGeos) g.addEventListener('dispose', () => handDisposed++);
    disposePlayerMesh(mesh);
    assert.equal(mergedDisposed, merged.length, `${mergedDisposed} von ${merged.length} Batch-Geometrien freigegeben`);
    assert.equal(handDisposed, 0, 'geteilte Hand-Geometrien wurden freigegeben');
});

// Die dünnen Antennen sind reine Optik und dürfen nicht als Headshot-Ziel dienen.
test('Spielermodell: Antennen sind nicht trefferbar', () => {
    const mesh = createPlayerMesh('antenna');
    mesh.updateMatrixWorld(true);
    const thin = [];
    mesh.traverse(o => {
        if (!o.isMesh) return;
        const veryThin = o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop < 0.01;
        if (veryThin || o.getWorldPosition(new THREE.Vector3()).y > 1.78) thin.push(o);
    });
    assert.ok(thin.length >= 3, `Antennen nicht gefunden (${thin.length})`);  // Helm-, Funkantenne, Spitze
    for (const o of thin) assert.notEqual(o.raycast, THREE.Mesh.prototype.raycast, 'Antenne nimmt an der Trefferprüfung teil');
});

// Die Charakter-Skins dürfen sich nicht nur in der Textur unterscheiden: vier Modelle verändern
// Kopfbedeckung, Rücken, Brust, Beine und Schultern. Jeder Skin wählt sein Modell explizit.
test('Spielermodell: vier Charakter-Modelle sind klar verschieden', () => {
    const meshes = [0, 1, 2, 3].map(v => createPlayerMesh('model-' + v, 0, v));
    const [A, B, C, D] = meshes.map(m => new THREE.Box3().setFromObject(m));
    assert.ok(A.max.y > B.max.y + 0.08, 'Späher hat noch die Helmantenne');
    assert.ok(A.max.y > C.max.y + 0.08, 'Schwer hat noch die Helmantenne');
    assert.ok(A.max.y > D.max.y + 0.08, 'Phantom hat noch die Helmantenne');
    assert.ok(A.max.z > B.max.z + 0.05, 'Späher trägt noch einen Rucksack');
    assert.ok(C.max.z > A.max.z + 0.02, 'Schwer hat keinen größeren Rucksack');
    assert.ok(C.max.x - C.min.x > A.max.x - A.min.x + 0.03, 'Schwer hat keine breiteren Schultern');
    assert.ok(D.max.z < A.max.z - 0.05, 'Phantom trägt noch den Sturm-Rucksack');
    meshes.forEach((m, v) => assert.equal(m.userData.parts.body.userData.model, v, `Modell ${v} ist nicht markiert`));
    const chars = SKINS.filter(s => s.target === 'char' && !s.statTrak);
    assert.equal(chars.length, 12);
    assert.ok(chars.every(s => Number.isInteger(s.model) && s.model >= 0 && s.model <= 3), 'Charakter-Skin ohne Modell');
    assert.deepEqual([0, 1, 2, 3].map(m => chars.filter(s => s.model === m).length), [3, 3, 3, 3], 'Modelle sind nicht gleichmäßig verteilt');
    const modelOf = (name) => chars.find(s => s.name === name).model;
    assert.equal(modelOf('Phantom Armor'), 3, 'Phantom Armor trägt nicht das Phantom-Modell');
    assert.equal(modelOf('Asiimov Armor'), 0, 'Asiimov Armor trägt nicht das Sturm-Modell');
    assert.equal(modelOf('Golden Armor'), 2, 'Golden Armor trägt nicht das schwere Modell');
    meshes.forEach(disposePlayerMesh);
});

// Für Kopftreffer zählt eine gemeinsame, unsichtbare Kugel. Helm, Kappe und Kapuze dürfen die
// Kopftrefferfläche nicht vergrößern, sonst wären Schwer und Phantom leichtere Headshot-Ziele.
test('Spielermodell: alle Modelle teilen dieselbe Kopftrefferfläche', () => {
    let sharedGeo = null;
    for (let v = 0; v < 4; v++) {
        const mesh = createPlayerMesh('head-hit-' + v, 0, v);
        mesh.updateMatrixWorld(true);
        const proxy = mesh.userData.parts.headProxy;
        assert.ok(proxy, `Modell ${v}: Kopf-Trefferkugel fehlt`);
        assert.equal(proxy.visible, false, `Modell ${v}: Kopf-Trefferkugel ist sichtbar`);
        assert.ok(Math.abs(proxy.geometry.parameters.radius - HEAD_HIT_RADIUS) < 1e-6, `Modell ${v}: falscher Kopftreffer-Radius`);
        const center = proxy.getWorldPosition(new THREE.Vector3());
        assert.ok(Math.abs(center.x - HEAD_HIT_CENTER.x) < 0.001 && Math.abs(center.y - HEAD_HIT_CENTER.y) < 0.001 && Math.abs(center.z - HEAD_HIT_CENTER.z) < 0.001, `Modell ${v}: Kopftreffer-Kugel sitzt falsch`);
        if (v === 0) sharedGeo = proxy.geometry;
        else assert.equal(proxy.geometry, sharedGeo, `Modell ${v}: teilt die Kopftreffer-Kugel nicht`);
        disposePlayerMesh(mesh);
    }
});

// Die Regel muss auch bei begrenzter Waffenreichweite funktionieren: die Kugel liegt hinter der
// sichtbaren Helmfläche. Ein echter Randtreffer auf dem Helm darf kein Kopftreffer sein.
test('Spielermodell: Kopftreffer-Regel nutzt die gemeinsame Kugel', () => {
    const mesh = createPlayerMesh('head-rule');
    mesh.updateMatrixWorld(true);
    const proxy = mesh.userData.parts.headProxy;
    const center = proxy.getWorldPosition(new THREE.Vector3());
    const ray = new THREE.Raycaster();
    const dir = new THREE.Vector3(0, 0, 1);
    const from = (x) => new THREE.Vector3(center.x + x, center.y, center.z - 3);

    // Nur 2,9 m Reichweite: der Helm wird getroffen, die Kugelmitte liegt bei 3,0 m.
    ray.set(from(0), dir);
    ray.far = 2.9;
    assert.ok(ray.intersectObject(mesh, true).length > 0, 'Helm liegt nicht in der Testreichweite');
    assert.equal(playerHitPart(ray, mesh, center), 'head', 'Kopftreffer in der Mitte zählt nicht');
    assert.equal(ray.far, 2.9, 'Reichweite wurde nach der Kopfprüfung nicht wiederhergestellt');

    // x = 0,192: der sichtbare Sturm-Helm wird getroffen, die gemeinsame Kugel (0,19) nicht.
    const edgeX = 0.192;
    ray.set(from(edgeX), dir);
    ray.far = Infinity;
    assert.ok(ray.intersectObject(mesh, true).length > 0, 'Helmrand wird nicht getroffen');
    const edge = new THREE.Vector3(center.x + edgeX, center.y, 0);
    assert.equal(playerHitPart(ray, mesh, edge), 'chest', 'Helmrand zählt als Kopftreffer');

    // Alte Figuren ohne Proxy: die Höhe entscheidet.
    assert.equal(playerHitPart(ray, new THREE.Group(), center), 'head', 'Fallback ohne Proxy ist falsch');
    assert.equal(playerHitPart(ray, mesh, new THREE.Vector3(0, 0.9, 0)), 'stomach', 'Bauchzone ist falsch');
    disposePlayerMesh(mesh);
});

// Ein Skinwechsel baut den ganzen Körper neu. Das muss auch das Modell wechseln und die Hände
// wieder an die Griffpunkte setzen.
test('Spielermodell: applySkin wechselt das Modell mit', () => {
    const fakeId = SKINS.length;
    SKINS.push({ id: fakeId, name: 'Test-Modell', target: 'char', rarity: 'm', pattern: null, colors: [], accent: 0x00f0ff, dark: 0x111118, armor: 0x23232e, mid: 0x2f2f3d, model: 2 });
    try {
        const mesh = createPlayerMesh('apply-model', 0, 0);
        assert.equal(mesh.userData.parts.body.userData.model, 0);
        applySkin(mesh, fakeId);
        assert.equal(mesh.userData.skinId, fakeId);
        assert.equal(mesh.userData.parts.body.userData.model, 2, 'applySkin hat das Modell nicht gewechselt');
        const hands = playerHands(mesh);
        assert.equal(hands.length, 2, 'applySkin hat eine Hand verloren');
        const grip = mesh.userData.parts.rifle.userData.gripAnchor.getWorldPosition(new THREE.Vector3());
        const right = hands.find(h => h.getWorldPosition(new THREE.Vector3()).x > 0);
        const center = new THREE.Box3().setFromObject(right).getCenter(new THREE.Vector3());
        assert.ok(center.distanceTo(grip) < 0.08, 'rechte Hand nach dem Modellwechsel nicht am Griff');
        disposePlayerMesh(mesh);
    } finally {
        SKINS.pop();
    }
});

// Dieselbe Faust wird für jede Figur geklont: Geometrie und Material sind geteilt, damit viele
// Spieler und Bots nicht jeweils eigene Handschuh-Geometrien mitbringen.
test('Spielermodell: Hände teilen Geometrie und Material zwischen Figuren', () => {
    const a = playerHands(createPlayerMesh('hands-a'))[0];
    const b = playerHands(createPlayerMesh('hands-b'))[0];
    const meshesOf = (hand) => { const out = []; hand.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
    const ma = meshesOf(a), mb = meshesOf(b);
    assert.equal(ma.length, mb.length, 'Hände haben unterschiedlich viele Meshes');
    for (let i = 0; i < ma.length; i++) {
        assert.equal(ma[i].geometry, mb[i].geometry, 'Hand-Geometrie wird nicht geteilt');
        assert.equal(ma[i].material, mb[i].material, 'Hand-Material wird nicht geteilt');
    }
});

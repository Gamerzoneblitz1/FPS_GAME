import { weaponSkinMaterial, shadeForColor, scrollSkinTextures } from './skintex.js';

// weapon.js — Waffen mit detaillierten Viewmodels. Jede Waffe nutzt dieselbe Klasse, die Unterschiede
// (Werte, Optik, Tracer-Farbe, Rückstoß) stehen in WEAPON_CONFIGS unten.
// Rückstoß/Nachladen laufen jetzt über update(delta) statt setTimeout -> flüssig und ohne "Drift",
// wenn man mitten im Rückstoß die Waffe wechselt. WeaponManager.update(delta) pro Frame aufrufen!

// ---------- Skin-UVs ----------
// Die eingebauten UVs der Boxen/Zylinder gehen pro Fläche von 0 bis 1 - ein Muster würde auf langen dünnen Teilen
// (Lauf) extrem gestreckt. Stattdessen projizieren wir jede Fläche entlang ihrer Hauptachse in Metern (Waffenraum).
// Dadurch ist das Muster überall gleich groß und läuft von Gehäuse zu Lauf durchgehend weiter.
const _m4 = new THREE.Matrix4();
const _n3 = new THREE.Matrix3();
const _pv = new THREE.Vector3();
const _nv = new THREE.Vector3();
function projectSkinUVs(mesh) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    if (!pos || !nor) return;
    mesh.updateMatrix();
    _m4.copy(mesh.matrix);
    _n3.getNormalMatrix(_m4);
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
        _pv.fromBufferAttribute(pos, i).applyMatrix4(_m4);
        _nv.fromBufferAttribute(nor, i).applyMatrix3(_n3);
        const ax = Math.abs(_nv.x), ay = Math.abs(_nv.y), az = Math.abs(_nv.z);
        let u, v;
        if (ax >= ay && ax >= az) { u = _pv.z; v = _pv.y; }       // Seitenflächen
        else if (ay >= az) { u = _pv.x; v = _pv.z; }               // Ober-/Unterseiten
        else { u = _pv.x; v = _pv.y; }                             // Vorder-/Rückseiten
        uv[i * 2] = u; uv[i * 2 + 1] = v;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------- Mesh-Helfer ----------
const matCache = new Map();
function mat(color) {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color }));
    return matCache.get(color);
}
const edgeMatCache = new Map();
function edgeMat(color) {
    if (!edgeMatCache.has(color)) edgeMatCache.set(color, new THREE.LineBasicMaterial({ color }));
    return edgeMatCache.get(color);
}

// Box mit optionaler Rotation und hellerer Kantenlinie (gibt den ungelitteten Flächen Tiefe)
function box(g, w, h, d, color, x, y, z, { rx = 0, ry = 0, rz = 0, edge = 0x4a4a5e } = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;        // bekommt beim Skin das Muster
    m.userData.baseColor = color;  // Originalfarbe -> bestimmt, wie hell das Muster an diesem Teil erscheint
    if (edge !== null) {
        m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), edgeMat(edge)));
    }
    g.add(m);
    return m;
}

// Zylinder; axis 'z' = entlang des Laufs, 'x' = quer, 'y' = senkrecht
function cyl(g, r, len, color, x, y, z, axis = 'z', { r2 = r, seg = 14 } = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, len, seg), mat(color));
    m.userData.body = true;
    m.userData.baseColor = color;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    else if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    g.add(m);
    return m;
}

// Ring (Torus), z. B. Fingerloch am Messer, Ringe am Dämpfer
function torus(g, R, r, color, x, y, z, { rx = 0, ry = 0, rz = 0, seg = 16 } = {}) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 8, seg), mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    g.add(m);
    return m;
}
// n gleiche Teile in einer Reihe (Rillen, Schlitze, Zähne): fn(i) gibt die Position, step = Abstand
function row(n, fn) { for (let i = 0; i < n; i++) fn(i); }

// Leuchtstreifen (Neon-Akzent, ungelittet)
// Eigenes Material + Markierung, damit Skins die Akzentfarbe später umfärben können
function markAccent(mesh, color) {
    mesh.material = new THREE.MeshBasicMaterial({ color });
    mesh.userData.accent = color;
    mesh.userData.body = false; // Leuchtteile bleiben Leuchtteile (Akzentfarbe), kein Muster
    return mesh;
}
function neon(g, w, h, d, color, x, y, z) {
    return markAccent(box(g, w, h, d, color, x, y, z, { edge: null }), color);
}

// Alle Modellfunktionen geben die Mündungsposition [x,y,z] zurück (für Mündungsfeuer + Tracer-Start).

function buildAK47Model(g) {
    const STEEL = 0x34373c, DARK = 0x16171b, MID = 0x4a4e54;
    const WOOD = 0x6b3d1f, WOOD_L = 0x8a5229, WOOD_D = 0x43230f;
    const AMBER = 0xffa53a;

    // Gehäuse mit Staubschutzdeckel (AK-47: kantig, oben gerundet)
    box(g, 0.084, 0.105, 0.36, STEEL, 0, 0.025, -0.03);
    box(g, 0.074, 0.03, 0.35, MID, 0, 0.09, -0.03);
    row(5, (i) => box(g, 0.076, 0.006, 0.026, DARK, 0, 0.108, -0.17 + i * 0.055, { edge: null })); // Deckelrippen
    box(g, 0.012, 0.012, 0.06, MID, 0.05, 0.075, 0.12);                                          // Spannhebel
    box(g, 0.008, 0.02, 0.13, MID, -0.047, 0.055, 0.02);                                         // Sicherungsflügel

    // Holzschaft mit Wangenauflage + Schaftkappe
    box(g, 0.058, 0.105, 0.27, WOOD, 0, 0.005, 0.245, { rx: -0.06 });
    box(g, 0.045, 0.035, 0.18, WOOD_L, 0, 0.075, 0.22, { rx: -0.03 });
    box(g, 0.062, 0.14, 0.035, DARK, 0, 0.005, 0.39);
    row(4, (i) => box(g, 0.004, 0.005, 0.20, WOOD_D, 0.031, 0.035 + i * 0.018, 0.245, { edge: null })); // Maserung

    // Pistolengriff
    box(g, 0.052, 0.155, 0.07, WOOD, 0, -0.08, 0.1, { rx: 0.28 });
    row(4, (i) => box(g, 0.054, 0.005, 0.066, WOOD_D, 0, -0.045 - i * 0.026, 0.075 + i * 0.008, { rx: 0.28, edge: null }));

    // Holz-Handschutz unten + Gasrohr-Abdeckung oben
    box(g, 0.072, 0.07, 0.20, WOOD, 0, 0.025, -0.33);
    box(g, 0.076, 0.078, 0.03, MID, 0, 0.025, -0.225); // Retainer schließt die Lücke zum Gehäuse
    box(g, 0.05, 0.045, 0.16, WOOD_L, 0, 0.082, -0.34);
    row(3, (i) => box(g, 0.004, 0.005, 0.14, WOOD_D, 0.036, 0.012 + i * 0.018, -0.33, { edge: null }));

    // Lauf, Gasblock, Gasrohr, Kornträger
    cyl(g, 0.014, 0.27, DARK, 0, 0.052, -0.54);
    box(g, 0.032, 0.06, 0.05, MID, 0, 0.085, -0.47);
    cyl(g, 0.008, 0.2, MID, 0, 0.103, -0.40);
    box(g, 0.028, 0.04, 0.034, MID, 0, 0.058, -0.60);          // Kornfuß auf dem Lauf
    box(g, 0.024, 0.06, 0.03, DARK, 0, 0.105, -0.60);          // Kornträger
    box(g, 0.008, 0.035, 0.008, DARK, 0, 0.145, -0.60, { edge: null });
    neon(g, 0.009, 0.009, 0.006, AMBER, 0, 0.148, -0.606);

    // Kimme + Abzugsbügel + goldener Abzug
    box(g, 0.05, 0.016, 0.03, DARK, 0, 0.118, -0.01);
    box(g, 0.022, 0.01, 0.085, DARK, 0, -0.055, -0.005);
    box(g, 0.02, 0.04, 0.012, DARK, 0, -0.035, -0.048);
    markAccent(box(g, 0.011, 0.03, 0.01, AMBER, 0, -0.035, -0.005, { edge: null }), AMBER);

    // Gebogenes Magazin (drei Segmente) + Boden
    for (let i = 0; i < 3; i++) box(g, 0.05, 0.085, 0.075, DARK, 0, -0.055 - i * 0.055, -0.06 - i * 0.035, { rx: -0.12 - i * 0.12 });
    box(g, 0.054, 0.012, 0.08, MID, 0, -0.205, -0.155, { rx: -0.36 });
    row(3, (i) => box(g, 0.052, 0.005, 0.07, MID, 0, -0.065 - i * 0.05, -0.075 - i * 0.03, { rx: -0.2, edge: null }));

    // Mündungsmutter mit Schrägschlitz
    cyl(g, 0.02, 0.05, MID, 0, 0.052, -0.68, 'z', { r2: 0.018 });
    box(g, 0.02, 0.026, 0.03, DARK, 0.011, 0.052, -0.67, { ry: 0.22, edge: null });

    // Auswurffenster
    box(g, 0.004, 0.03, 0.075, DARK, 0.044, 0.058, -0.02, { edge: null });

    return [0, 0.052, -0.705];
}

function buildDesertEagleModel(g) {
    const BLACK = 0x141519, STEEL = 0x565c64, SLIDE = 0x3a3f46, DARK = 0x0d0e11, GOLD = 0xd9a441;

    // Rahmen + Abzugsbügel
    box(g, 0.068, 0.07, 0.28, BLACK, 0, -0.005, -0.02);
    box(g, 0.022, 0.012, 0.09, BLACK, 0, -0.058, -0.005);
    box(g, 0.02, 0.045, 0.012, BLACK, 0, -0.035, -0.05);

    // Massiver Schlitten + Laufschiene
    box(g, 0.082, 0.085, 0.36, SLIDE, 0, 0.052, -0.07);
    box(g, 0.056, 0.022, 0.34, STEEL, 0, 0.10, -0.08);
    box(g, 0.07, 0.06, 0.06, STEEL, 0, 0.052, -0.27);
    cyl(g, 0.023, 0.02, DARK, 0, 0.052, -0.30);

    // Schlitten-Rillen
    row(6, (i) => box(g, 0.085, 0.06, 0.006, DARK, 0, 0.05, 0.055 + i * 0.012, { edge: null }));
    row(4, (i) => box(g, 0.085, 0.06, 0.006, DARK, 0, 0.05, -0.22 - i * 0.012, { edge: null }));

    // Griff + Magazinboden
    box(g, 0.07, 0.17, 0.09, BLACK, 0, -0.105, 0.075, { rx: 0.22 });
    box(g, 0.075, 0.025, 0.10, STEEL, 0, -0.19, 0.11, { rx: 0.22 });
    for (const sx of [1, -1]) row(4, (i) => box(g, 0.004, 0.012, 0.06, SLIDE, sx * 0.036, -0.07 - i * 0.022, 0.075 + i * 0.005, { rx: 0.22, edge: null }));

    // Visier + Korn
    box(g, 0.05, 0.022, 0.014, DARK, 0, 0.105, 0.10);
    box(g, 0.014, 0.018, 0.012, DARK, 0, 0.112, -0.245);
    neon(g, 0.01, 0.01, 0.006, GOLD, 0, 0.115, -0.25);

    // Hahn + Auswurffenster
    box(g, 0.018, 0.035, 0.018, STEEL, 0, 0.09, 0.14, { rx: -0.2 });
    box(g, 0.004, 0.035, 0.09, DARK, 0.042, 0.06, -0.02, { edge: null });

    // goldener Abzug
    markAccent(box(g, 0.011, 0.03, 0.01, GOLD, 0, -0.035, -0.005, { edge: null }), GOLD);

    return [0, 0.052, -0.315];
}

function buildAWPModel(g) {
    const GREEN = 0x4f5d36, GREEN_D = 0x333d24, BLACK = 0x13151a, STEEL = 0x2f343b, LENS = 0x7fd9ff;

    // Schaft mit Wangenauflage, Daumenloch und Schaftkappe
    box(g, 0.062, 0.12, 0.38, GREEN, 0, 0.005, 0.26, { rx: -0.04 });
    box(g, 0.058, 0.035, 0.20, GREEN_D, 0, 0.085, 0.24);
    box(g, 0.052, 0.045, 0.16, GREEN, 0, -0.07, 0.19);
    box(g, 0.06, 0.145, 0.035, BLACK, 0, 0.0, 0.46);
    box(g, 0.016, 0.06, 0.055, GREEN_D, 0, 0.03, 0.19);

    // Gehäuse + Montageschiene
    box(g, 0.08, 0.10, 0.34, BLACK, 0, 0.035, -0.03);
    box(g, 0.055, 0.022, 0.3, STEEL, 0, 0.095, -0.03);

    // Olivgrüner Vorderschaft verbindet Gehäuse und Lauf
    box(g, 0.062, 0.072, 0.44, GREEN, 0, 0.022, -0.40);
    box(g, 0.05, 0.012, 0.30, GREEN_D, 0, -0.016, -0.39);
    box(g, 0.034, 0.048, 0.03, BLACK, 0, 0.045, -0.60);
    row(3, (i) => box(g, 0.004, 0.008, 0.22, GREEN_D, 0.033, 0.0 + i * 0.022, -0.38, { edge: null }));

    // Langer Lauf + Mündungsbremse
    cyl(g, 0.017, 0.65, STEEL, 0, 0.06, -0.72);
    cyl(g, 0.024, 0.06, BLACK, 0, 0.06, -1.04);
    row(4, (i) => torus(g, 0.018, 0.0025, BLACK, 0, 0.06, -0.52 - i * 0.11, { seg: 12 })); // Fluten

    // Zielfernrohr
    box(g, 0.03, 0.06, 0.04, STEEL, 0, 0.105, -0.19);
    box(g, 0.03, 0.06, 0.04, STEEL, 0, 0.105, 0.02);
    cyl(g, 0.036, 0.42, BLACK, 0, 0.165, -0.08);
    cyl(g, 0.052, 0.09, BLACK, 0, 0.165, -0.32, 'z', { r2: 0.055 });
    cyl(g, 0.044, 0.07, BLACK, 0, 0.165, 0.135, 'z', { r2: 0.04 });
    cyl(g, 0.016, 0.045, STEEL, 0, 0.21, -0.08, 'y');
    cyl(g, 0.016, 0.045, STEEL, 0.05, 0.165, -0.08, 'x');
    markAccent(cyl(g, 0.053, 0.006, LENS, 0, 0.165, -0.367), LENS);
    cyl(g, 0.048, 0.004, 0x102a3a, 0, 0.165, -0.365).userData.body = false;

    // Kammerstängel
    cyl(g, 0.009, 0.09, STEEL, 0.075, 0.045, 0.02, 'x');
    cyl(g, 0.016, 0.03, STEEL, 0.12, 0.045, 0.02, 'x', { r2: 0.012 });

    // Magazin, Griff, Abzug
    box(g, 0.055, 0.11, 0.08, BLACK, 0, -0.075, -0.02);
    box(g, 0.052, 0.15, 0.06, GREEN_D, 0, -0.08, 0.10, { rx: 0.3 });
    box(g, 0.018, 0.01, 0.085, BLACK, 0, -0.055, 0.02);
    markAccent(box(g, 0.011, 0.03, 0.01, LENS, 0, -0.035, 0.02, { edge: null }), LENS);

    // Eingeklapptes Zweibein
    box(g, 0.01, 0.01, 0.2, BLACK, 0.036, -0.02, -0.52, { rx: 0.04, edge: null });
    box(g, 0.01, 0.01, 0.2, BLACK, -0.036, -0.02, -0.52, { rx: 0.04, edge: null });
    torus(g, 0.012, 0.003, STEEL, 0.04, -0.03, 0.30, { ry: Math.PI / 2 });

    return [0, 0.06, -1.075];
}

function buildMp5Model(g) {
    const BODY = 0x3f454e, DARK = 0x343941, MID = 0x616a76, STEEL = 0x87919e, LENS = 0x7fd9ff;

    // Zylindrisches Gehäuse mit Verschluss und Endkappe (MP5)
    cyl(g, 0.041, 0.34, BODY, 0, 0.045, 0.0, 'z', { seg: 18 });
    cyl(g, 0.043, 0.03, MID, 0, 0.045, 0.17, 'z', { seg: 18 });
    cyl(g, 0.036, 0.02, DARK, 0, 0.045, 0.185, 'z', { seg: 18 });
    box(g, 0.056, 0.032, 0.07, MID, 0, 0.078, 0.06);                          // Kimme
    box(g, 0.018, 0.014, 0.026, DARK, 0, 0.096, 0.06, { edge: null });

    // Lauf mit Schalldämpfer (SD) + Riffelringe
    cyl(g, 0.026, 0.16, MID, 0, 0.05, -0.26, 'z', { seg: 14 });
    cyl(g, 0.033, 0.24, DARK, 0, 0.05, -0.42, 'z', { seg: 16 });
    row(3, (i) => torus(g, 0.033, 0.0035, MID, 0, 0.05, -0.36 - i * 0.06, { seg: 18 }));
    markAccent(cyl(g, 0.034, 0.006, LENS, 0, 0.05, -0.545, 'z', { seg: 18 }), LENS);

    // Handschutz mit Kühlschlitzen + Ladehebelrohr oben
    box(g, 0.062, 0.062, 0.17, BODY, 0, 0.035, -0.27);
    row(4, (i) => box(g, 0.064, 0.012, 0.018, DARK, 0, 0.06, -0.31 + i * 0.04, { edge: null }));
    cyl(g, 0.014, 0.19, MID, 0, 0.088, -0.24, 'z', { seg: 12 });
    box(g, 0.018, 0.016, 0.05, DARK, 0.026, 0.088, -0.15, { edge: null });

    // Korntunnel vorn (Ring + Pfosten)
    torus(g, 0.031, 0.006, DARK, 0, 0.09, -0.365, { seg: 20 });
    box(g, 0.008, 0.03, 0.008, DARK, 0, 0.09, -0.365, { edge: null });
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.105, -0.365);

    // gebogenes Magazin + Griff + Abzug
    box(g, 0.052, 0.05, 0.07, DARK, 0, 0.005, 0.02);
    for (let i = 0; i < 3; i++) box(g, 0.05, 0.08, 0.07, DARK, 0, -0.045 - i * 0.05, -0.01 - i * 0.032, { rx: -0.1 - i * 0.1 });
    box(g, 0.054, 0.014, 0.075, MID, 0, -0.185, -0.105, { rx: -0.42 });
    box(g, 0.05, 0.13, 0.068, DARK, 0, -0.075, 0.09, { rx: 0.22 });
    row(3, (i) => box(g, 0.052, 0.005, 0.062, MID, 0, -0.04 - i * 0.026, 0.083 + i * 0.006, { rx: 0.22, edge: null }));
    box(g, 0.02, 0.01, 0.07, DARK, 0, -0.05, 0.02);
    box(g, 0.012, 0.03, 0.012, MID, 0, -0.03, 0.01, { edge: null });

    // ausziehbare Schulterstütze
    for (const sx of [1, -1]) box(g, 0.012, 0.03, 0.17, MID, sx * 0.026, 0.04, 0.28, { edge: null });
    box(g, 0.06, 0.085, 0.022, MID, 0, 0.02, 0.38);
    box(g, 0.062, 0.014, 0.03, DARK, 0, 0.055, 0.375);

    // Auswurffenster
    box(g, 0.004, 0.04, 0.07, DARK, 0.041, 0.06, -0.02, { edge: null });
    return [0, 0.05, -0.575];
}

function buildNovaModel(g) {
    const BODY = 0x343941, DARK = 0x1c1f24, MID = 0x4e5560, STEEL = 0x838d9a, BRASS = 0xb02020;

    // Gehäuse (Nova: Pump-Action mit Rohrmagazin)
    box(g, 0.08, 0.11, 0.30, BODY, 0, 0.025, 0.0);
    box(g, 0.07, 0.02, 0.24, MID, 0, 0.095, 0.0);
    box(g, 0.072, 0.012, 0.06, DARK, 0, 0.108, 0.08);                             // Verschlussoberseite

    // Lauf mit Laufschiene + Korn
    cyl(g, 0.021, 0.55, STEEL, 0, 0.075, -0.47, 'z', { seg: 16 });
    box(g, 0.01, 0.008, 0.5, MID, 0, 0.097, -0.45, { edge: null });
    box(g, 0.028, 0.024, 0.03, DARK, 0, 0.10, -0.69);
    neon(g, 0.01, 0.008, 0.01, 0xffb347, 0, 0.114, -0.69);
    cyl(g, 0.026, 0.035, DARK, 0, 0.075, -0.745, 'z', { seg: 16 });

    // Rohrmagazin unter dem Lauf + Kappe
    cyl(g, 0.023, 0.46, DARK, 0, 0.028, -0.41, 'z', { seg: 16 });
    cyl(g, 0.027, 0.02, MID, 0, 0.028, -0.65, 'z', { seg: 16 });
    row(4, (i) => box(g, 0.012, 0.006, 0.02, MID, 0, 0.006, -0.58 + i * 0.09, { edge: null }));

    // Vorderschaft/Pump mit Riffeln
    box(g, 0.07, 0.075, 0.2, MID, 0, 0.02, -0.30);
    row(5, (i) => box(g, 0.072, 0.006, 0.01, DARK, 0, 0.06, -0.38 + i * 0.04, { edge: null }));

    // Griff + Schaft mit Wangenauflage + Schaftkappe
    box(g, 0.055, 0.135, 0.07, DARK, 0, -0.07, 0.10, { rx: 0.25 });
    box(g, 0.062, 0.12, 0.32, BODY, 0, 0.005, 0.26, { rx: -0.04 });
    box(g, 0.06, 0.03, 0.18, MID, 0, 0.08, 0.24);
    box(g, 0.066, 0.13, 0.025, DARK, 0, 0.0, 0.43);
    row(4, (i) => box(g, 0.004, 0.005, 0.24, MID, 0.031, 0.035 + i * 0.018, 0.245, { edge: null }));

    // Abzug + Bügel, Auswurf, Sicherung
    box(g, 0.02, 0.008, 0.07, BODY, 0, -0.045, 0.04);
    box(g, 0.014, 0.035, 0.012, DARK, 0, -0.03, 0.02, { edge: null });
    box(g, 0.004, 0.03, 0.08, DARK, 0.041, 0.06, -0.02, { edge: null });
    box(g, 0.02, 0.018, 0.03, MID, 0.043, 0.06, 0.06);

    // rote Patronen im Seitenhalter (Nova-typisch)
    row(4, (i) => cyl(g, 0.011, 0.03, BRASS, -0.043, 0.07 - i * 0.026, 0.16, 'x', { seg: 10 }));
    return [0, 0.075, -0.77];
}

function buildR8Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x5b626d, STEEL = 0x8a94a1, WOOD = 0x7a4f2a, GOLD = 0xd9a441;

    // Rahmen + achteckige Trommel
    box(g, 0.068, 0.098, 0.20, BODY, 0, 0.0, 0.0);
    cyl(g, 0.043, 0.12, STEEL, 0, 0.01, -0.05, 'z', { seg: 8 });
    row(8, (i) => {
        const a = i * Math.PI / 4;
        box(g, 0.012, 0.012, 0.11, DARK, Math.cos(a) * 0.041, 0.01 + Math.sin(a) * 0.041, -0.05, { edge: null });
    });

    // schwerer Lauf mit Rippe + Unterlauf
    cyl(g, 0.024, 0.40, STEEL, 0, 0.045, -0.33, 'z', { seg: 16 });
    box(g, 0.012, 0.01, 0.38, MID, 0, 0.072, -0.33, { edge: null });
    box(g, 0.04, 0.03, 0.20, MID, 0, 0.014, -0.30);
    cyl(g, 0.027, 0.02, DARK, 0, 0.045, -0.535, 'z', { seg: 16 });

    // Visier: Kimme + Korn
    box(g, 0.05, 0.018, 0.02, DARK, 0, 0.075, 0.09);
    box(g, 0.012, 0.028, 0.012, DARK, 0, 0.086, -0.50, { edge: null });
    neon(g, 0.008, 0.008, 0.006, GOLD, 0, 0.104, -0.50);

    // Hahn + Abzug + Bügel
    box(g, 0.016, 0.05, 0.02, DARK, 0, 0.08, 0.11, { rx: -0.5 });
    box(g, 0.02, 0.008, 0.08, BODY, 0, -0.06, 0.03);
    box(g, 0.014, 0.035, 0.012, MID, 0, -0.04, 0.01, { edge: null });

    // Holzgriff + goldene Medaillons
    box(g, 0.058, 0.16, 0.09, WOOD, 0, -0.12, 0.10, { rx: 0.3 });
    row(4, (i) => box(g, 0.06, 0.005, 0.01, DARK, 0, -0.07 - i * 0.028, 0.135 + i * 0.01, { rx: 0.3, edge: null }));
    markAccent(cyl(g, 0.014, 0.004, GOLD, 0.031, -0.12, 0.11, 'x'), GOLD);
    markAccent(cyl(g, 0.014, 0.004, GOLD, -0.031, -0.12, 0.11, 'x'), GOLD);

    // Trommelentriegelung
    box(g, 0.02, 0.02, 0.04, MID, 0.036, 0.02, 0.06);
    return [0, 0.045, -0.555];
}

function buildGlockModel(g) {
    const POLY = 0x3b3f47, SLIDE = 0x2c3038, DARK = 0x1a1c21, MID = 0x616a76, TRIT = 0x7aff8a;

    // Polymer-Rahmen + Schiene im Staubschutzdeckel
    box(g, 0.058, 0.045, 0.20, POLY, 0, -0.008, 0.0);
    box(g, 0.05, 0.012, 0.10, DARK, 0, -0.038, -0.06);
    row(3, (i) => box(g, 0.004, 0.01, 0.06, MID, 0.03, -0.01, 0.02 + i * 0.035, { edge: null }));

    // kantiger Schlitten mit Serrations
    box(g, 0.064, 0.056, 0.24, SLIDE, 0, 0.042, -0.02);
    box(g, 0.058, 0.02, 0.05, MID, 0, 0.072, 0.06);
    row(6, (i) => box(g, 0.066, 0.034, 0.005, MID, 0, 0.045, 0.065 - i * 0.011, { edge: null }));
    box(g, 0.06, 0.01, 0.24, MID, 0, 0.073, -0.02, { edge: null });

    // Lauf + Mündung
    cyl(g, 0.012, 0.035, MID, 0, 0.042, -0.15, 'z', { seg: 12 });
    cyl(g, 0.016, 0.02, DARK, 0, 0.042, -0.17, 'z', { seg: 12 });

    // Visier: Kimme + Korn mit Tritium
    box(g, 0.042, 0.012, 0.014, DARK, 0, 0.075, 0.075);
    box(g, 0.012, 0.022, 0.012, DARK, 0, 0.078, -0.115, { edge: null });
    neon(g, 0.007, 0.007, 0.005, TRIT, 0, 0.092, -0.115);

    // Griff mit Fingerrillen + Magazinboden
    box(g, 0.052, 0.135, 0.072, POLY, 0, -0.075, 0.075, { rx: 0.2 });
    row(3, (i) => box(g, 0.054, 0.005, 0.066, MID, 0, -0.035 - i * 0.03, 0.058 + i * 0.008, { rx: 0.2, edge: null }));
    box(g, 0.054, 0.012, 0.075, DARK, 0, -0.145, 0.088, { rx: 0.2 });

    // Abzug + Bügel
    box(g, 0.018, 0.01, 0.07, DARK, 0, -0.048, 0.0);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.03, 0.005, { edge: null });
    return [0, 0.042, -0.185];
}

function buildUspModel(g) {
    const POLY = 0x3b3f47, SLIDE = 0x2c3038, DARK = 0x1a1c21, MID = 0x616a76, SUPP = 0x3f454e, LENS = 0x8ae6ff;

    // Polymer-Rahmen + Schlitten
    box(g, 0.058, 0.045, 0.19, POLY, 0, -0.005, 0.0);
    box(g, 0.06, 0.058, 0.24, SLIDE, 0, 0.045, -0.02);
    row(5, (i) => box(g, 0.062, 0.036, 0.005, MID, 0, 0.048, 0.06 - i * 0.012, { edge: null }));

    // Schalldämpfer (USP-S) + Riffelringe
    cyl(g, 0.028, 0.24, SUPP, 0, 0.048, -0.30, 'z', { seg: 16 });
    row(3, (i) => torus(g, 0.028, 0.003, MID, 0, 0.048, -0.22 - i * 0.06, { seg: 16 }));
    box(g, 0.04, 0.03, 0.06, DARK, 0, 0.048, -0.415);
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.062, -0.42);

    // Visier + Hahn + Griff
    box(g, 0.04, 0.014, 0.016, DARK, 0, 0.078, 0.07);
    box(g, 0.012, 0.022, 0.012, DARK, 0, 0.078, -0.12, { edge: null });
    neon(g, 0.006, 0.006, 0.005, LENS, 0, 0.09, -0.12);
    box(g, 0.016, 0.026, 0.02, MID, 0, 0.082, 0.105, { rx: -0.35 });
    box(g, 0.052, 0.14, 0.072, POLY, 0, -0.075, 0.075, { rx: 0.2 });
    row(4, (i) => box(g, 0.054, 0.005, 0.062, MID, 0, -0.04 - i * 0.026, 0.06 + i * 0.008, { rx: 0.2, edge: null }));

    // Abzug + Bügel
    box(g, 0.018, 0.01, 0.07, DARK, 0, -0.05, 0.0);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.03, 0.005, { edge: null });
    return [0, 0.048, -0.44];
}

function buildP250Model(g) {
    const POLY = 0x3f454e, SLIDE = 0x4e5560, DARK = 0x1c1f24, MID = 0x6d7683, STEEL = 0x8a94a1;

    // Rahmen + Schlitten
    box(g, 0.056, 0.046, 0.17, POLY, 0, -0.006, 0.0);
    box(g, 0.058, 0.054, 0.20, SLIDE, 0, 0.044, -0.015);
    box(g, 0.048, 0.02, 0.04, STEEL, 0, 0.074, 0.045);
    cyl(g, 0.011, 0.03, STEEL, 0, 0.043, -0.135, 'z', { seg: 12 });

    // Visier
    box(g, 0.036, 0.012, 0.014, DARK, 0, 0.075, 0.055);
    box(g, 0.01, 0.02, 0.01, DARK, 0, 0.076, -0.10, { edge: null });
    neon(g, 0.006, 0.006, 0.005, 0x8aff9a, 0, 0.088, -0.10);

    // Hahn (P250, SA/DA) + Abzug + Bügel
    box(g, 0.014, 0.028, 0.02, MID, 0, 0.07, 0.09, { rx: -0.4 });
    box(g, 0.02, 0.01, 0.06, DARK, 0, -0.048, 0.0);
    box(g, 0.012, 0.032, 0.01, MID, 0, -0.026, 0.008, { edge: null });

    // Griff + Magazinboden
    box(g, 0.05, 0.13, 0.07, POLY, 0, -0.07, 0.07, { rx: 0.22 });
    row(3, (i) => box(g, 0.052, 0.005, 0.06, MID, 0, -0.03 - i * 0.028, 0.055 + i * 0.008, { rx: 0.22, edge: null }));
    box(g, 0.054, 0.014, 0.075, DARK, 0, -0.14, 0.085, { rx: 0.22 });

    // Schlittenriffelung + Auswurf
    row(4, (i) => box(g, 0.004, 0.012, 0.04, MID, 0.029, 0.005, -0.04 + i * 0.025, { edge: null }));
    box(g, 0.004, 0.03, 0.06, DARK, 0.03, 0.05, -0.03, { edge: null });
    return [0, 0.043, -0.155];
}

function buildM4A4Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e, RAIL = 0x565f6b;

    // Lower + Upper Receiver
    box(g, 0.07, 0.06, 0.20, BODY, 0, 0.005, 0.02);
    box(g, 0.072, 0.06, 0.27, BODY, 0, 0.06, -0.02);
    box(g, 0.074, 0.02, 0.28, MID, 0, 0.095, -0.02);

    // Tragebügel mit Loch (M4A4-Merkmal)
    box(g, 0.018, 0.028, 0.24, DARK, 0, 0.115, -0.01);
    box(g, 0.018, 0.05, 0.02, DARK, 0, 0.09, 0.10);
    box(g, 0.018, 0.05, 0.02, DARK, 0, 0.09, -0.12);
    box(g, 0.036, 0.012, 0.02, MID, 0, 0.104, 0.105);                          // Kimme im Tragebügel
    box(g, 0.01, 0.026, 0.012, DARK, 0.02, 0.056, -0.44, { edge: null });         // Kornflügel

    // Quad-Rail Handschutz + Lauf
    box(g, 0.08, 0.08, 0.26, RAIL, 0, 0.05, -0.31);
    row(6, (i) => box(g, 0.082, 0.008, 0.02, DARK, 0, 0.094, -0.42 + i * 0.045, { edge: null }));
    row(6, (i) => box(g, 0.008, 0.008, 0.02, DARK, 0.042, 0.05, -0.42 + i * 0.045, { edge: null }));
    cyl(g, 0.013, 0.30, STEEL, 0, 0.05, -0.55, 'z', { seg: 14 });
    cyl(g, 0.019, 0.07, DARK, 0, 0.05, -0.72, 'z', { seg: 14 });                   // Mündungsfeuerdämpfer
    row(3, (i) => box(g, 0.026, 0.008, 0.012, MID, 0, 0.062, -0.71 + i * 0.015, { edge: null }));
    box(g, 0.03, 0.04, 0.035, BODY, 0, 0.05, -0.44);                               // Gasblock

    // STANAG-Magazin + Griff + Abzug
    box(g, 0.05, 0.145, 0.075, MID, 0, -0.095, 0.0, { rx: 0.06 });
    row(3, (i) => box(g, 0.052, 0.005, 0.075, DARK, 0, -0.04 - i * 0.045, 0.0, { rx: 0.06, edge: null }));
    box(g, 0.052, 0.13, 0.07, BODY, 0, -0.075, 0.10, { rx: 0.28 });
    row(3, (i) => box(g, 0.054, 0.005, 0.06, DARK, 0, -0.04 - i * 0.028, 0.085 + i * 0.007, { rx: 0.28, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.04, 0.025);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.02, 0.015, { edge: null });

    // Pufferrohr + ausziehbarer Schaft
    cyl(g, 0.015, 0.18, MID, 0, 0.06, 0.26, 'z', { seg: 12 });
    box(g, 0.055, 0.085, 0.18, BODY, 0, 0.035, 0.38);
    box(g, 0.06, 0.1, 0.025, DARK, 0, 0.03, 0.47);
    box(g, 0.02, 0.05, 0.03, MID, 0.03, 0.075, 0.28);                               // Verstellhebel

    // Ladegriff + Auswurf + Sicherung
    box(g, 0.04, 0.018, 0.02, DARK, 0, 0.075, 0.13);
    box(g, 0.004, 0.03, 0.07, DARK, 0.037, 0.06, -0.02, { edge: null });
    box(g, 0.012, 0.025, 0.012, MID, -0.037, 0.055, 0.06, { edge: null });
    return [0, 0.05, -0.765];
}

function buildM4A1SModel(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x8a94a1, SUPP = 0x1b1e23, LENS = 0x9bdcff;

    // Receiver + flache Rail (M4A1-S statt Tragebügel)
    box(g, 0.07, 0.06, 0.20, BODY, 0, 0.005, 0.02);
    box(g, 0.07, 0.055, 0.27, BODY, 0, 0.06, -0.02);
    box(g, 0.072, 0.016, 0.29, MID, 0, 0.093, -0.02);
    row(7, (i) => box(g, 0.074, 0.006, 0.02, DARK, 0, 0.103, -0.14 + i * 0.045, { edge: null }));

    // schlanker runder Handschutz
    cyl(g, 0.035, 0.26, BODY, 0, 0.055, -0.30, 'z', { seg: 16 });
    box(g, 0.02, 0.01, 0.24, MID, 0, 0.09, -0.30, { edge: null });
    row(4, (i) => box(g, 0.05, 0.008, 0.015, DARK, 0, 0.06, -0.38 + i * 0.05, { edge: null }));
    cyl(g, 0.013, 0.20, STEEL, 0, 0.055, -0.47, 'z', { seg: 14 });

    // Schalldämpfer + Ringe + Leuchtpunkt
    cyl(g, 0.031, 0.30, SUPP, 0, 0.055, -0.66, 'z', { seg: 18 });
    row(4, (i) => torus(g, 0.031, 0.0025, MID, 0, 0.055, -0.55 - i * 0.06, { seg: 18 }));
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.07, -0.805);

    // Visier + Korn
    box(g, 0.036, 0.016, 0.018, DARK, 0, 0.105, 0.07);
    box(g, 0.012, 0.026, 0.014, DARK, 0, 0.09, -0.44, { edge: null });

    // Magazin/Griff/Schaft
    box(g, 0.048, 0.15, 0.07, MID, 0, -0.1, 0.0, { rx: 0.06 });
    row(3, (i) => box(g, 0.05, 0.005, 0.07, DARK, 0, -0.045 - i * 0.045, 0.0, { rx: 0.06, edge: null }));
    box(g, 0.05, 0.13, 0.07, BODY, 0, -0.075, 0.10, { rx: 0.28 });
    row(3, (i) => box(g, 0.052, 0.005, 0.06, DARK, 0, -0.04 - i * 0.028, 0.085 + i * 0.007, { rx: 0.28, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.04, 0.025);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.02, 0.015, { edge: null });

    // Pufferrohr + Schaft
    cyl(g, 0.015, 0.12, MID, 0, 0.06, 0.24, 'z', { seg: 12 });
    box(g, 0.052, 0.085, 0.15, BODY, 0, 0.035, 0.35);
    box(g, 0.058, 0.1, 0.022, DARK, 0, 0.03, 0.42);

    // Ladegriff + Auswurf
    box(g, 0.04, 0.018, 0.02, DARK, 0, 0.075, 0.13);
    box(g, 0.004, 0.03, 0.07, DARK, 0.036, 0.06, -0.02, { edge: null });
    return [0, 0.055, -0.83];
}

function buildGalilModel(g) {
    const BODY = 0x23262a, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e, POLY = 0x3b3f47;

    // kantiges Gehäuse + Staubdeckel
    box(g, 0.078, 0.10, 0.34, BODY, 0, 0.02, -0.01);
    box(g, 0.07, 0.026, 0.30, MID, 0, 0.088, -0.01);
    row(4, (i) => box(g, 0.072, 0.006, 0.02, DARK, 0, 0.104, -0.12 + i * 0.06, { edge: null }));
    box(g, 0.012, 0.012, 0.05, MID, 0.045, 0.06, 0.10);                              // Sicherung

    // Polymer-Handschutz + Lauf + Gasblock + Korn
    box(g, 0.07, 0.075, 0.20, POLY, 0, 0.025, -0.30);
    row(5, (i) => box(g, 0.072, 0.008, 0.015, DARK, 0, 0.073, -0.365 + i * 0.033, { edge: null }));
    cyl(g, 0.014, 0.30, STEEL, 0, 0.055, -0.56, 'z', { seg: 14 });
    box(g, 0.032, 0.06, 0.04, MID, 0, 0.085, -0.46);
    box(g, 0.024, 0.05, 0.026, DARK, 0, 0.12, -0.43);
    neon(g, 0.008, 0.008, 0.006, 0xffa53a, 0, 0.145, -0.43);
    box(g, 0.05, 0.016, 0.03, DARK, 0, 0.11, -0.03);                                 // Kimme

    // gebogenes Magazin + Griff + Abzug
    box(g, 0.05, 0.15, 0.075, DARK, 0, -0.09, -0.02, { rx: 0.03 });
    row(3, (i) => box(g, 0.052, 0.005, 0.075, MID, 0, -0.045 - i * 0.045, -0.02, { rx: 0.03, edge: null }));
    box(g, 0.052, 0.135, 0.07, POLY, 0, -0.08, 0.09, { rx: 0.3 });
    row(3, (i) => box(g, 0.054, 0.005, 0.06, MID, 0, -0.045 - i * 0.028, 0.075 + i * 0.008, { rx: 0.3, edge: null }));
    box(g, 0.02, 0.01, 0.07, DARK, 0, -0.05, 0.02);
    box(g, 0.012, 0.032, 0.012, MID, 0, -0.028, 0.01, { edge: null });

    // Klappschaft (Rohrrahmen) + Gelenk + Wangenauflage
    box(g, 0.012, 0.012, 0.26, MID, 0.03, 0.045, 0.24, { edge: null });
    box(g, 0.012, 0.012, 0.26, MID, -0.03, 0.045, 0.24, { edge: null });
    box(g, 0.062, 0.10, 0.02, DARK, 0, 0.03, 0.38);
    box(g, 0.02, 0.04, 0.03, MID, 0.045, 0.05, 0.14);

    // Auswurffenster
    box(g, 0.004, 0.035, 0.08, DARK, 0.04, 0.055, -0.03, { edge: null });
    return [0, 0.055, -0.725];
}

function buildAugModel(g) {
    const BODY = 0x5c614b, DARK = 0x26281f, MID = 0x757b62, STEEL = 0x9aa084, LENS = 0x8ad9ff;

    // Bullpup-Gehäuse (Magazin hinter dem Griff) + Daumenloch
    box(g, 0.075, 0.10, 0.46, BODY, 0, 0.03, 0.02);
    box(g, 0.06, 0.05, 0.10, MID, 0, 0.085, 0.06);
    box(g, 0.05, 0.03, 0.07, DARK, 0, 0.02, 0.26);                                    // Magazinschacht hinten

    // Lauf + Mündungsfeuerdämpfer
    cyl(g, 0.015, 0.28, STEEL, 0, 0.05, -0.35, 'z', { seg: 14 });
    cyl(g, 0.023, 0.08, DARK, 0, 0.05, -0.50, 'z', { seg: 14 });
    row(3, (i) => box(g, 0.03, 0.006, 0.012, MID, 0, 0.062, -0.49 + i * 0.016, { edge: null }));

    // Integriertes ZFR (Markenzeichen der AUG)
    box(g, 0.045, 0.035, 0.30, DARK, 0, 0.12, -0.02);
    cyl(g, 0.034, 0.22, DARK, 0, 0.155, -0.06, 'z', { seg: 16 });
    cyl(g, 0.038, 0.03, MID, 0, 0.155, -0.17, 'z', { seg: 16 });
    markAccent(cyl(g, 0.03, 0.005, LENS, 0, 0.155, -0.19, 'z', { seg: 16 }), LENS);
    box(g, 0.02, 0.03, 0.06, MID, 0, 0.14, 0.11);                                       // Okular

    // Tragebügel über dem ZFR + Korn
    box(g, 0.01, 0.03, 0.02, MID, 0.03, 0.16, 0.09);
    box(g, 0.01, 0.03, 0.02, MID, -0.03, 0.16, 0.09);
    box(g, 0.032, 0.02, 0.02, DARK, 0, 0.135, -0.40);

    // vertikaler Vordergriff + Abzug + Griffmulde
    box(g, 0.036, 0.13, 0.05, DARK, 0, -0.04, -0.29);
    row(3, (i) => box(g, 0.038, 0.006, 0.045, MID, 0, -0.075 - i * 0.024, -0.29, { edge: null }));
    box(g, 0.05, 0.12, 0.07, DARK, 0, -0.07, 0.11, { rx: 0.2 });
    row(3, (i) => box(g, 0.052, 0.005, 0.06, MID, 0, -0.04 - i * 0.026, 0.095 + i * 0.007, { rx: 0.2, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.045, 0.03);
    box(g, 0.012, 0.03, 0.012, MID, 0, -0.025, 0.02, { edge: null });

    // Ladehebel (links) + Auswurf
    cyl(g, 0.012, 0.10, MID, -0.04, 0.07, -0.08, 'z', { seg: 10 });
    box(g, 0.004, 0.035, 0.08, DARK, 0.037, 0.06, -0.06, { edge: null });
    return [0, 0.05, -0.565];
}

function buildSg553Model(g) {
    const BODY = 0x24272b, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x8a94a1, LENS = 0x9bdcff;

    // Gehäuse + Schienen
    box(g, 0.072, 0.09, 0.30, BODY, 0, 0.025, 0.0);
    box(g, 0.066, 0.02, 0.32, MID, 0, 0.09, 0.0);
    row(5, (i) => box(g, 0.068, 0.006, 0.018, DARK, 0, 0.102, -0.10 + i * 0.05, { edge: null }));

    // Zielfernrohr + Linsen
    box(g, 0.03, 0.04, 0.22, MID, 0, 0.125, -0.02);
    cyl(g, 0.032, 0.24, DARK, 0, 0.16, -0.05, 'z', { seg: 16 });
    cyl(g, 0.036, 0.03, MID, 0, 0.16, -0.17, 'z', { seg: 16 });
    markAccent(cyl(g, 0.03, 0.005, LENS, 0, 0.16, -0.19, 'z', { seg: 16 }), LENS);
    cyl(g, 0.022, 0.04, DARK, 0, 0.16, 0.10, 'z', { seg: 14 });
    box(g, 0.02, 0.04, 0.03, MID, 0.035, 0.16, 0.02);                                    // Montage

    // Handschutz + Lauf + MFD
    box(g, 0.07, 0.075, 0.22, BODY, 0, 0.03, -0.30);
    row(4, (i) => box(g, 0.072, 0.008, 0.018, DARK, 0, 0.07, -0.37 + i * 0.045, { edge: null }));
    cyl(g, 0.014, 0.22, STEEL, 0, 0.05, -0.50, 'z', { seg: 14 });
    cyl(g, 0.02, 0.06, DARK, 0, 0.05, -0.62, 'z', { seg: 14 });
    box(g, 0.032, 0.018, 0.02, DARK, 0, 0.078, -0.44);                                    // Korn

    // gebogenes Magazin + Griff + Abzug
    box(g, 0.05, 0.15, 0.075, DARK, 0, -0.09, -0.02, { rx: 0.05 });
    row(3, (i) => box(g, 0.052, 0.005, 0.075, MID, 0, -0.045 - i * 0.045, -0.02, { rx: 0.05, edge: null }));
    box(g, 0.052, 0.13, 0.07, BODY, 0, -0.08, 0.10, { rx: 0.3 });
    row(3, (i) => box(g, 0.054, 0.005, 0.06, MID, 0, -0.045 - i * 0.028, 0.085 + i * 0.008, { rx: 0.3, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.05, 0.03);
    box(g, 0.012, 0.03, 0.012, MID, 0, -0.028, 0.02, { edge: null });

    // Klappschaft
    box(g, 0.012, 0.012, 0.26, MID, 0.032, 0.045, 0.24, { edge: null });
    box(g, 0.012, 0.012, 0.26, MID, -0.032, 0.045, 0.24, { edge: null });
    box(g, 0.06, 0.1, 0.022, DARK, 0, 0.03, 0.38);
    box(g, 0.02, 0.04, 0.03, MID, 0.046, 0.05, 0.14);

    // Ladehebel + Auswurf
    box(g, 0.02, 0.02, 0.06, MID, 0.04, 0.07, 0.02);
    box(g, 0.004, 0.035, 0.07, DARK, 0.037, 0.06, -0.04, { edge: null });
    return [0, 0.05, -0.665];
}

function buildMac10Model(g) {
    const BODY = 0x3a3f47, DARK = 0x1c1f24, MID = 0x5b626d, STEEL = 0x87919e;

    // kantiges Blechgehäuse + Deckel
    box(g, 0.078, 0.105, 0.25, BODY, 0, 0.015, 0.0);
    box(g, 0.08, 0.016, 0.20, MID, 0, 0.075, 0.0);
    row(4, (i) => box(g, 0.06, 0.006, 0.018, DARK, 0, 0.086, -0.06 + i * 0.04, { edge: null }));
    box(g, 0.05, 0.012, 0.06, DARK, 0, 0.09, 0.08);                                        // Ladegriff auf dem Deckel

    // kurzer Lauf mit Gewinde
    cyl(g, 0.017, 0.12, STEEL, 0, 0.045, -0.18, 'z', { seg: 14 });
    cyl(g, 0.021, 0.035, DARK, 0, 0.045, -0.255, 'z', { seg: 14 });
    row(3, (i) => torus(g, 0.021, 0.003, MID, 0, 0.045, -0.25 + i * 0.011, { seg: 14 }));

    // Korn mit Schutzohren
    box(g, 0.03, 0.045, 0.016, DARK, 0, 0.075, -0.205);
    box(g, 0.038, 0.012, 0.016, DARK, 0, 0.092, -0.205, { edge: null });
    neon(g, 0.006, 0.006, 0.006, 0xffa53a, 0, 0.098, -0.205);

    // Draht-Schulterstütze, eingeschoben
    box(g, 0.01, 0.01, 0.30, MID, 0.026, 0.045, 0.28, { edge: null });
    box(g, 0.01, 0.01, 0.30, MID, -0.026, 0.045, 0.28, { edge: null });
    box(g, 0.058, 0.075, 0.02, DARK, 0, 0.03, 0.44);
    box(g, 0.012, 0.02, 0.04, MID, 0.036, 0.03, 0.16);

    // Griff mit langem Magazin
    box(g, 0.05, 0.16, 0.07, DARK, 0, -0.09, 0.07, { rx: 0.12 });
    box(g, 0.046, 0.13, 0.062, MID, 0, -0.17, 0.075, { rx: 0.12 });
    box(g, 0.05, 0.02, 0.07, DARK, 0, -0.245, 0.08, { rx: 0.12 });
    row(4, (i) => box(g, 0.042, 0.02, 0.006, STEEL, 0, -0.15 - i * 0.022, 0.11, { rx: 0.12, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.05, 0.02);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.03, 0.01, { edge: null });

    // Auswurf + Sicherung
    box(g, 0.004, 0.04, 0.08, DARK, 0.04, 0.045, -0.02, { edge: null });
    box(g, 0.014, 0.025, 0.03, MID, -0.038, 0.02, 0.06);
    return [0, 0.045, -0.29];
}

function buildMp9Model(g) {
    const BODY = 0x3b3f47, DARK = 0x1c1f24, MID = 0x5b626d, STEEL = 0x59616c, LENS = 0x8affb0;

    // Polymer-Korpus + Top-Rail
    box(g, 0.072, 0.095, 0.26, BODY, 0, 0.015, 0.0);
    box(g, 0.06, 0.02, 0.24, MID, 0, 0.075, 0.0);
    row(5, (i) => box(g, 0.062, 0.005, 0.018, DARK, 0, 0.088, -0.08 + i * 0.04, { edge: null }));

    // kurzer Lauf + Mündung
    cyl(g, 0.014, 0.10, STEEL, 0, 0.04, -0.18, 'z', { seg: 14 });
    cyl(g, 0.018, 0.025, DARK, 0, 0.04, -0.24, 'z', { seg: 14 });
    box(g, 0.026, 0.05, 0.02, DARK, 0, 0.07, -0.20);
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.09, -0.20);

    // Klappschaft + Gelenk
    box(g, 0.01, 0.01, 0.22, MID, 0.03, 0.03, 0.25, { edge: null });
    box(g, 0.01, 0.01, 0.22, MID, -0.03, 0.03, 0.25, { edge: null });
    box(g, 0.055, 0.08, 0.02, DARK, 0, 0.02, 0.36);
    box(g, 0.016, 0.035, 0.04, MID, 0.038, 0.035, 0.14);

    // Magazin im Griff + Grundplatte
    box(g, 0.048, 0.17, 0.07, DARK, 0, -0.095, 0.06, { rx: 0.12 });
    row(4, (i) => box(g, 0.05, 0.006, 0.062, MID, 0, -0.04 - i * 0.04, 0.045, { rx: 0.12, edge: null }));
    box(g, 0.052, 0.016, 0.072, MID, 0, -0.185, 0.07, { rx: 0.12 });

    // Abzug + Bügel + Auswurf
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.05, 0.0);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.03, -0.005, { edge: null });
    box(g, 0.004, 0.035, 0.07, DARK, 0.037, 0.05, -0.04, { edge: null });

    // Ladehebel hinten
    box(g, 0.03, 0.016, 0.02, MID, 0, 0.06, 0.14);
    return [0, 0.04, -0.265];
}

function buildP90Model(g) {
    const BODY = 0x3b3f47, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e, MAG = 0x6b727d, LENS = 0x9bdcff;

    // kompaktes Bullpup-Gehäuse + Daumenloch
    box(g, 0.085, 0.10, 0.42, BODY, 0, 0.025, 0.03);
    box(g, 0.07, 0.04, 0.10, MID, 0, 0.085, 0.05);
    torus(g, 0.05, 0.012, MID, 0, -0.005, 0.23, { rx: Math.PI / 2, seg: 20 });          // Daumenloch-Andeutung

    // horizontales 50-Schuss-Magazin OBEN (P90-Merkmal)
    box(g, 0.11, 0.045, 0.26, MAG, 0, 0.095, 0.0);
    row(7, (i) => box(g, 0.112, 0.006, 0.016, DARK, 0, 0.12, -0.09 + i * 0.03, { edge: null }));
    box(g, 0.03, 0.02, 0.03, MID, 0.06, 0.095, 0.14);

    // Mündung + Lauf
    cyl(g, 0.022, 0.10, STEEL, 0, 0.04, -0.40, 'z', { seg: 14 });
    cyl(g, 0.03, 0.03, DARK, 0, 0.04, -0.455, 'z', { seg: 14 });
    box(g, 0.026, 0.04, 0.02, DARK, 0, 0.075, -0.37);

    // Ringvisier oben + Korn
    torus(g, 0.028, 0.006, DARK, 0, 0.12, -0.26, { seg: 18 });
    box(g, 0.03, 0.03, 0.02, MID, 0, 0.14, -0.20);
    neon(g, 0.006, 0.006, 0.006, LENS, 0.03, 0.115, -0.26);

    // Griff + Abzug + Bügel
    box(g, 0.05, 0.14, 0.075, DARK, 0, -0.085, 0.07, { rx: 0.18 });
    row(3, (i) => box(g, 0.052, 0.005, 0.065, MID, 0, -0.045 - i * 0.03, 0.055 + i * 0.006, { rx: 0.18, edge: null }));
    box(g, 0.018, 0.008, 0.08, DARK, 0, -0.055, -0.02);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.035, -0.03, { edge: null });

    // Auswurf unten + Ladegriff
    box(g, 0.004, 0.04, 0.08, DARK, 0.043, 0.025, -0.05, { edge: null });
    box(g, 0.04, 0.02, 0.03, MID, -0.045, 0.07, 0.04);
    return [0, 0.04, -0.48];
}

function buildXm1014Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x5e6671;

    // Gehäuse
    box(g, 0.078, 0.10, 0.32, BODY, 0, 0.025, 0.0);
    box(g, 0.07, 0.02, 0.30, MID, 0, 0.088, 0.0);

    // Lauf + Rohrmagazin + Hitzeblech
    cyl(g, 0.021, 0.50, STEEL, 0, 0.068, -0.44, 'z', { seg: 16 });
    cyl(g, 0.022, 0.46, DARK, 0, 0.02, -0.40, 'z', { seg: 16 });
    row(5, (i) => box(g, 0.046, 0.008, 0.014, DARK, 0, 0.091, -0.60 + i * 0.045, { edge: null }));
    box(g, 0.03, 0.025, 0.03, DARK, 0, 0.098, -0.66);                                    // Korn
    neon(g, 0.008, 0.008, 0.006, 0xff7a00, 0, 0.114, -0.66);
    cyl(g, 0.026, 0.035, DARK, 0, 0.068, -0.705, 'z', { seg: 16 });                        // Mündung

    // Vorderschaft mit Riffeln + Griff + Schaft
    box(g, 0.07, 0.07, 0.18, MID, 0, 0.02, -0.28);
    row(4, (i) => box(g, 0.072, 0.008, 0.012, DARK, 0, 0.06, -0.35 + i * 0.038, { edge: null }));
    box(g, 0.052, 0.135, 0.07, DARK, 0, -0.07, 0.10, { rx: 0.25 });
    box(g, 0.06, 0.11, 0.30, BODY, 0, 0.01, 0.28, { rx: -0.03 });
    box(g, 0.062, 0.03, 0.16, MID, 0, 0.075, 0.24);
    box(g, 0.064, 0.12, 0.025, DARK, 0, 0.0, 0.44);
    row(4, (i) => box(g, 0.004, 0.005, 0.24, MID, 0.031, 0.035 + i * 0.018, 0.25, { edge: null }));

    // Abzug + Bügel, Auswurf, Sicherung
    box(g, 0.02, 0.008, 0.07, BODY, 0, -0.048, 0.04);
    box(g, 0.014, 0.035, 0.012, DARK, 0, -0.03, 0.02, { edge: null });
    box(g, 0.004, 0.035, 0.08, DARK, 0.041, 0.06, -0.02, { edge: null });
    box(g, 0.02, 0.018, 0.03, MID, 0.043, 0.06, 0.06);
    return [0, 0.068, -0.73];
}

function buildSsg08Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x8a94a1, LENS = 0x8ad9ff;

    // schlankes Gehäuse + Magazin + Verschluss
    box(g, 0.062, 0.075, 0.30, BODY, 0, 0.03, 0.0);
    box(g, 0.05, 0.10, 0.07, DARK, 0, -0.055, 0.04);
    box(g, 0.02, 0.02, 0.06, DARK, 0.038, 0.05, 0.02);
    cyl(g, 0.012, 0.06, STEEL, 0.06, 0.04, 0.05, 'x');                                    // Kammerstängel
    cyl(g, 0.016, 0.03, MID, 0.09, 0.04, 0.05, 'x');

    // langer Lauf + Mündungsbremse
    cyl(g, 0.015, 0.62, STEEL, 0, 0.06, -0.53, 'z', { seg: 16 });
    cyl(g, 0.022, 0.09, DARK, 0, 0.06, -0.89, 'z', { seg: 16 });
    row(3, (i) => box(g, 0.03, 0.008, 0.012, MID, 0, 0.075, -0.87 + i * 0.02, { edge: null }));
    box(g, 0.03, 0.04, 0.02, DARK, 0, 0.075, -0.43);                                        // Korn

    // ZFR mit Ringen + Linsen
    box(g, 0.028, 0.04, 0.24, MID, 0, 0.12, -0.02);
    cyl(g, 0.03, 0.26, DARK, 0, 0.155, -0.05, 'z', { seg: 16 });
    cyl(g, 0.034, 0.03, MID, 0, 0.155, -0.18, 'z', { seg: 16 });
    markAccent(cyl(g, 0.028, 0.005, LENS, 0, 0.155, -0.195, 'z', { seg: 16 }), LENS);
    cyl(g, 0.02, 0.04, DARK, 0, 0.155, 0.10, 'z', { seg: 14 });

    // Daumenloch-Schaft + verstellbare Wangenauflage
    box(g, 0.055, 0.14, 0.16, BODY, 0, -0.02, 0.22, { rx: -0.05 });
    box(g, 0.052, 0.06, 0.22, BODY, 0, -0.075, 0.38, { rx: 0.18 });
    box(g, 0.052, 0.06, 0.02, DARK, 0, -0.1, 0.49);
    box(g, 0.056, 0.03, 0.12, MID, 0, 0.075, 0.26);

    // Griff + Abzug
    box(g, 0.05, 0.12, 0.07, DARK, 0, -0.075, 0.10, { rx: 0.25 });
    row(3, (i) => box(g, 0.052, 0.005, 0.06, MID, 0, -0.04 - i * 0.026, 0.09 + i * 0.007, { rx: 0.25, edge: null }));
    box(g, 0.018, 0.008, 0.07, DARK, 0, -0.05, 0.02);
    box(g, 0.012, 0.03, 0.01, MID, 0, -0.03, 0.01, { edge: null });

    // Zweibein eingeklappt
    box(g, 0.01, 0.01, 0.22, MID, 0.033, -0.01, -0.60, { rx: 0.05, edge: null });
    box(g, 0.01, 0.01, 0.22, MID, -0.033, -0.01, -0.60, { rx: 0.05, edge: null });
    return [0, 0.06, -0.96];
}
// ---------- Messer: 6 Typen (Auswahl im Inventar). Spitze zeigt nach vorn (-z), Griff liegt um z = 0 ----------
// Klingen sind jetzt echte Profile (THREE.Shape -> ExtrudeGeometry) statt Boxen: so gibt es echte Krümmung, Bauch, Spitzen und Löcher.
// Profil-Koordinaten: x = Länge nach vorn, y = oben. Mit ry = +PI/2 wird x zu -z (nach vorn), die Dicke läuft entlang x.
function extrudeShape(g, shape, depth, color, x, y, z, { ry = Math.PI / 2, rx = 0, rz = 0, bevel = 0.0012, edge = 0xdde3ee, accent = false } = {}) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 1, curveSegments: 20 });
    geo.translate(0, 0, -depth / 2);
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), edgeMat(edge)));
    g.add(m);
    return accent ? markAccent(m, color) : m;
}
// Punkt auf einer kubischen Bézierkurve (für Zähne/Kerben entlang einer Klingenkante)
function bez(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
}
function bezTan(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]),
            3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1])];
}

function knifeCombat(g) {
    const STEEL = 0xb9c0cc, DARK = 0x15151b, MID = 0x2e2e3b, CYAN = 0x00f0ff;
    const s = new THREE.Shape();                                              // Drop-Point: gerader Rücken, runder Bauch
    s.moveTo(0, 0.032); s.lineTo(0.27, 0.032);
    s.bezierCurveTo(0.34, 0.032, 0.39, 0.016, 0.415, -0.006);
    s.bezierCurveTo(0.37, -0.034, 0.30, -0.036, 0.2, -0.032);
    s.lineTo(0, -0.03); s.closePath();
    extrudeShape(g, s, 0.011, STEEL, 0, 0.0, -0.095);
    const f = new THREE.Shape();                                              // Hohlschliff (Neon-Einlage)
    f.moveTo(0.03, 0.012); f.bezierCurveTo(0.14, 0.014, 0.26, 0.012, 0.34, 0.0); f.bezierCurveTo(0.24, -0.012, 0.12, -0.014, 0.03, -0.012); f.closePath();
    extrudeShape(g, f, 0.0135, CYAN, 0, 0.0, -0.095, { edge: null, bevel: 0, accent: true });
    box(g, 0.016, 0.012, 0.25, MID, 0, 0.036, -0.225, { edge: null });        // Rücken
    row(7, (i) => box(g, 0.018, 0.008, 0.012, DARK, 0, 0.0405, -0.14 - i * 0.03, { edge: null })); // Rückenzähne
    box(g, 0.05, 0.03, 0.016, DARK, 0, 0.0, -0.095, { edge: 0x4a4a5e });
    box(g, 0.03, 0.044, 0.15, DARK, 0, -0.004, -0.005, { edge: 0x4a4a5e });
    row(4, (i) => box(g, 0.032, 0.006, 0.01, MID, 0, -0.03, -0.06 + i * 0.035, { edge: null })); // Fingerrillen
    box(g, 0.034, 0.048, 0.02, MID, 0, -0.004, 0.08, { edge: null });
    return [0, 0, -0.5];
}

function knifeBayonet(g) {
    const STEEL = 0xc4cbd6, DARK = 0x15151b, MID = 0x2e2e3b, ORG = 0xff7a00;
    const s = new THREE.Shape();                                              // Clip-Point mit abfallender Spitze
    s.moveTo(0, 0.036); s.lineTo(0.27, 0.036);
    s.bezierCurveTo(0.35, 0.036, 0.41, 0.02, 0.45, -0.012);
    s.bezierCurveTo(0.39, -0.034, 0.30, -0.038, 0.2, -0.036);
    s.lineTo(0, -0.034); s.closePath();
    extrudeShape(g, s, 0.012, STEEL, 0, 0.0, -0.095);
    const f = new THREE.Shape();
    f.moveTo(0.03, 0.006); f.bezierCurveTo(0.14, 0.01, 0.26, 0.008, 0.36, -0.01); f.bezierCurveTo(0.26, -0.016, 0.14, -0.014, 0.03, -0.01); f.closePath();
    extrudeShape(g, f, 0.0145, ORG, 0, 0.0, -0.095, { edge: null, bevel: 0, accent: true });
    box(g, 0.014, 0.022, 0.14, MID, 0, 0.044, -0.36, { edge: null });
    row(8, (i) => box(g, 0.016, 0.014, 0.012, DARK, 0, 0.05, -0.12 - i * 0.025, { edge: null })); // Sägezähne
    box(g, 0.05, 0.03, 0.016, DARK, 0, 0.0, -0.095);
    torus(g, 0.016, 0.004, MID, 0, -0.025, -0.095, { seg: 14 });                                // Öse
    box(g, 0.032, 0.046, 0.15, DARK, 0, -0.004, -0.005);
    row(5, (i) => box(g, 0.034, 0.048, 0.008, MID, 0, -0.004, -0.06 + i * 0.027, { edge: null }));
    cyl(g, 0.026, 0.03, MID, 0, -0.004, 0.09, 'z');
    return [0, 0, -0.545];
}

// Karambit: echte Sichelklinge (Rücken außen, Schneide innen), Fingerring, Wicklung. Der ganze Körper hängt an einem Drehpunkt
// im Fingerring (userData.spin) - die Inspect-Animation wirbelt das Messer um den Ring.
function knifeKarambit(g) {
    const STEEL = 0xbfc6d2, DARK = 0x15151b, MID = 0x2e2e3b, MAG = 0xff2bd6;
    const RING = [0, -0.014, 0.12];
    const spin = new THREE.Group(); spin.position.set(RING[0], RING[1], RING[2]); spin.userData.spin = true;
    const h = new THREE.Group(); h.position.set(-RING[0], -RING[1], -RING[2]); spin.add(h); g.add(spin);

    // Klinge: P0 -> Spitze entlang des Rückens, zurück entlang der Schneide
    const S0 = [0, 0.03], S1 = [0.10, 0.034], S2 = [0.22, -0.02], S3 = [0.22, -0.17];
    const s = new THREE.Shape();
    s.moveTo(S0[0], S0[1]);
    s.bezierCurveTo(S1[0], S1[1], S2[0], S2[1], S3[0], S3[1]);
    s.lineTo(0.175, -0.245);                                                         // nadelfeine Spitze, nach hinten gebogen
    s.bezierCurveTo(0.17, -0.13, 0.11, -0.01, 0.0, -0.014);
    s.closePath();
    extrudeShape(h, s, 0.011, STEEL, 0, 0, -0.065, { bevel: 0.0013 });
    const f = new THREE.Shape();                                                      // Einlage entlang der Krümmung
    f.moveTo(0.02, 0.018); f.bezierCurveTo(0.10, 0.022, 0.205, -0.02, 0.205, -0.15);
    f.bezierCurveTo(0.185, -0.05, 0.10, 0.0, 0.02, 0.004); f.closePath();
    extrudeShape(h, f, 0.0135, MAG, 0, 0, -0.065, { edge: null, bevel: 0, accent: true });
    // Kerben auf dem Rücken
    row(5, (i) => {
        const t = 0.12 + i * 0.1, p = bez(S0, S1, S2, S3, t), tg = bezTan(S0, S1, S2, S3, t);
        box(h, 0.014, 0.01, 0.012, DARK, 0, p[1] + 0.003, -0.065 - p[0], { rx: Math.atan2(tg[1], tg[0]), edge: null });
    });
    // Griff (leicht gekrümmt nach hinten-unten) + Wicklung + Ring
    box(h, 0.028, 0.052, 0.13, DARK, 0, -0.002, 0.0);
    box(h, 0.026, 0.05, 0.05, DARK, 0, -0.012, 0.085, { rx: -0.35 });
    row(5, (i) => box(h, 0.03, 0.054, 0.007, MID, 0, -0.002, -0.045 + i * 0.026, { edge: null }));
    box(h, 0.034, 0.06, 0.016, MID, 0, 0.0, -0.062);                                // Zwinge
    torus(h, 0.036, 0.0075, MID, 0, -0.014, 0.12, { ry: Math.PI / 2, seg: 24 });      // Fingerring
    torus(h, 0.036, 0.0035, 0xbfc6d2, 0, -0.014, 0.12, { ry: Math.PI / 2, seg: 24 });
    neon(h, 0.004, 0.012, 0.09, MAG, 0.0145, 0.0, 0.0);
    neon(h, 0.004, 0.012, 0.09, MAG, -0.0145, 0.0, 0.0);
    return [0, -0.245, -0.24];
}

// Butterfly (Balisong): Klinge + zwei Griffhälften mit Lochung, die sich um den Drehpunkt klappen lassen.
// Die Griffhälften sind eigene Gruppen (userData.flip = 'A' / 'B'), die Inspect-Animation klappt sie auf.
function knifeButterfly(g) {
    const STEEL = 0xc4cbd6, DARK = 0x15151b, MID = 0x2e2e3b, YEL = 0xffcc00;
    const PZ = -0.05;                                                                // Drehpunkt (z)
    // Klinge (steht fest): Clip-Point mit Bauch, Daumenloch und Einlage
    const b = new THREE.Shape();
    b.moveTo(0, 0.02); b.lineTo(0.07, 0.027);
    b.bezierCurveTo(0.2, 0.036, 0.3, 0.022, 0.345, -0.014);
    b.bezierCurveTo(0.29, -0.034, 0.2, -0.032, 0.07, -0.027);
    b.lineTo(0, -0.02); b.closePath();
    const hole = new THREE.Path(); hole.absarc(0.085, 0.0, 0.0075, 0, Math.PI * 2, true); b.holes.push(hole);
    extrudeShape(g, b, 0.0095, STEEL, 0, 0, PZ, { bevel: 0.0011 });
    const f = new THREE.Shape();
    f.moveTo(0.12, 0.005); f.bezierCurveTo(0.2, 0.012, 0.28, 0.004, 0.32, -0.012); f.bezierCurveTo(0.26, -0.014, 0.19, -0.012, 0.12, -0.004); f.closePath();
    extrudeShape(g, f, 0.0118, YEL, 0, 0, PZ, { edge: null, bevel: 0, accent: true });
    box(g, 0.012, 0.014, 0.1, MID, 0, 0.03, PZ - 0.12, { edge: null });              // Rücken-Verstärkung
    cyl(g, 0.0065, 0.075, MID, 0, 0.0, PZ, 'x');                                     // Drehpunkt-Bolzen
    cyl(g, 0.0045, 0.082, 0xd8dee8, 0, 0.0, PZ, 'x');
    // Griffhälften
    for (const side of [1, -1]) {
        const grp = new THREE.Group(); grp.position.set(0, 0, PZ); grp.userData.flip = side > 0 ? 'A' : 'B'; g.add(grp);
        const p = new THREE.Shape();                                                 // Länge 0.215, abgerundete Enden, leicht taillierte Form
        p.moveTo(0.0, 0.016); p.lineTo(0.01, 0.0215);
        p.bezierCurveTo(0.08, 0.026, 0.15, 0.022, 0.2, 0.02);
        p.quadraticCurveTo(0.222, 0.018, 0.222, 0.0); p.quadraticCurveTo(0.222, -0.018, 0.2, -0.02);
        p.bezierCurveTo(0.15, -0.022, 0.08, -0.026, 0.01, -0.0215); p.lineTo(0.0, -0.016); p.closePath();
        for (const cx of [0.05, 0.1, 0.15]) {                                        // Lochung (Skeletonized)
            const o = new THREE.Path();
            o.absellipse(cx, 0, 0.0185, 0.0085, 0, Math.PI * 2, true); p.holes.push(o);
        }
        extrudeShape(grp, p, 0.0105, 0x20202a, side * 0.0165, 0, 0, { ry: -Math.PI / 2, bevel: 0.001, edge: 0x4a4a5e });
        neon(grp, 0.004, 0.005, 0.2, YEL, side * 0.0225, 0.0215, 0.11);
        row(4, (i) => box(grp, 0.014, 0.034, 0.006, MID, side * 0.0165, 0.0, 0.17 + i * 0.012, { edge: null }));
        box(grp, 0.012, 0.03, 0.016, MID, side * 0.0165, 0.0, 0.01);                // Verschluss am Drehpunkt
        cyl(grp, 0.0055, 0.014, 0xd8dee8, side * 0.0165, 0.0, 0.215, 'x');          // Endbolzen
    }
    return [0, 0, PZ - 0.345];
}

function knifeDagger(g) {
    const STEEL = 0xd0d6e0, DARK = 0x15151b, MID = 0x2e2e3b, GOLD = 0xd9a521, RED = 0xff3355;
    const s = new THREE.Shape();                                              // beidseitig geschliffen, schlanke Spitze
    s.moveTo(0, 0.027);
    s.bezierCurveTo(0.12, 0.027, 0.27, 0.017, 0.41, 0.0);
    s.bezierCurveTo(0.27, -0.017, 0.12, -0.027, 0, -0.027); s.closePath();
    extrudeShape(g, s, 0.011, STEEL, 0, 0, -0.105);
    box(g, 0.0135, 0.008, 0.34, 0xa8b0bd, 0, 0.0, -0.275, { edge: null });     // Mittelgrat
    markAccent(box(g, 0.004, 0.006, 0.2, RED, 0.007, 0.011, -0.25, { edge: null }), RED);
    markAccent(box(g, 0.004, 0.006, 0.2, RED, -0.007, 0.011, -0.25, { edge: null }), RED);
    markAccent(box(g, 0.004, 0.006, 0.2, RED, 0.007, -0.011, -0.25, { edge: null }), RED);
    markAccent(box(g, 0.004, 0.006, 0.2, RED, -0.007, -0.011, -0.25, { edge: null }), RED);
    box(g, 0.1, 0.022, 0.016, GOLD, 0, 0.0, -0.105);                                              // Parierstange
    box(g, 0.014, 0.034, 0.02, GOLD, 0.056, 0.0, -0.105);
    box(g, 0.014, 0.034, 0.02, GOLD, -0.056, 0.0, -0.105);
    box(g, 0.026, 0.034, 0.16, DARK, 0, 0.0, -0.015);
    row(8, (i) => box(g, 0.028, 0.036, 0.007, MID, 0, 0.0, -0.08 + i * 0.019, { edge: null }));   // Wicklung
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), mat(GOLD));
    knob.position.set(0, 0, 0.09); knob.userData.body = true; knob.userData.baseColor = GOLD; g.add(knob);
    return [0, 0, -0.515];
}

function knifeMachete(g) {
    const STEEL = 0xaab2bf, DARK = 0x15151b, MID = 0x2e2e3b, GRN = 0x39ff14;
    const s = new THREE.Shape();                                              // breite Klinge mit Bauch und abfallender Spitze
    s.moveTo(0, 0.045); s.lineTo(0.4, 0.045);
    s.bezierCurveTo(0.54, 0.05, 0.645, 0.024, 0.695, -0.038);
    s.bezierCurveTo(0.6, -0.086, 0.5, -0.07, 0.4, -0.06);
    s.lineTo(0, -0.055); s.closePath();
    extrudeShape(g, s, 0.012, STEEL, 0, 0.0, -0.115);
    const f = new THREE.Shape();
    f.moveTo(0.04, 0.012); f.lineTo(0.42, 0.012); f.bezierCurveTo(0.52, 0.012, 0.58, -0.004, 0.62, -0.03); f.bezierCurveTo(0.5, -0.03, 0.42, -0.026, 0.04, -0.024); f.closePath();
    extrudeShape(g, f, 0.0145, GRN, 0, 0.0, -0.115, { edge: null, bevel: 0, accent: true });
    box(g, 0.02, 0.016, 0.45, MID, 0, 0.05, -0.34, { edge: null });                               // dicker Rücken
    box(g, 0.06, 0.05, 0.016, DARK, 0, -0.01, -0.115);
    box(g, 0.034, 0.05, 0.19, DARK, 0, -0.005, -0.01);
    row(3, (i) => markAccent(cyl(g, 0.007, 0.04, GRN, 0, -0.005, -0.06 + i * 0.06, 'x'), GRN));    // Nieten
    box(g, 0.038, 0.058, 0.02, MID, 0, -0.005, 0.1);
    torus(g, 0.016, 0.003, MID, 0, -0.005, 0.12, { seg: 12 });
    return [0, -0.03, -0.81];
}

export const KNIFE_TYPES = [
    { id: 'combat',    name: 'Kampfmesser', build: knifeCombat },
    { id: 'bayonet',   name: 'Bajonett',    build: knifeBayonet },
    { id: 'karambit',  name: 'Karambit',    build: knifeKarambit },
    { id: 'butterfly', name: 'Butterfly',   build: knifeButterfly },
    { id: 'dagger',    name: 'Dolch',       build: knifeDagger },
    { id: 'machete',   name: 'Machete',     build: knifeMachete }
];
let knifeVariant = 0;
export const getKnifeVariant = () => knifeVariant;
// Setzt den Messertyp (für neu gebaute Modelle). Gibt true zurück, wenn er sich geändert hat.
export function setKnifeVariant(i) {
    const v = Number.isInteger(i) && i >= 0 && i < KNIFE_TYPES.length ? i : 0;
    if (v === knifeVariant) return false;
    knifeVariant = v;
    return true;
}
function buildKnifeModel(g) { return KNIFE_TYPES[knifeVariant].build(g); }

// ---------- Waffentypen ----------
// automatic  = true: Dauerfeuer bei gehaltener Feuertaste (sonst ein Schuss pro Klick)
// infiniteAmmo = false: Magazin muss nachgeladen werden. reserveAmmo: Infinity = unbegrenzte Reserve (man kann
//   immer nachladen, aber das Magazin leert sich); eine Zahl = begrenzte Reserve. infiniteAmmo: true = nie nachladen.
// aimFov = Sichtfeld beim Zielen (Rechtsklick), aimPos = Waffenposition beim Zielen (Visier in Bildmitte),
// aimSpeed = Zielgeschwindigkeit, aimMoveFactor = Lauftempo beim Zielen, scopeOverlay = Zielfernrohr-Ansicht
// unlockLevel = ab diesem Spieler-Level nutzbar; pellets/spread = Schrot (mehrere Strahlen pro Schuss, Streuung in rad)
// drawTime = Dauer der Zieh-Animation in Sekunden (Waffe kann währenddessen nicht schießen/zielen)
// color      = Neon-Farbe für Tracer, Einschlagsfunken, Bullet Holes, Mündungsfeuer
// kick/kickRot = Rückstoß (Rückwärtsversatz / Hochschlag in rad); holeSize = Größe des Einschussloches
export const WEAPON_CONFIGS = [
    // Reihenfolge 0..6 bleibt fest (Skins/Spielstände in data/progress.json hängen an den Indizes!), Messer = 6.
    {
        name: 'AK-47', price: 2700, team: 'T', cat: 'rifle', damage: 36, fireCooldown: 0.1, automatic: true, armorPen: 0.775,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2500, infiniteAmmo: false,
        color: 0xffa53a, tracerWidth: 0.03, tracerLife: 0.09, holeSize: 0.28,
        kick: 0.07, kickRot: 0.065,
        aimFov: 55, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        buildModel: buildAK47Model
    },
    {
        name: 'Desert Eagle', price: 700, team: 'both', cat: 'pistol', damage: 53, fireCooldown: 0.225, sidearm: true, armorPen: 0.938,
        magSize: 7, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0xffd27a, tracerWidth: 0.03, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.16, kickRot: 0.24,
        aimFov: 60, aimPos: [0, -0.105, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.36, unlockLevel: 1,
        buildModel: buildDesertEagleModel
    },
    {
        name: 'AWP', price: 4750, team: 'both', cat: 'rifle', damage: 115, fireCooldown: 1.46, longGun: true, armorPen: 0.975,
        magSize: 5, reserveAmmo: Infinity, reloadDuration: 3700, infiniteAmmo: false,
        color: 0x9be9ff, tracerWidth: 0.06, tracerLife: 0.28, holeSize: 0.46,
        kick: 0.2, kickRot: 0.22,
        aimFov: 18, aimPos: [0, -0.15, -0.40], aimSpeed: 7, aimMoveFactor: 0.5, scopeOverlay: true, drawTime: 0.70, unlockLevel: 1,
        buildModel: buildAWPModel
    },
    {
        name: 'MP5-SD', price: 1500, team: 'both', cat: 'smg', damage: 27, fireCooldown: 0.075, automatic: true, armorPen: 0.62,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2300, infiniteAmmo: false,
        color: 0x00f0ff, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.035, kickRot: 0.035,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 11, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        buildModel: buildMp5Model
    },
    {
        name: 'Nova', price: 1050, team: 'CT', cat: 'shotgun', damage: 13, pellets: 8, spread: 0.055, fireCooldown: 0.88, longGun: true, armorPen: 0.5,
        magSize: 8, reserveAmmo: Infinity, reloadDuration: 2600, infiniteAmmo: false,
        color: 0xff7a00, tracerWidth: 0.02, tracerLife: 0.08, holeSize: 0.16,
        kick: 0.16, kickRot: 0.14,
        aimFov: 65, aimPos: [0, -0.13, -0.38], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.50, unlockLevel: 1,
        buildModel: buildNovaModel
    },
    {
        name: 'R8 Revolver', price: 600, team: 'both', cat: 'pistol', damage: 55, fireCooldown: 0.5, sidearm: true, armorPen: 0.938,
        magSize: 8, reserveAmmo: Infinity, reloadDuration: 2100, infiniteAmmo: false,
        color: 0xff3355, tracerWidth: 0.045, tracerLife: 0.16, holeSize: 0.3,
        kick: 0.12, kickRot: 0.15,
        aimFov: 50, aimPos: [0, -0.098, -0.36], aimSpeed: 10, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.38, unlockLevel: 1,
        buildModel: buildR8Model
    },
    {
        // Nahkampf: man startet jede Runde nur damit (Slot 3). melee = Reichweite in Metern, kein Magazin, kein Zielen
        name: 'Knife', price: 0, team: 'both', cat: 'knife', damage: 40, fireCooldown: 0.55, melee: 2.7, armorPen: 0,
        magSize: 1, reserveAmmo: Infinity, reloadDuration: 1000, infiniteAmmo: true,
        color: 0xffffff, tracerWidth: 0.01, tracerLife: 0.05, holeSize: 0.1,
        kick: -0.22, kickRot: -0.95, recoilDecay: 5.5,
        aimFov: 75, aimPos: [0.12, -0.2, -0.45], aimSpeed: 12, aimMoveFactor: 1, scopeOverlay: false, drawTime: 0.28, unlockLevel: 1,
        buildModel: buildKnifeModel
    },
    {
        name: 'Glock-18', price: 200, team: 'T', cat: 'pistol', damage: 30, fireCooldown: 0.15, sidearm: true, armorPen: 0.47,
        magSize: 20, reserveAmmo: Infinity, reloadDuration: 2000, infiniteAmmo: false,
        color: 0xffd24a, tracerWidth: 0.026, tracerLife: 0.1, holeSize: 0.24,
        kick: 0.06, kickRot: 0.06,
        aimFov: 60, aimPos: [0, -0.105, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.30, unlockLevel: 1,
        buildModel: buildGlockModel
    },
    {
        name: 'USP-S', price: 200, team: 'CT', cat: 'pistol', damage: 35, fireCooldown: 0.17, sidearm: true, armorPen: 0.505,
        magSize: 12, reserveAmmo: Infinity, reloadDuration: 2100, infiniteAmmo: false,
        color: 0x8ae6ff, tracerWidth: 0.026, tracerLife: 0.1, holeSize: 0.24,
        kick: 0.07, kickRot: 0.07,
        aimFov: 58, aimPos: [0, -0.108, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        buildModel: buildUspModel
    },
    {
        name: 'P250', price: 300, team: 'both', cat: 'pistol', damage: 38, fireCooldown: 0.12, sidearm: true, armorPen: 0.64,
        magSize: 13, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0x7affd4, tracerWidth: 0.026, tracerLife: 0.1, holeSize: 0.24,
        kick: 0.08, kickRot: 0.08,
        aimFov: 58, aimPos: [0, -0.11, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        buildModel: buildP250Model
    },
    {
        name: 'M4A4', price: 3100, team: 'CT', cat: 'rifle', damage: 33, fireCooldown: 0.09, automatic: true, armorPen: 0.70,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x7fd9ff, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.06,
        aimFov: 60, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        buildModel: buildM4A4Model
    },
    {
        name: 'M4A1-S', price: 2900, team: 'CT', cat: 'rifle', damage: 38, fireCooldown: 0.1, automatic: true, armorPen: 0.70,
        magSize: 20, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x9bdcff, tracerWidth: 0.024, tracerLife: 0.1, holeSize: 0.26,
        kick: 0.05, kickRot: 0.05,
        aimFov: 60, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        buildModel: buildM4A1SModel
    },
    {
        name: 'Galil AR', price: 1800, team: 'T', cat: 'rifle', damage: 30, fireCooldown: 0.09, automatic: true, armorPen: 0.775,
        magSize: 35, reserveAmmo: Infinity, reloadDuration: 2800, infiniteAmmo: false,
        color: 0xffa53a, tracerWidth: 0.03, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.06,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 10, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.42, unlockLevel: 1,
        buildModel: buildGalilModel
    },
    {
        name: 'AUG', price: 3300, team: 'CT', cat: 'rifle', damage: 28, fireCooldown: 0.09, automatic: true, armorPen: 0.90,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x8ad9ff, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.06, kickRot: 0.05,
        aimFov: 20, aimPos: [0, -0.15, -0.40], aimSpeed: 8, aimMoveFactor: 0.6, scopeOverlay: true, drawTime: 0.45, unlockLevel: 1,
        buildModel: buildAugModel
    },
    {
        name: 'SG 553', price: 3000, team: 'T', cat: 'rifle', damage: 30, fireCooldown: 0.09, automatic: true, armorPen: 0.90,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0xff9a2a, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.055,
        aimFov: 20, aimPos: [0, -0.15, -0.40], aimSpeed: 8, aimMoveFactor: 0.6, scopeOverlay: true, drawTime: 0.45, unlockLevel: 1,
        buildModel: buildSg553Model
    },
    {
        name: 'MAC-10', price: 1050, team: 'T', cat: 'smg', damage: 29, fireCooldown: 0.075, automatic: true, armorPen: 0.575,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0xff7a1a, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.035, kickRot: 0.035,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        buildModel: buildMac10Model
    },
    {
        name: 'MP9', price: 1250, team: 'CT', cat: 'smg', damage: 26, fireCooldown: 0.07, automatic: true, armorPen: 0.60,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0x8affb0, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.03, kickRot: 0.03,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        buildModel: buildMp9Model
    },
    {
        name: 'P90', price: 2350, team: 'both', cat: 'smg', damage: 26, fireCooldown: 0.07, automatic: true, armorPen: 0.69,
        magSize: 50, reserveAmmo: Infinity, reloadDuration: 3200, infiniteAmmo: false,
        color: 0x00f0ff, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.035, kickRot: 0.03,
        aimFov: 60, aimPos: [0, -0.15, -0.32], aimSpeed: 11, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.4, unlockLevel: 1,
        buildModel: buildP90Model
    },
    {
        name: 'XM1014', price: 2000, team: 'both', cat: 'shotgun', damage: 13, pellets: 6, spread: 0.06, fireCooldown: 0.25, longGun: true, armorPen: 0.80,
        magSize: 7, reserveAmmo: Infinity, reloadDuration: 3200, infiniteAmmo: false,
        color: 0xff7a00, tracerWidth: 0.02, tracerLife: 0.08, holeSize: 0.16,
        kick: 0.16, kickRot: 0.14,
        aimFov: 65, aimPos: [0, -0.13, -0.38], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.50, unlockLevel: 1,
        buildModel: buildXm1014Model
    },
    {
        name: 'SSG 08', price: 1700, team: 'both', cat: 'rifle', damage: 88, fireCooldown: 1.5, longGun: true, armorPen: 0.85,
        magSize: 10, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x9bdcff, tracerWidth: 0.045, tracerLife: 0.2, holeSize: 0.38,
        kick: 0.14, kickRot: 0.18,
        aimFov: 25, aimPos: [0, -0.15, -0.40], aimSpeed: 8, aimMoveFactor: 0.6, scopeOverlay: true, drawTime: 0.60, unlockLevel: 1,
        buildModel: buildSsg08Model
    }
];

export const KNIFE_INDEX = 6;   // Messer in WEAPON_CONFIGS (Reihenfolge 0..6 bleibt für Skins/Spielstände fest)

// Gemeinsame Waffen-Kategorien für Kaufmenü und Loadout. Beide Seiten lesen dieselbe Liste,
// damit ein neuer Waffenindex nicht nur in einer der beiden Ansichten auftaucht.
export const BUY_CATEGORIES = [
    { name: 'PISTOLS', items: [7, 8, 9, 1, 5] },          // Glock-18, USP-S, P250, Desert Eagle, R8
    { name: 'MID-TIER', items: [15, 16, 3, 17, 4, 18] },  // MAC-10, MP9, MP5-SD, P90, Nova, XM1014
    { name: 'RIFLES', items: [0, 10, 11, 12, 13, 14, 19, 2] } // AK-47, M4A4, M4A1-S, Galil, AUG, SG 553, SSG 08, AWP
];

// ---------- Einzelne Waffe ----------
const BASE_POS = new THREE.Vector3(0.28, -0.27, -0.62); // CS2-Viewmodel: etwas tiefer und weiter weg
// Einstellungen für die Ego-Waffe (aus dem Einstellungsmenü): sichtbar, Linkshänder, Verschiebung, Größe
export const viewSettings = { visible: true, left: false, x: 0, y: 0, z: 0, scale: 1,
    crouch: 0, slide: 0 }; // crouch 0..1 (Duck-Fortschritt) und slide 0/1 kommen jeden Frame aus main.js
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const bump = (p, c, w) => Math.exp(-(((p - c) / w) ** 2)); // glockenförmiger Impuls um c
const _tmpColor = new THREE.Color();
// Posen-Folge auswerten: keys = [[p, x, y, z, rx, ry, rz], ...]. Zwischen den Posen verläuft jede Achse als
// kubische Hermite-Kurve (Fritsch-Carlson-Tangenten): die Geschwindigkeit bleibt stetig und nichts überschwingt -
// die Waffe schwingt ruhig von Pose zu Pose, statt an jeder Pose zu stocken.
const _keyOut = [0, 0, 0, 0, 0, 0];
function sampleKeys(keys, p) {
    const n = keys.length;
    p = Math.min(1, Math.max(0, p));
    let i = 0;
    while (i < n - 2 && p > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1];
    const h = b[0] - a[0];
    const t = h > 0 ? (p - a[0]) / h : 0, t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const prev = keys[Math.max(0, i - 1)], next = keys[Math.min(n - 1, i + 2)];
    const slope = (u, v, j) => (v[0] > u[0] ? (v[j] - u[j]) / (v[0] - u[0]) : 0);
    for (let j = 1; j <= 6; j++) {
        let m0 = i > 0 ? 0.5 * (slope(prev, a, j) + slope(a, b, j)) : 0;
        let m1 = i + 1 < n - 1 ? 0.5 * (slope(a, b, j) + slope(b, next, j)) : 0;
        const delta = h > 0 ? (b[j] - a[j]) / h : 0;
        const s0 = delta !== 0 ? m0 / delta : 0, s1 = delta !== 0 ? m1 / delta : 0;
        if (delta === 0 || s0 < 0 || s1 < 0) { m0 = 0; m1 = 0; }        // Richtungswechsel: ohne Überschwingen halten
        else {
            const sum = s0 * s0 + s1 * s1;
            if (sum > 9) { const f = 3 / Math.sqrt(sum); m0 = f * s0 * delta; m1 = f * s1 * delta; }
        }
        _keyOut[j - 1] = h00 * a[j] + h10 * h * m0 + h01 * b[j] + h11 * h * m1;
    }
    return _keyOut; // gemeinsam genutzt: sofort auslesen, keine Referenz über den Frame hinaus behalten
}

export class Weapon {
    constructor(camera, scene, config, onAmmoChange = null) {
        this.camera = camera;
        this.scene = scene;
        this.onAmmoChange = onAmmoChange; // callback(this) - bei jeder Munitions-/Reload-Änderung

        this.name = config.name;
        this.damage = config.damage;
        this.color = config.color;
        this.tracerWidth = config.tracerWidth;
        this.tracerLife = config.tracerLife;
        this.holeSize = config.holeSize;
        this.kick = config.kick;
        this.kickRot = config.kickRot;
        this.fireCooldown = config.fireCooldown;
        this.lastShotTime = -Infinity;
        this.baseColor = config.color;
        this.unlockLevel = config.unlockLevel ?? 1;
        this.unlocked = this.unlockLevel <= 1;
        this.melee = config.melee ?? 0;               // >0: Nahkampf (Reichweite in m)
        this.recoilDecay = config.recoilDecay ?? 10;
        this.pellets = config.pellets ?? 1;
        this.spread = config.spread ?? 0;
        this.rainbow = false;
        this._hue = 0;

        // --- Munitionssystem ---
        this.magSize = config.magSize;
        this.ammoInMag = this.magSize;
        this.reserveAmmo = config.reserveAmmo;
        this.maxReserve = config.reserveAmmo;   // Startwert, für refill() beim Respawn
        this.automatic = config.automatic ?? false;
        this.longGun = !!config.longGun;   // lange Waffe (AWP/Shotgun): ruhigere Inspect-Pose
        this.sidearm = !!config.sidearm;   // Pistole/Revolver: eigene Inspect-Pose
        this.lastDryTime = -Infinity;
        this._reloadTimer = null;
        this.isReloading = false;
        this.reloadDuration = config.reloadDuration;
        this.infiniteAmmo = config.infiniteAmmo ?? false;

        // --- Animationszustand (wird in update() abgebaut) ---
        this.recoil = 0;       // 0..1
        this.dryNudge = 0;     // "Klick" bei leerem Magazin
        this.reloadSink = 0;   // 0..1, Waffe wird beim Nachladen abgesenkt
        this._inspectT = -1; this._inspectDur = 3; this._spinNode = null; this._flipA = null; this._flipB = null;
        this._inspectPose = [0, 0, 0, 0, 0, 0, 0, 0, 0]; // beim Abbruch eingefrorene Pose (blendet weich aus)
        this._inspectBlend = 0;
        this._reloadStart = 0; this._crouchPrev = 0; this._crouchVel = 0; this._slideBlend = 0;
        this.flashTimer = 0;

        // --- Zielen (ADS) ---
        this.aimFov = config.aimFov;
        this.aimPos = new THREE.Vector3(...config.aimPos);
        this.aimSpeed = config.aimSpeed;
        this.aimMoveFactor = config.aimMoveFactor;
        this.scopeOverlay = config.scopeOverlay;
        this.drawTime = config.drawTime ?? 0.4;
        this.drawT = 1;        // 0..1 Fortschritt der Zieh-Animation (1 = fertig gezogen)
        this.emitEvent = null; // Callback(type) für Sounds: 'shoot','dry','reloadStart','reloadMid','reloadEnd'
        this._midTimer = null;
        this.aiming = false;   // Wunsch: Rechtsklick gehalten
        this.aimT = 0;         // 0..1 linearer Fortschritt
        this.aimE = 0;         // 0..1 geglättet (für Position/FOV)
        this.active = false;   // vom WeaponManager gesetzt (aktuell ausgerüstet)

        this.buildModel = config.buildModel;
        this.weaponGroup = new THREE.Group();
        const m = config.buildModel(this.weaponGroup);
        this._modelParts = this.weaponGroup.children.slice();
        this.weaponGroup.position.copy(BASE_POS);
        this.weaponGroup.visible = false; // WeaponManager blendet die aktive Waffe ein

        // Mündungspunkt (für Tracer-Start) + Mündungsfeuer (einmal gebaut, dann nur ein/aus)
        this.muzzle = new THREE.Object3D();
        this.muzzle.position.set(m[0], m[1], m[2]);
        this.weaponGroup.add(this.muzzle);
        this.flash = this._buildFlash(config.color);
        this.muzzle.add(this.flash);

        // Alle Akzent-Meshes einsammeln (per Skin umfärbbar)
        this.accentMeshes = [];
        this.weaponGroup.traverse((o) => { if (o.userData && o.userData.accent !== undefined) this.accentMeshes.push(o); });

        // Körperteile für Skin-Muster: Originalmaterial merken, UVs in Metern berechnen
        this.skin = null;
        this.bodyMeshes = [];
        this.weaponGroup.traverse((o) => {
            if (o.isMesh && o.userData && o.userData.body) {
                o.userData.baseMat = o.material;
                projectSkinUVs(o);
                this.bodyMeshes.push(o);
            }
        });

        this.camera.add(this.weaponGroup);
        this._notifyAmmoChange();
    }

    // Modell neu bauen (Messertyp gewechselt): alte Teile entfernen, neues Modell + Mündungspunkt, Skin neu anwenden
    rebuildModel() {
        for (const o of this._modelParts) this.weaponGroup.remove(o);
        const tmp = new THREE.Group();
        const m = this.buildModel(tmp);
        this._modelParts = tmp.children.slice();
        for (const o of this._modelParts) this.weaponGroup.add(o);
        this.muzzle.position.set(m[0], m[1], m[2]);
        this.accentMeshes = [];
        this.weaponGroup.traverse((o) => { if (o.userData && o.userData.accent !== undefined) this.accentMeshes.push(o); });
        this.bodyMeshes = [];
        for (const part of this._modelParts) part.traverse((o) => {
            if (o.isMesh && o.userData && o.userData.body) {
                o.userData.baseMat = o.material;
                projectSkinUVs(o);
                this.bodyMeshes.push(o);
            }
        });
        this.setSkin(this.skin);
    }

    // Skin anwenden (Objekt aus skins.js): Muster auf der ganzen Waffe + Akzentfarbe. null/Standard = Originaldesign
    setSkin(skin) {
        this.skin = skin || null;
        this.rainbow = !!(skin && skin.rainbow);
        this._recolor(skin ? (skin.accent ?? null) : null);
        const patterned = !!(skin && skin.pattern);
        for (const m of this.bodyMeshes) {
            m.material = patterned ? weaponSkinMaterial(skin, shadeForColor(m.userData.baseColor)) : m.userData.baseMat;
        }
    }

    _recolor(hexOrNull) {
        for (const m of this.accentMeshes) m.material.color.setHex(hexOrNull ?? m.userData.accent);
        const c = hexOrNull ?? this.baseColor;
        this.color = c; // Tracer, Einschusslöcher, Funken
        for (const fm of this.flashTintMats) fm.color.setHex(c);
    }

    _buildFlash(colorHex) {
        const g = new THREE.Group();
        this.flashTintMats = [];
        const add = (geo, color, opacity, tint = false) => {
            const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
            }));
            if (tint) this.flashTintMats.push(m.material);
            g.add(m);
            return m;
        };
        add(new THREE.SphereGeometry(0.035, 8, 8), 0xffffff, 0.95);          // heller Kern
        add(new THREE.SphereGeometry(0.075, 8, 8), colorHex, 0.5, true);     // farbiger Glow
        const starGeo = new THREE.PlaneGeometry(0.28, 0.05);                 // Stern aus 2 gekreuzten Streifen
        const s1 = add(starGeo, colorHex, 0.85, true);
        const s2 = add(starGeo, colorHex, 0.85, true);
        s2.rotation.z = Math.PI / 2;
        const s3 = add(new THREE.PlaneGeometry(0.05, 0.4), colorHex, 0.5, true); // Strahl nach vorn
        s3.rotation.x = Math.PI / 2;
        s3.position.z = -0.18;
        g.visible = false;
        return g;
    }

    _emit(type) {
        if (this.emitEvent) this.emitEvent(type);
    }

    // Zieh-Animation neu starten (Waffenwechsel, Respawn, Spielstart)
    // Waffe in Ruhe betrachten (Taste F): nicht beim Zielen, Nachladen, Ziehen oder direkt nach einem Schuss
    inspect() {
        if (this._inspectT >= 0 || this.isReloading || this.aimT > 0.05 || this.drawT < 1 || this.recoil > 0.05) return false;
        this._spinNode = this._flipA = this._flipB = null;
        this.weaponGroup.traverse((o) => {
            if (!o.userData) return;
            if (o.userData.spin) this._spinNode = o;
            if (o.userData.flip === 'A') this._flipA = o;
            if (o.userData.flip === 'B') this._flipB = o;
        });
        const id = this.melee ? KNIFE_TYPES[knifeVariant].id : '';
        this._inspectDur = id === 'butterfly' ? 4.8 : id === 'karambit' ? 4.4 : this.melee ? 4.0 : 3.8;
        this._inspectT = 0;
        return true;
    }
    startDraw() {
        this._inspectT = -1;
        this.drawT = 0;
        this.recoil = 0;
        this.flash.visible = false;
    }

    _notifyAmmoChange() {
        if (this.onAmmoChange) this.onAmmoChange(this);
    }

    // Mündung in Weltkoordinaten (Matrizen vorher aktualisieren, falls nötig)
    getMuzzleWorldPosition(out) {
        this.camera.updateMatrixWorld(true);
        return this.muzzle.getWorldPosition(out);
    }

    // Gibt true zurück, wenn tatsächlich geschossen wurde (main.js nutzt das für Tracer/Netzwerk)
    shoot() {
        const now = performance.now() / 1000;
        if (this.drawT < 0.75) return false; // Waffe wird noch gezogen
        if (now - this.lastShotTime < this.fireCooldown) return false;
        if (this.isReloading) return false;

        if (!this.infiniteAmmo && this.ammoInMag <= 0) {
            // Leeres Magazin: "Klick" (max. 4x pro Sekunde, sonst zuckt die Waffe bei Dauerfeuer jeden Frame)
            // und automatisch nachladen, falls noch Reserve da ist
            if (now - this.lastDryTime > 0.25) {
                this.lastDryTime = now;
                this.dryNudge = 1;
                this._emit('dry');
            }
            this.reload();
            return false;
        }

        this.lastShotTime = now;

        if (!this.infiniteAmmo) {
            this.ammoInMag -= 1;
            this._notifyAmmoChange();
        }

        this._emit('shoot');
        this.recoil = 1;
        this.flashTimer = this.melee ? 0 : 0.045;
        this.flash.rotation.z = Math.random() * Math.PI * 2; // jedes Mal anders gedreht
        const s = 0.8 + Math.random() * 0.5;
        this.flash.scale.set(s, s, s);
        this.flash.visible = !this.melee;

        return true;
    }

    reload() {
        if (this.infiniteAmmo) return;
        if (this.isReloading) return;
        if (this.ammoInMag === this.magSize) return;
        if (this.reserveAmmo <= 0) return;
        if (this.drawT < 0.75) return; // erst fertig ziehen

        this.isReloading = true;
        this._reloadStart = performance.now();
        this._notifyAmmoChange();
        this._emit('reloadStart');
        this._midTimer = setTimeout(() => { this._midTimer = null; this._emit('reloadMid'); }, this.reloadDuration * 0.55);

        this._reloadTimer = setTimeout(() => {
            this._reloadTimer = null;
            this._emit('reloadEnd');
            const needed = this.magSize - this.ammoInMag;
            const amount = Math.min(needed, this.reserveAmmo);
            this.ammoInMag += amount;
            this.reserveAmmo -= amount;
            this.isReloading = false;
            this._notifyAmmoChange();
        }, this.reloadDuration);
    }

    // Nachladen abbrechen (z.B. Waffenwechsel): die Patronen wandern erst NACH Ablauf ins Magazin,
    // ein Abbruch kostet also nichts außer der verlorenen Zeit.
    cancelReload() {
        if (!this.isReloading) return;
        clearTimeout(this._reloadTimer);
        clearTimeout(this._midTimer);
        this._reloadTimer = null;
        this._midTimer = null;
        this.isReloading = false;
        this._notifyAmmoChange();
    }

    // Volle Munition (Respawn)
    refill() {
        this.cancelReload();
        this.ammoInMag = this.magSize;
        this.reserveAmmo = this.maxReserve;
        this._notifyAmmoChange();
    }

    // Rücksetzen beim Waffenwechsel (sonst bliebe ein halber Rückstoß "stehen")
    resetAnimation() {
        this.recoil = 0; this.dryNudge = 0; this.flashTimer = 0;
        this.aiming = false; this.aimT = 0; this.aimE = 0;
        this.flash.visible = false;
        this.weaponGroup.position.copy(BASE_POS);
        this.weaponGroup.rotation.set(0, 0, 0);
    }

    update(delta) {
        if (this.active && this.skin && this.skin.scroll) scrollSkinTextures(delta);
        if (this.rainbow && this.active) {
            this._hue = (this._hue + delta * 0.35) % 1;
            _tmpColor.setHSL(this._hue, 1, 0.55);
            this._recolor(_tmpColor.getHex());
        }
        // Rückstoß klingt schnell ab (ca. 0.1 s), Nachladen senkt sanft ab/hebt an
        this.recoil = Math.max(0, this.recoil - delta * this.recoilDecay);
        this.dryNudge = Math.max(0, this.dryNudge - delta * 14);
        const sinkTarget = this.isReloading ? 1 : 0;
        this.reloadSink += (sinkTarget - this.reloadSink) * Math.min(1, delta * 10);

        // Zielen: beim Nachladen nicht möglich; aimT läuft linear, aimE ist die geglättete Version
        const aimTarget = (this.aiming && !this.melee && !this.isReloading && this.drawT >= 0.75) ? 1 : 0;
        const step = delta * this.aimSpeed;
        this.aimT += Math.sign(aimTarget - this.aimT) * Math.min(step, Math.abs(aimTarget - this.aimT));
        const e = this.aimE = this.aimT * this.aimT * (3 - 2 * this.aimT);

        // Zieh-Animation: Waffe schwingt von unten/seitlich hoch, kippt nach oben und federt leicht über
        // (easeOutBack). d = 1 am Anfang (ganz unten), 0 am Ende, kurz negativ beim Überschwingen.
        let d = 0;
        if (this.drawT < 1) {
            this.drawT = Math.min(1, this.drawT + delta / this.drawTime);
            const t = this.drawT - 1;
            d = 1 - (1 + 2.70158 * t * t * t + 1.70158 * t * t);
        }

        // Quadratisch: starker Anfangsimpuls, weicher Auslauf. Beim Zielen halber Rückstoß (Waffe bleibt im Bild).
        const k = this.recoil * this.recoil * (1 - 0.5 * e);
        // Verschiebung/Spiegelung aus den Einstellungen; beim Zielen (e) zählt nur die Skalierung nicht mehr, damit das Visier mittig bleibt
        const vs = viewSettings, side = vs.left ? -1 : 1, off = 1 - e;

        // --- Nachlade-Animation (Fortschritt p 0..1): Waffe kippt zur Seite und nach unten, Magazin wird "gewechselt"
        // (Ruck bei 35 % = Magazin raus, Ruck bei 72 % = Magazin rein), danach zurück in Anschlag. Beim Zielen schwächer.
        let rY = 0, rX = 0, rZ = 0, rRX = 0, rRY = 0, rRZ = 0;
        if (this.isReloading && !this.melee) {
            const p = Math.min(1, (performance.now() - this._reloadStart) / this.reloadDuration);
            const env = smooth01(p / 0.22) * (1 - smooth01((p - 0.82) / 0.18));   // runter/kippen -> zurück
            const a = env * (1 - 0.6 * e);
            const out = bump(p, 0.36, 0.05), inn = bump(p, 0.72, 0.045);
            rY = -0.13 * a - 0.035 * out + 0.03 * inn;
            rX = -0.07 * a * side;
            rZ = 0.05 * inn + 0.02 * out;
            rRX = 0.32 * a - 0.18 * out + 0.22 * inn;
            rRY = 0.38 * a * side + 0.06 * Math.sin(p * 18) * a;
            rRZ = 0.5 * a * side + 0.08 * (out - inn) * side;
        }
        // --- Duck-/Slide-Animation: Waffe sinkt ab und rückt nach innen, hinkt beim Hinhocken/Aufstehen kurz hinterher;
        // beim Sliden kippt sie seitlich weg. Beim Zielen nur schwach (Visier bleibt nutzbar).
        const cr = vs.crouch, cvRaw = (cr - this._crouchPrev) / Math.max(delta, 0.001);
        this._crouchPrev = cr;
        this._crouchVel += (cvRaw - this._crouchVel) * Math.min(1, delta * 14);
        this._slideBlend += (vs.slide - this._slideBlend) * Math.min(1, delta * 9);
        const cw = 1 - 0.7 * e, sl = this._slideBlend * cw;
        const cY = -0.035 * cr * cw + this._crouchVel * 0.012 * cw - 0.02 * sl;
        const cX = -0.025 * cr * cw * side - 0.05 * sl * side;
        const cRX = this._crouchVel * 0.03 * cw + 0.05 * cr * cw;
        const cRZ = 0.1 * cr * cw * side + 0.42 * sl * side;
        const cRY = -0.25 * sl * side;

        // --- Inspect-Animation (Taste F): die Waffe wird zur Bildmitte gehoben, gedreht und von allen Seiten gezeigt.
        // Beim Abbrechen (Schuss/Zielen/Nachladen) fährt die Pose weich zurück, sie springt nicht.
        let iX = 0, iY = 0, iZ = 0, iRX = 0, iRY = 0, iRZ = 0;
        if (this._inspectT >= 0) {
            if (this.isReloading || this.aimT > 0.05 || this.drawT < 1 || this.recoil > 0.05) this._inspectT = -1;
            else {
                this._inspectT += delta / this._inspectDur;
                if (this._inspectT >= 1) {
                    this._inspectT = -1;
                    // ganze Umdrehungen am Ende auf 0 zurücknehmen: 2π-Schritte sind nicht sichtbar,
                    // dadurch dreht die Ausblendung nicht rückwärts
                    for (const j of [5, 6, 7, 8]) {
                        const a = this._inspectPose[j];
                        this._inspectPose[j] = a - Math.round(a / (Math.PI * 2)) * (Math.PI * 2);
                    }
                }
            }
        }
        // Ein-/Ausblenden der Pose: weicher Anlauf, beim Abbruch zügig aber sprungfrei zurück
        const insOn = this._inspectT >= 0 ? 1 : 0;
        this._inspectBlend += (insOn - this._inspectBlend) * (1 - Math.exp(-delta / (insOn ? 0.11 : 0.085)));
        if (!insOn && this._inspectBlend < 0.002) this._inspectBlend = 0;
        const ib = this._inspectBlend;
        if (insOn && this._inspectT >= 0) {
            // Posen: [p, x, y, z, rx, ry, rz] - x/ry/rz werden für Linkshänder gespiegelt. Kurze Halteposen
            // lassen das Skin wirken, dazwischen schwingt die Waffe weich weiter. Die Pose wird eingefroren,
            // damit ein Abbruch sie nicht springen lässt, sondern weich zur Ruhe fährt (ib blendet sie aus).
            const p = this._inspectT;
            const id = this.melee ? KNIFE_TYPES[knifeVariant].id : '';
            const sw = (a, b) => smooth01((p - a) / (b - a));
            const amp = this.longGun ? 0.9 : 1;  // lange Waffen: etwas weniger Ausschlag
            let k, spin = 0, flip1 = 0, flip2 = 0;
            if (id === 'karambit') {
                k = sampleKeys([[0, 0, 0, 0, 0, 0, 0], [0.16, -0.3, 0.1, 0.13, -0.22, -0.5, 0.4], [0.34, -0.31, 0.11, 0.15, -0.34, -0.36, 0.24],
                    [0.68, -0.31, 0.12, 0.15, -0.34, -0.36, 0.24], [0.84, -0.3, 0.1, 0.12, -0.16, -0.9, 0.55], [0.93, -0.28, 0.08, 0.07, 0.04, -0.5, 0.3], [1, 0, 0, 0, 0, 0, 0]], p);
                spin = -Math.PI * 4 * sw(0.3, 0.7);                     // zwei Umdrehungen um den Fingerring
            } else if (id === 'butterfly') {
                k = sampleKeys([[0, 0, 0, 0, 0, 0, 0], [0.14, -0.28, 0.1, 0.12, -0.3, -0.55, 0.32], [0.26, -0.3, 0.11, 0.14, -0.34, -0.4, 0.22],
                    [0.74, -0.31, 0.12, 0.15, -0.36, -0.4, 0.22], [0.88, -0.29, 0.1, 0.1, -0.18, -0.95, 0.6], [0.95, -0.26, 0.06, 0.05, 0.02, -0.5, 0.3], [1, 0, 0, 0, 0, 0, 0]], p);
                flip1 = Math.PI * 2 * sw(0.24, 0.44) + Math.PI * 2 * sw(0.54, 0.74);   // Griffhälften auf und zu
                flip2 = -Math.PI * 2 * sw(0.3, 0.5) - Math.PI * 2 * sw(0.54, 0.74);
            } else if (this.melee) {
                k = sampleKeys([[0, 0, 0, 0, 0, 0, 0], [0.15, -0.28, 0.09, 0.12, 0.45, -0.8, 0.8], [0.4, -0.3, 0.1, 0.14, 0.5, -1.0, 0.8],
                    [0.66, -0.29, 0.09, 0.12, 0.4, -0.7, 1.45], [0.85, -0.28, 0.08, 0.1, 0.42, -1.0, 0.8 + Math.PI], [1, 0, 0, 0, 0, 0, Math.PI * 2]], p);
            } else if (this.sidearm) {
                k = sampleKeys([[0, 0, 0, 0, 0, 0, 0], [0.16, -0.29, 0.1, 0.09, 0.3, -0.75, 0.55], [0.4, -0.3, 0.11, 0.1, 0.36, -1.15, 0.95],
                    [0.56, -0.3, 0.11, 0.1, 0.36, -1.15, 0.95], [0.78, -0.29, 0.1, 0.09, 0.2, 0.5, -0.6], [0.9, -0.28, 0.08, 0.06, 0.1, 0.3, -0.3], [1, 0, 0, 0, 0, 0, 0]], p);
            } else {
                k = sampleKeys([[0, 0, 0, 0, 0, 0, 0], [0.18, -0.3, 0.1, 0.08, 0.22, -0.65, 0.45], [0.44, -0.3, 0.12, 0.1, 0.3, -1.05, 0.3],
                    [0.6, -0.3, 0.12, 0.1, 0.3, -1.05, 0.3], [0.8, -0.29, 0.1, 0.08, 0.18, 0.55, -0.3], [0.92, -0.28, 0.08, 0.06, 0.08, 0.2, -0.1], [1, 0, 0, 0, 0, 0, 0]], p);
            }
            const sway = Math.sin(p * Math.PI * 2) * 0.006;              // ruhiges Atmen der Hand
            this._inspectPose[0] = k[0] * side * amp;
            this._inspectPose[1] = k[1] * amp + sway;
            this._inspectPose[2] = k[2] * amp;
            this._inspectPose[3] = k[3] * amp;
            this._inspectPose[4] = k[4] * side * amp;
            this._inspectPose[5] = k[5] * side * amp;
            this._inspectPose[6] = spin;
            this._inspectPose[7] = flip1;
            this._inspectPose[8] = flip2;
        }
        if (ib > 0) {
            iX = this._inspectPose[0] * ib; iY = this._inspectPose[1] * ib; iZ = this._inspectPose[2] * ib;
            iRX = this._inspectPose[3] * ib; iRY = this._inspectPose[4] * ib; iRZ = this._inspectPose[5] * ib;
        }
        if (this._spinNode) this._spinNode.rotation.x = this._inspectPose[6] * ib;
        if (this._flipA) this._flipA.rotation.x = this._inspectPose[7] * ib;
        if (this._flipB) this._flipB.rotation.x = this._inspectPose[8] * ib;

        this.weaponGroup.position.set(
            side * (BASE_POS.x + (this.aimPos.x - BASE_POS.x) * e) + vs.x * off + this.dryNudge * 0.02 + d * 0.14 * side + rX + cX + iX,
            BASE_POS.y + (this.aimPos.y - BASE_POS.y) * e + vs.y * off + rY + cY + iY - d * 0.40,
            BASE_POS.z + (this.aimPos.z - BASE_POS.z) * e + vs.z * off + k * this.kick + d * 0.08 + rZ + iZ
        );
        const isc = 1 + 0.06 * ib * (1 - e);   // beim Ansehen leicht heranzoomen (nicht beim Zielen)
        const sc = (1 + (vs.scale - 1) * off) * isc;
        this.weaponGroup.scale.set(sc * side, sc, sc);
        this.weaponGroup.rotation.x = k * this.kickRot + rRX + cRX + iRX - d * 0.95;
        this.weaponGroup.rotation.y = rRY + cRY + iRY;
        this.weaponGroup.rotation.z = d * 0.45 * side + rRZ + cRZ + iRZ;

        // Zielfernrohr-Ansicht: Waffenmodell ausblenden, sobald fast voll gezoomt (dann zeigt das Overlay das Rohr)
        if (this.active) this.weaponGroup.visible = viewSettings.visible && !(this.scopeOverlay && this.aimT > 0.9);

        if (this.flashTimer > 0) {
            this.flashTimer -= delta;
            if (this.flashTimer <= 0) this.flash.visible = false;
        }
    }
}

// ---------- WeaponManager ----------
// Hält alle Waffen gleichzeitig an derselben Kamera, blendet beim Wechsel nur die aktive ein.
export class WeaponManager {
    constructor(camera, scene, onAmmoChange = null) {
        this.onAmmoChange = onAmmoChange;
        this.activeIndex = KNIFE_INDEX;
        this.loadout = [null, null]; // zwei Slots (Tasten 1 und 2); null = leer (nichts gekauft / Waffe abgelegt)
        this.armed = false;    // false = nur das Messer
        this._ready = false; // Ammo-Callback darf während des Aufbaus (this.weapons existiert noch nicht) nicht feuern
        this.weapons = WEAPON_CONFIGS.map(
            config => new Weapon(camera, scene, config, (w) => this._handleWeaponAmmoChange(w))
        );
        this._ready = true;
        this._aimWanted = false;
        this.onEvent = null; // Callback(type, weaponIndex) für Sounds; wird von main.js gesetzt
        this.weapons.forEach((w, i) => {
            w.emitEvent = (type) => { if (w === this.current && this.onEvent) this.onEvent(type, i); };
        });
        this.weapons[this.activeIndex].startDraw();
        this.weapons[this.activeIndex].weaponGroup.visible = true;
        this.weapons[this.activeIndex].active = true;
        this._notify();
    }

    get current() { return this.weapons[this.activeIndex]; }

    // Proxy-Eigenschaften für HUD/main.js
    get name() { return this.current.name; }
    get damage() { return this.current.damage; }
    get color() { return this.current.color; }
    get tracerWidth() { return this.current.tracerWidth; }
    get tracerLife() { return this.current.tracerLife; }
    get holeSize() { return this.current.holeSize; }
    get ammoInMag() { return this.current.ammoInMag; }
    get reserveAmmo() { return this.current.reserveAmmo; }
    get magSize() { return this.current.magSize; }
    get isReloading() { return this.current.isReloading; }
    get infiniteAmmo() { return this.current.infiniteAmmo; }
    get automatic() { return this.current.automatic; }
    get pellets() { return this.current.pellets; }
    get spread() { return this.current.spread; }

    // Freischaltung nach Spieler-Level
    isUnlocked(i) { return !!(this.weapons[i] && this.weapons[i].unlocked); }
    setLevel(level) { this.weapons.forEach(w => { w.unlocked = level >= w.unlockLevel; }); }
    // Skin auf alle Waffen anwenden
    setSkin(skin) { this.weapons.forEach(w => w.setSkin(skin)); }
    rebuildKnife() { this.weapons[KNIFE_INDEX].rebuildModel(); }
    // Eigener Skin pro Waffe: Array mit einem Skin-Objekt pro Waffenindex
    setSkins(skinList) { this.weapons.forEach((w, i) => w.setSkin(skinList[i] || null)); }

    // ---- Loadout: nur 2 Waffen gleichzeitig ----
    isEquipped(i) { return i === KNIFE_INDEX || (this.armed && this.loadout.includes(i)); }
    get slot() { return this.activeIndex === KNIFE_INDEX ? 2 : Math.max(0, this.loadout.indexOf(this.activeIndex)); }
    // Nur Messer (Spawn ohne Kauf)
    disarm() {
        this.armed = false;
        this.switchTo(KNIFE_INDEX, true);
        this._notify();
    }

    // Neue Auswahl übernehmen (Server-Abgleich). Slots dürfen leer sein (null).
    setLoadout(pair) {
        if (!Array.isArray(pair) || pair.length !== 2) return false;
        const [ra, rb] = pair;
        const a = ra === undefined ? null : ra, b = rb === undefined ? null : rb;
        // Messer ist keine Kaufwaffe (Index aus WEAPON_CONFIGS, nicht einfach der letzte Eintrag)
        const ok = (i) => i === null || (Number.isInteger(i) && i >= 0 && i < WEAPON_CONFIGS.length && i !== KNIFE_INDEX && this.weapons[i].unlocked);
        if (!ok(a) || !ok(b) || (a !== null && a === b)) return false;
        this.loadout = [a, b];
        this.armed = a !== null || b !== null;
        for (const i of [a, b]) if (i !== null) this.weapons[i].refill();   // frisch gekauft: volle Magazine
        const first = a !== null ? a : b;
        if (first !== null) this.switchTo(first, true); else this.switchTo(KNIFE_INDEX, true);
        this._notify();
        return true;
    }

    // Taste 1/2: Slot wählen (leerer Slot -> Messer)
    switchToSlot(slot) {
        if (slot === 2) { this.switchTo(KNIFE_INDEX, true); return; }
        if (!this.armed) { this.switchTo(KNIFE_INDEX, true); return; }
        const i = this.loadout[slot];
        if (Number.isInteger(i)) this.switchTo(i);
        else this.switchTo(KNIFE_INDEX, true);
    }

    // Zielen (Rechtsklick): setAiming(true/false). aimAmount = 0..1 (geglättet) für FOV-Zoom im Frame-Loop.
    setAiming(on) { this._aimWanted = !!on; this.current.aiming = this._aimWanted; }
    get aimWanted() { return this._aimWanted; }
    get aimAmount() { return this.current.aimE; }
    get aimFov() { return this.current.aimFov; }
    get aimMoveFactor() { return this.current.aimMoveFactor; }
    get scopeVisible() { return this.current.scopeOverlay && this.current.aimT > 0.9; }

    shoot() { return this.current.shoot(); }
    reload() { this.current.reload(); }
    inspect() { return this.current.inspect(); }
    refillAll() {
        this.weapons.forEach(w => w.refill());
        this.current.startDraw(); // nach dem Respawn: Waffe wieder ziehen
    }
    update(delta) { this.current.update(delta); }
    getMuzzleWorldPosition(out) { return this.current.getMuzzleWorldPosition(out); }

    switchTo(index, force = false) {
        if (index < 0 || index >= this.weapons.length || index === this.activeIndex) return;
        if (!this.weapons[index].unlocked) return; // noch nicht freigeschaltet
        if (!force && index !== KNIFE_INDEX && !(this.armed && this.loadout.includes(index))) return; // nur gekaufte Waffen + Messer
        this.current.cancelReload(); // Wechsel bricht Nachladen ab (kein Nachladen im Hintergrund)
        this.current.resetAnimation();
        this.current.active = false;
        this.current.weaponGroup.visible = false;
        this.activeIndex = index;
        this.current.active = true;
        this.current.aiming = this._aimWanted; // Rechtsklick gehalten -> neue Waffe zielt sofort wieder
        this.current.weaponGroup.visible = true;
        this.current.startDraw();
        if (this.onEvent) this.onEvent('draw', this.activeIndex);
        this._notify();
    }

    switchNext() {
        const [a, b] = this.loadout;
        if (Number.isInteger(a) && Number.isInteger(b)) { this.switchToSlot(this.activeIndex === a ? 1 : 0); return; } // zwei Waffen: durchwechseln
        const only = Number.isInteger(a) ? a : Number.isInteger(b) ? b : null;
        if (only === null) { this.switchTo(KNIFE_INDEX, true); return; }
        this.switchTo(this.activeIndex === only ? KNIFE_INDEX : only, true);   // eine Waffe: Waffe <-> Messer
    }

    _handleWeaponAmmoChange(weapon) {
        if (!this._ready) return;
        if (weapon === this.current) this._notify();
    }

    _notify() {
        if (this.onAmmoChange) {
            this.onAmmoChange(this.current.ammoInMag, this.current.reserveAmmo, this.current.isReloading, this.current.name, this.current.magSize);
        }
    }
}

// ---------- Vorschau-Modell fürs Inventar ----------
// Baut ein eigenständiges Waffenmodell (ohne Kamera/Munition) und kann einen Skin darauf anwenden - genau wie Weapon.setSkin.
export function buildPreviewWeapon(index) {
    const cfg = WEAPON_CONFIGS[index];
    const group = new THREE.Group();
    cfg.buildModel(group);
    const accentMeshes = [], bodyMeshes = [];
    group.traverse((o) => { if (o.userData && o.userData.accent !== undefined) accentMeshes.push(o); });
    group.traverse((o) => {
        if (o.isMesh && o.userData && o.userData.body) {
            o.userData.baseMat = o.material;
            projectSkinUVs(o);
            bodyMeshes.push(o);
        }
    });
    const recolor = (hexOrNull) => { for (const m of accentMeshes) m.material.color.setHex(hexOrNull ?? m.userData.accent); };
    return {
        group,
        rainbow: false,
        setSkin(skin) {
            this.rainbow = !!(skin && skin.rainbow);
            recolor(skin ? (skin.accent ?? null) : null);
            const patterned = !!(skin && skin.pattern);
            for (const m of bodyMeshes) m.material = patterned ? weaponSkinMaterial(skin, shadeForColor(m.userData.baseColor)) : m.userData.baseMat;
        },
        setAccent: recolor
    };
}

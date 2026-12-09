// player.js — eigener Spieler-Skin, komplett aus Code gebaut (kein FBX-Modell, keine externen Bibliotheken).
// "Neon-Soldat": runder Helm mit Visier und Atemmaske, geschichtete Rüstung mit Weste, Magazintaschen,
// Schulterpanzern, Rucksack und Stiefeln, behandschuhte Hände und Neon-Akzente. Jeder Spieler bekommt
// anhand seiner ID eine feste Akzentfarbe. Lauf-Animation (Beine/Arme/Wippen) läuft automatisch, sobald
// sich die Position ändert; im Stand atmet die Figur leicht. Blickrichtung kommt vom Server (setPlayerFacing).
//
// Maße: Der Gruppen-Ursprung liegt 0.5 über dem Boden (main.js sendet pos.y - 1.5, Augenhöhe = 2.0 über
// dem Boden). Die Füße liegen deshalb bei y = -0.5, die Augen bei y = +1.5.

import { SKINS } from './skins.js';
import { playerSkinMaterial } from './skintex.js';
import { buildPlayerHand } from './hands.js';
import { shadeGeometry } from './gunparts.js';

const FOOT_Y = -0.5;
// Low-Ready-Pose: die Hände liegen am Gewehr, die Arme werden über die IK angewinkelt.
const RIFLE_Y = 0.98;
const RIFLE_Z = -0.42;
const HAND_SCALE = 1.15;
export const HEAD_HIT_RADIUS = 0.19;   // gemeinsame Kopftreffer-Kugel für alle vier Modelle
export const HEAD_HIT_CENTER = Object.freeze({ x: 0, y: 1.55, z: 0.005 });
// Griffpunkte in Waffenkoordinaten: rechte Faust am Pistolengriff, linke am Handschutz.
const GRIP_R = [0.12, -0.095, -0.02];
const GRIP_L = [-0.04, -0.02, -0.24];
const SUPPORT_ANCHOR = [0, 0, -0.20];
const PALETTE = [0x00f0ff, 0xff2bd6, 0xffaa00, 0x39ff14, 0x9d00ff, 0xff3355, 0xffee00, 0x3d7bff];

// Dunkle, fast schwarze Kante statt der alten grauen Drahtgitter-Linien: sie liest als Fuge,
// nicht als Wireframe.
const EDGE = 0x0a0a12;

// Geometrien/Materialien werden geteilt -> kaum Speicher pro Spieler. Alle Körpergeometrien bekommen
// eine gebackene Vertex-Helligkeit (wie die Waffen), damit gerundete Teile plastisch wirken. Skin-
// Muster ignorieren die Vertexfarben und legen weiter ihre Textur darüber.
const geoCache = new Map();
function boxGeo(w, h, d) {
    const key = w + '_' + h + '_' + d;
    if (!geoCache.has(key)) {
        const g = shadeGeometry(new THREE.BoxGeometry(w, h, d), 1.14);
        g.userData = { edges: new THREE.EdgesGeometry(g) };
        geoCache.set(key, g);
    }
    return geoCache.get(key);
}

// Getaperte Platte (oben breiter/tiefer als unten) für Brust, Schienbeine und Rucksackdeckel.
// Non-indexed, damit jede Fläche eine eigene, flache Normale behält und die gebackene Schattierung
// die Kanten betont. UVs bleiben pro Fläche 0..1, damit Skin-Muster weiter funktionieren.
const plateCache = new Map();
function plateGeo(wTop, wBottom, h, dTop, dBottom) {
    const key = 'p' + [wTop, wBottom, h, dTop, dBottom].join('_');
    if (plateCache.has(key)) return plateCache.get(key);
    const tw = wTop / 2, bw = wBottom / 2, td = dTop / 2, bd = dBottom / 2, hh = h / 2;
    const faces = [
        [[-bw, -hh, -bd], [-tw, hh, -td], [tw, hh, -td], [bw, -hh, -bd]], // vorne (-z)
        [[bw, -hh, bd], [tw, hh, td], [-tw, hh, td], [-bw, -hh, bd]],     // hinten (+z)
        [[-bw, -hh, bd], [-tw, hh, td], [-tw, hh, -td], [-bw, -hh, -bd]], // links (-x)
        [[bw, -hh, -bd], [tw, hh, -td], [tw, hh, td], [bw, -hh, bd]],     // rechts (+x)
        [[-tw, hh, td], [tw, hh, td], [tw, hh, -td], [-tw, hh, -td]],     // oben (+y)
        [[-bw, -hh, -bd], [bw, -hh, -bd], [bw, -hh, bd], [-bw, -hh, bd]]  // unten (-y)
    ];
    const pos = [], uv = [];
    for (const f of faces) {
        for (const i of [0, 1, 2, 0, 2, 3]) {
            pos.push(f[i][0], f[i][1], f[i][2]);
            uv.push(i === 0 || i === 3 ? 0 : 1, i < 2 ? 0 : 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    shadeGeometry(g, 1.14);
    g.userData = { edges: new THREE.EdgesGeometry(g) };
    plateCache.set(key, g);
    return g;
}

const roundGeoCache = new Map();
const hemiCache = new Map();
function hemiGeo(r, seg = 16) {
    const key = 'h' + r + '_' + seg;
    if (!hemiCache.has(key)) hemiCache.set(key, shadeGeometry(new THREE.SphereGeometry(r, seg, 8, 0, Math.PI * 2, 0, Math.PI / 2), 1.12));
    return hemiCache.get(key);
}
function tubeGeo(rTop, rBottom, len, seg = 12) {
    const key = 'c' + rTop + '_' + rBottom + '_' + len + '_' + seg;
    if (!roundGeoCache.has(key)) roundGeoCache.set(key, shadeGeometry(new THREE.CylinderGeometry(rTop, rBottom, len, seg, 1), 1.12));
    return roundGeoCache.get(key);
}
function ballGeo(r, seg = 14) {
    const key = 's' + r + '_' + seg;
    if (!roundGeoCache.has(key)) roundGeoCache.set(key, shadeGeometry(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), 1.12));
    return roundGeoCache.get(key);
}
const matCache = new Map();
function mat(color) {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color, vertexColors: true }));
    return matCache.get(color);
}
const edgeMat = new THREE.LineBasicMaterial({ color: EDGE });

// Hebt eine Farbe an, ohne den Farbton zu verlieren (für lesbare Rüstung statt Einheitsdunkel).
function lighten(hex, factor) {
    const c = new THREE.Color(hex);
    const hsl = {};
    c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s, Math.min(0.82, hsl.l * factor));
    return c.getHex();
}

// Ein kantiges Rüstungsteil: Box, optional mit dunkler Kantenlinie. `mergeable` sammelt es später
// in den Batch seiner Gruppe; nur Akzente, Antennen und runde Silhouette-Teile bleiben einzeln.
function part(parent, w, h, d, color, x, y, z, edge = true) {
    const geo = boxGeo(w, h, d);
    const m = new THREE.Mesh(geo, typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    m.userData.mergeable = true;
    if (edge) {
        const lines = new THREE.LineSegments(geo.userData.edges, edgeMat);
        lines.raycast = () => {};
        m.add(lines);
    }
    parent.add(m);
    return m;
}

// Getaperte Panzerplatte (oben breiter als unten) — bricht die reine Quader-Silhouette.
function plate(parent, wTop, wBottom, h, dTop, dBottom, color, x, y, z, edge = true) {
    const geo = plateGeo(wTop, wBottom, h, dTop, dBottom);
    const m = new THREE.Mesh(geo, typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    m.userData.mergeable = true;
    if (edge) {
        const lines = new THREE.LineSegments(geo.userData.edges, edgeMat);
        lines.raycast = () => {};
        m.add(lines);
    }
    parent.add(m);
    return m;
}

// Leuchtendes Akzentteil: als solches markiert, damit es nicht in der gebatchten Rüstung verschwindet
// und die Tests Visier/Gürtelschloss/Streifen gezielt prüfen können.
function neon(parent, w, h, d, color, x, y, z) {
    const mesh = part(parent, w, h, d, color, x, y, z, false);
    mesh.userData.accent = true;
    return mesh;
}

// Gerundetes Rüstungsteil (Zylinder entlang y, Kugel) — ohne Kantenlinien, damit die Silhouette glatt bleibt.
function tube(parent, rTop, rBottom, len, color, x, y, z, merge = false) {
    const m = new THREE.Mesh(tubeGeo(rTop, rBottom, len), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    if (merge) m.userData.mergeable = true;
    parent.add(m);
    return m;
}
function ball(parent, r, color, x, y, z, { sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Mesh(ballGeo(r), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
}
// Halbkugel-Schale für die Schulter: eine echte Pauldron-Silhouette statt einer zweiten Kugel.
function hemi(parent, r, color, x, y, z, { sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Mesh(hemiGeo(r), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.userData.mergeable = true;
    parent.add(m);
    return m;
}
// Scheibe/Deckel entlang einer Achse (Ohrmuschel, Zielfernrohr). Nutzt die geteilte Zylindergeometrie.
function disc(parent, r, len, color, x, y, z, axis = 'x', merge = false) {
    const m = new THREE.Mesh(tubeGeo(r, r, len), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    else if (axis === 'z') m.rotation.x = Math.PI / 2;
    if (merge) m.userData.mergeable = true;
    parent.add(m);
    return m;
}

// Batcht die vielen kleinen Rüstungsteile einer Gruppe je Material zu einem Mesh und fasst ihre
// Kantenlinien zu einer Linie zusammen. Runde Silhouette-Teile (Helm, Schulter-/Ellbogen-/Knieschoner,
// Gliedmaßen) und die Akzentteile bleiben einzeln — sie tragen den Look. Die geteilten Geometrien aus
// den Caches werden nicht entsorgt.
function mergeStatic(group, keepMaterials = []) {
    const byMat = new Map();
    const edgeArrays = [];
    const merged = [];
    for (const mesh of group.children) {
        if (!mesh.isMesh || !mesh.userData.mergeable || mesh.userData.noMerge) continue;
        if (keepMaterials.includes(mesh.material)) continue;
        mesh.updateMatrix();
        const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        src.applyMatrix4(mesh.matrix);
        const entry = byMat.get(mesh.material.uuid) || { material: mesh.material, geos: [] };
        entry.geos.push(src);
        byMat.set(mesh.material.uuid, entry);
        for (const child of mesh.children) {
            if (!child.isLineSegments) continue;
            const eg = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
            eg.applyMatrix4(mesh.matrix);
            edgeArrays.push(eg.attributes.position.array);
            eg.dispose();
        }
        merged.push(mesh);
    }
    for (const mesh of merged) group.remove(mesh);

    for (const { material, geos } of byMat.values()) {
        let total = 0;
        for (const geo of geos) total += geo.attributes.position.count;
        const pos = new Float32Array(total * 3);
        const nor = new Float32Array(total * 3);
        const col = new Float32Array(total * 3);
        const uv = new Float32Array(total * 2);
        let off = 0;
        for (const geo of geos) {
            const n = geo.attributes.position.count;
            pos.set(geo.attributes.position.array, off * 3);
            if (geo.attributes.normal) nor.set(geo.attributes.normal.array, off * 3);
            if (geo.attributes.color) col.set(geo.attributes.color.array, off * 3);
            if (geo.attributes.uv) uv.set(geo.attributes.uv.array, off * 2);
            off += n;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.computeBoundingSphere();
        geo.userData.merged = true;   // pro Figur erzeugt -> beim Entfernen/Skinwechsel freigeben
        group.add(new THREE.Mesh(geo, material));
        for (const g of geos) g.dispose();
    }

    if (edgeArrays.length) {
        let total = 0;
        for (const arr of edgeArrays) total += arr.length;
        const pos = new Float32Array(total);
        let off = 0;
        for (const arr of edgeArrays) { pos.set(arr, off); off += arr.length; }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.userData.merged = true;
        const lines = new THREE.LineSegments(geo, edgeMat);
        lines.raycast = () => {};
        group.add(lines);
    }
}

// Backt eine statische Konstruktionsgruppe (Ellbogen) in den Arm: die Teile werden direkte
// Kinder des Armpivots, damit die Rüstung weiterhin je Material gebatcht werden kann. Die
// Hand behält dabei ihre Weltlage und -drehung.
function bakeGroup(group, target) {
    group.updateMatrix();
    const m = group.matrix.clone();
    for (const child of [...group.children]) {
        child.applyMatrix4(m);
        target.add(child);
    }
    group.clear();
}

const _down = new THREE.Vector3(0, -1, 0);

// Zwei-Knochen-IK: Schulter S, Handgelenk W, Oberarmlänge U, feste Unterarmlänge L. Der Ellbogen
// wird nach außen/unten aus der Schulter-Hand-Linie geschoben; so bleibt die Hand exakt am Griff
// und beide Arme bekommen denselben, natürlichen Knick.
function solveArmIK(S, W, U, side) {
    const d = Math.max(S.distanceTo(W), 1e-4);
    let L = 0.36;                                                              // gleiche Unterarmlänge für beide Seiten
    if (U + L < d) L = d - U + 0.02;                                           // Notfall: Ziel außerhalb der Reichweite
    const a = (U * U - L * L + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, U * U - a * a));
    const dir = W.clone().sub(S).normalize();
    const out = new THREE.Vector3(side * 0.25, -1, 0.35);
    out.addScaledVector(dir, -out.dot(dir));
    if (out.lengthSq() < 1e-6) out.set(side, 0, 0);
    out.normalize();
    const E = S.clone().addScaledVector(dir, a).addScaledVector(out, h);
    return { E, L };
}

function hashId(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
    return Math.abs(h);
}

// Vier Charakter-Modelle mit klar verschiedenen Silhouetten. Die Modelle unterscheiden sich in
// Kopfbedeckung, Rückenausrüstung, Brustpanzer, Beinpanzerung und Schulterpanzern, nicht nur in
// Helmaufsatz und Rucksack. Jeder Charakter-Skin trägt sein Modell als `model` (0..3); der
// Standard-Soldat und alle Waffen nutzen Modell 0.
// 0 = Sturm (Helm + Antenne), 1 = Späher (Kappe + Headset, ohne Rucksack),
// 2 = Schwer (Juggernaut-Helm + Kanisterrucksack), 3 = Phantom (Kapuze + Gasmaske + Umhang).
function modelVariant(skin, override) {
    if (Number.isInteger(override) && override >= 0 && override <= 3) return override;
    if (Number.isInteger(skin.model) && skin.model >= 0 && skin.model <= 3) return skin.model;
    return skin.target === 'char' ? skin.id % 4 : 0;
}

// Baut den Körper (Rüstung, Kopf, Arme, Gewehr ...) passend zum Skin in "group" und gibt die animierten Teile zurück
function buildBody(group, id, skinId, variantOverride = null) {
    const skin = SKINS[skinId] || SKINS[0];
    const variant = modelVariant(skin, variantOverride);
    const patterned = !!skin.pattern;

    // Mit Muster-Skin tragen Rüstung und Polster das Muster; die Platten bekommen zwei Helligkeiten,
    // damit die Schichtung auch in der Textur lesbar bleibt. Ohne Muster wird die dunkle Skin-Farbe
    // angehoben, sonst verschwindet die Figur vor dem hellen Menü-Hintergrund.
    const ARMOR = patterned ? playerSkinMaterial(skin, 1.0) : mat(lighten(skin.armor, 2.6));
    const ARMOR_MID = patterned ? playerSkinMaterial(skin, 0.78) : mat(lighten(skin.mid, 1.5));
    const TRIM = mat(patterned ? 0x8e97a8 : lighten(skin.mid, 2.9));
    const DARK = skin.dark;
    const RUBBER = 0x08080c;

    // Akzentfarbe: Standard = pro Spieler (nach ID), sonst vom Skin. Regenbogen = eigenes Material, das jedes Frame umgefärbt wird.
    let rainbowMat = null;
    let accent;
    if (skin.rainbow) {
        rainbowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        accent = rainbowMat;
    } else {
        accent = skin.accent ?? PALETTE[hashId(String(id)) % PALETTE.length];
    }
    const accentMat = typeof accent === 'object' ? accent : mat(accent);

    // "body" wird für die Blickrichtung gedreht; Nametag-Sprite hängt an "group" und bleibt unberührt
    const body = new THREE.Group();
    group.add(body);

    const hipY = FOOT_Y + 0.96; // 0.46

    // --- Beine (Pivot an der Hüfte, damit sie von dort aus schwingen) ---
    const legs = [];
    for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.16, hipY, 0);
        pivot.rotation.z = side * 0.02;                                          // leicht nach außen gestellte Füße
        // Beine je Modell: Späher leicht, Schwer gepanzert, Phantom gewickelt, Sturm Standard.
        const thighR = variant === 2 ? 0.135 : variant === 1 ? 0.108 : variant === 3 ? 0.105 : 0.12;
        const shinR = variant === 2 ? 0.11 : variant === 1 ? 0.085 : variant === 3 ? 0.088 : 0.095;
        const bootW = variant === 2 ? 0.24 : variant === 1 ? 0.20 : variant === 3 ? 0.21 : 0.22;
        tube(pivot, thighR, thighR * 0.88, 0.40, variant === 3 ? ARMOR_MID : ARMOR, 0, -0.22, 0); // Oberschenkel
        if (variant === 1) {
            plate(pivot, 0.14, 0.12, 0.20, 0.05, 0.045, ARMOR_MID, 0, -0.20, -0.10); // kleine Oberschenkelplatte
        } else if (variant === 2) {
            plate(pivot, 0.25, 0.21, 0.30, 0.09, 0.075, ARMOR_MID, 0, -0.22, -0.115); // schwere Oberschenkelplatte
            part(pivot, 0.05, 0.24, 0.03, TRIM, side * 0.135, -0.22, -0.13, false); // Außenrippe
        } else if (variant === 3) {
            for (const y of [-0.10, -0.19, -0.28, -0.37]) part(pivot, 0.225, 0.02, 0.225, TRIM, 0, y, 0, false); // Stoffwickel
        } else {
            plate(pivot, 0.21, 0.17, 0.27, 0.075, 0.06, ARMOR_MID, 0, -0.22, -0.105); // Oberschenkelplatte
        }
        tube(pivot, 0.08, 0.08, 0.07, DARK, 0, -0.44, 0, true);                 // Kniegelenk (dunkel)
        ball(pivot, variant === 2 ? 0.11 : variant === 1 ? 0.085 : 0.095, ARMOR_MID, 0, -0.46, -0.035, { sx: 1.05, sy: 0.85, sz: 1.0 }); // Knieschoner
        if (variant !== 1) part(pivot, 0.15, 0.09, 0.055, ARMOR, 0, -0.49, -0.105, false); // zweite Kniescheibe
        tube(pivot, shinR, shinR * 0.84, 0.34, ARMOR_MID, 0, -0.69, 0);         // Wade
        if (variant === 1) {
            plate(pivot, 0.11, 0.09, 0.22, 0.045, 0.04, ARMOR, 0, -0.68, -0.085); // leichte Schienbeinplatte
        } else if (variant === 2) {
            plate(pivot, 0.18, 0.15, 0.33, 0.075, 0.065, ARMOR, 0, -0.69, -0.105); // schwere Schienbeinplatte
            part(pivot, 0.05, 0.26, 0.03, TRIM, side * 0.10, -0.69, -0.115, false); // Kante
        } else if (variant === 3) {
            for (const y of [-0.56, -0.64, -0.74]) part(pivot, 0.19, 0.022, 0.19, DARK, 0, y, 0, false); // Wickel
        } else {
            plate(pivot, 0.14, 0.11, 0.29, 0.055, 0.05, ARMOR, 0, -0.69, -0.095); // Schienbeinplatte
            part(pivot, 0.03, 0.23, 0.03, TRIM, 0, -0.69, -0.13, false);        // Mittelrippe
        }
        tube(pivot, 0.065, 0.065, 0.09, DARK, 0, -0.855, 0, true);              // Fußgelenk
        part(pivot, bootW, 0.14, 0.32, RUBBER, 0, -0.88, -0.05);                // Stiefel
        plate(pivot, bootW - 0.02, bootW - 0.07, 0.10, 0.15, 0.10, ARMOR_MID, 0, -0.885, -0.21); // Stiefelkappe
        part(pivot, 0.16, 0.09, 0.08, ARMOR_MID, 0, -0.88, 0.11);               // Ferse
        part(pivot, bootW + 0.01, 0.035, 0.38, 0x050508, 0, -0.9425, -0.05, false); // Sohle (unterste Kante = Boden)
        part(pivot, 0.15, 0.06, 0.08, TRIM, 0, -0.82, 0.04, false);             // Fußgelenkschutz
        if (variant === 2) part(pivot, bootW + 0.02, 0.06, 0.30, ARMOR_MID, 0, -0.80, -0.04, false); // Stiefelmanschette
        if (variant === 3) part(pivot, 0.20, 0.04, 0.20, DARK, 0, -0.79, 0.02, false); // Stoffstulpe
        for (const z of [-0.13, 0.05]) part(pivot, bootW, 0.025, 0.03, DARK, 0, -0.86, z, false); // Riemen
        neon(pivot, 0.025, 0.05, 0.17, accentMat, side * (bootW / 2 - 0.01), -0.86, -0.04); // Neonstreifen am Stiefel
        if (side > 0) {
            part(pivot, 0.09, 0.19, 0.09, DARK, 0.125, -0.28, 0.0, false);      // Oberschenkel-Holster
            part(pivot, 0.035, 0.09, 0.035, TRIM, 0.14, -0.20, 0.0, false);     // Pistolengriff
        } else {
            part(pivot, 0.08, 0.13, 0.09, DARK, -0.12, -0.28, -0.02, false);    // Oberschenkel-Tasche
            part(pivot, 0.08, 0.03, 0.02, TRIM, -0.12, -0.22, -0.07, false);
        }
        body.add(pivot);
        legs.push(pivot);
    }

    // --- Oberkörper: dunkler Unteranzug, getaperte Brustplatte, Weste, Bauchsegmente, Gürtel ---
    part(body, 0.39, 0.50, 0.27, DARK, 0, 0.78, 0, false);                       // Unteranzug
    part(body, 0.43, 0.18, 0.31, ARMOR_MID, 0, 0.56, 0);                         // Taille
    const chestW = variant === 1 ? 0.54 : variant === 2 ? 0.66 : variant === 3 ? 0.56 : 0.60;
    const chestD = variant === 1 ? 0.30 : variant === 2 ? 0.38 : variant === 3 ? 0.31 : 0.34;
    plate(body, chestW, chestW - 0.13, 0.38, chestD, chestD - 0.04, ARMOR, 0, 1.00, -0.01); // getaperte Brustplatte
    part(body, chestW - 0.10, 0.12, chestD - 0.02, ARMOR_MID, 0, 1.20, 0.0);      // oberer Abschluss
    if (variant === 1) {
        // Späher: flache Brust mit drei kleinen Taschen statt der großen Mittelplatte.
        for (const x of [-0.10, 0, 0.10]) {
            part(body, 0.09, 0.10, 0.05, ARMOR_MID, x, 1.03, -0.18);
            part(body, 0.09, 0.02, 0.02, DARK, x, 1.075, -0.208, false);
        }
    } else if (variant === 2) {
        plate(body, 0.40, 0.32, 0.28, 0.08, 0.07, ARMOR_MID, 0, 1.02, -0.215);    // zweite schwere Brustplatte
        part(body, 0.44, 0.05, 0.05, TRIM, 0, 1.17, -0.22, false);                // Querkante
    } else if (variant === 3) {
        // Phantom: schmale Brust, Bandelier mit drei Magazinen.
        for (const [x, y] of [[-0.07, 1.06], [0.02, 0.97], [0.11, 0.88]]) {
            part(body, 0.10, 0.12, 0.05, ARMOR_MID, x, y, -0.205);
            part(body, 0.10, 0.02, 0.02, DARK, x, y + 0.05, -0.233, false);
        }
    } else {
        plate(body, 0.31, 0.24, 0.26, 0.07, 0.06, ARMOR_MID, 0, 1.02, -0.205);    // zentrale Brustplatte
    }
    part(body, 0.14, 0.05, 0.03, TRIM, -0.07, 0.88, -0.235).rotation.z = 0.5;    // V-Unterkante links
    part(body, 0.14, 0.05, 0.03, TRIM, 0.07, 0.88, -0.235).rotation.z = -0.5;    // V-Unterkante rechts
    for (let i = 0; i < 3; i++) {                                                // Bauchsegmente
        const w = 0.41 - i * 0.03, y = 0.70 - i * 0.09;
        part(body, w, 0.07, 0.06, ARMOR_MID, 0, y, -0.17);
        part(body, w - 0.06, 0.015, 0.02, DARK, 0, y - 0.045, -0.20, false);
    }
    for (const side of [-1, 1]) {                                                // seitliche Rippenplatten
        for (let i = 0; i < 2; i++) {
            part(body, 0.06, 0.09, 0.18, ARMOR, side * (chestW / 2 - 0.04 - i * 0.01), 0.87 - i * 0.10, -0.02, false).rotation.z = side * 0.12;
        }
    }
    part(body, chestW - 0.06, 0.42, 0.06, ARMOR_MID, 0, 0.92, 0.21);             // Rückenplatte
    part(body, 0.07, 0.36, 0.04, TRIM, 0, 0.92, 0.25, false);                    // Wirbelsäulenrippe
    for (const side of [-1, 1]) {
        part(body, 0.06, 0.34, 0.03, DARK, side * 0.16, 1.06, -0.215, false);    // Westen-Tragegurt
        part(body, 0.08, 0.05, 0.04, TRIM, side * 0.16, 1.17, -0.235, false);    // Gurtschnalle
    }
    for (const x of [-0.14, 0, 0.14]) {                                          // Magazintaschen
        part(body, 0.11, 0.15, 0.07, ARMOR_MID, x, 0.74, -0.215);
        part(body, 0.11, 0.05, 0.02, DARK, x, 0.79, -0.255, false);              // Klappe
        part(body, 0.035, 0.025, 0.015, TRIM, x, 0.75, -0.262, false);           // Druckknopf
    }
    // Karabiner-/Gewehrriemen quer über die Brust
    part(body, 0.05, 0.56, 0.02, DARK, -0.02, 0.92, -0.255, false).rotation.z = -0.55;
    part(body, 0.05, 0.18, 0.02, DARK, 0.18, 0.67, -0.25, false).rotation.z = 0.25;
    part(body, 0.06, 0.05, 0.03, TRIM, 0.15, 0.73, -0.26, false);
    part(body, 0.50, 0.10, 0.34, DARK, 0, 0.48, 0);                              // Gürtel
    part(body, 0.43, 0.04, 0.35, TRIM, 0, 0.51, 0, false);                       // Gürtelkante
    neon(body, 0.09, 0.06, 0.02, accentMat, 0, 0.48, -0.205);                    // Gürtelschloss
    for (const side of [-1, 1]) {
        part(body, 0.11, 0.14, 0.10, DARK, side * 0.27, 0.45, -0.02, false);     // Hüfttaschen
        part(body, 0.11, 0.04, 0.02, TRIM, side * 0.27, 0.51, -0.07, false);
    }
    plate(body, 0.20, 0.15, 0.16, 0.09, 0.08, ARMOR_MID, 0, 0.38, -0.14);        // Schrittplatte
    part(body, 0.05, 0.012, 0.01, TRIM, -0.18, 1.12, -0.225, false);            // Rangstreifen links
    part(body, 0.05, 0.012, 0.01, TRIM, -0.18, 1.09, -0.225, false);

    // --- Rucksack: je Kit unterschiedlich; Deckel in Rüstungsfarbe, nur Riemen/Funkgerät dunkel ---
    if (variant === 2) {
        part(body, 0.46, 0.46, 0.08, ARMOR, 0, 0.94, 0.235);                     // Rahmen
        plate(body, 0.46, 0.42, 0.48, 0.22, 0.20, ARMOR_MID, 0, 0.95, 0.31);    // breiter, getaperter Rucksack
        part(body, 0.34, 0.08, 0.19, ARMOR, 0, 1.24, 0.32);                      // Deckel mit Überstand
        part(body, 0.34, 0.018, 0.02, TRIM, 0, 1.215, 0.415, false);            // Deckelkante
        for (const side of [-1, 1]) {
            part(body, 0.11, 0.21, 0.12, ARMOR_MID, side * 0.23, 0.86, 0.30, false); // Seitenfächer
            tube(body, 0.045, 0.045, 0.34, DARK, side * 0.17, 1.0, 0.43, true);   // Kanister
            part(body, 0.06, 0.03, 0.06, TRIM, side * 0.17, 1.18, 0.43, false);  // Verschluss
        }
        part(body, 0.12, 0.025, 0.05, DARK, 0, 1.30, 0.31, false);              // Tragegriff
        part(body, 0.05, 0.30, 0.02, DARK, 0, 0.98, 0.425, false);              // Mittelriemen
        part(body, 0.07, 0.04, 0.02, TRIM, 0, 1.06, 0.44, false);               // Riemenschnalle
        part(body, 0.44, 0.04, 0.225, DARK, 0, 0.80, 0.315, false);             // unterer Kompressionsriemen
        part(body, 0.05, 0.055, 0.03, TRIM, 0, 0.80, 0.433, false);             // Riemenschnalle
        for (const side of [-1, 1]) part(body, 0.06, 0.12, 0.04, DARK, side * 0.16, 1.22, 0.19, false).rotation.x = -0.3; // Schultergurt
    } else if (variant === 3) {
        // Phantom: kurzer Schulterumhang statt Rucksack, mit breitem Saum.
        plate(body, 0.52, 0.64, 0.56, 0.06, 0.10, ARMOR_MID, 0, 0.98, 0.235);   // Umhang
        part(body, 0.54, 0.035, 0.02, DARK, 0, 1.25, 0.275, false);              // Kragenkante
        part(body, 0.62, 0.025, 0.02, TRIM, 0, 0.70, 0.29, false);               // Saum
        for (const side of [-1, 1]) {
            part(body, 0.11, 0.46, 0.05, ARMOR_MID, side * 0.29, 0.98, 0.12, false).rotation.z = side * 0.10; // Seitenteil
        }
        part(body, 0.38, 0.44, 0.02, DARK, 0, 0.97, 0.285, false);              // dunkles Mittelfeld
        part(body, 0.03, 0.40, 0.01, TRIM, 0, 0.97, 0.30, false);                // Mittelnaht
        part(body, 0.10, 0.08, 0.02, TRIM, 0, 1.04, 0.31, false);                // Emblem
        part(body, 0.04, 0.04, 0.012, TRIM, 0.02, 0.84, 0.33, false);            // Schnalle
    } else if (variant === 0) {
        part(body, 0.40, 0.44, 0.06, ARMOR, 0, 0.94, 0.22);                      // Rahmen
        plate(body, 0.40, 0.36, 0.44, 0.20, 0.18, ARMOR_MID, 0, 0.94, 0.31);    // getaperter Rucksack
        part(body, 0.30, 0.08, 0.19, ARMOR, 0, 1.18, 0.32);                      // Deckel mit Überstand
        part(body, 0.30, 0.018, 0.02, TRIM, 0, 1.155, 0.415, false);            // Deckelkante
        for (const side of [-1, 1]) {
            part(body, 0.09, 0.17, 0.12, ARMOR_MID, side * 0.21, 0.88, 0.31, false); // Seitenfächer
            part(body, 0.05, 0.28, 0.02, DARK, side * 0.12, 1.0, 0.42, false);   // Rucksack-Gurte
        }
        part(body, 0.38, 0.035, 0.205, DARK, 0, 0.79, 0.315, false);            // unterer Kompressionsriemen
        part(body, 0.05, 0.055, 0.03, TRIM, 0, 0.79, 0.423, false);             // Riemenschnalle
        part(body, 0.09, 0.16, 0.06, ARMOR_MID, -0.11, 1.05, 0.40, false);       // Funkgerät
        part(body, 0.025, 0.02, 0.012, TRIM, -0.11, 1.10, 0.43, false);          // Funkgerät-LED
        part(body, 0.02, 0.02, 0.012, TRIM, -0.14, 1.07, 0.432, false);          // Funkgerät-Knopf
        part(body, 0.02, 0.02, 0.012, TRIM, -0.08, 1.07, 0.432, false);          // Funkgerät-Knopf
        const radioAntenna = tube(body, 0.005, 0.005, 0.22, 0x9aa0a8, 0.12, 1.16, 0.39);
        radioAntenna.raycast = () => {};
        radioAntenna.userData.noMerge = true;
        // Schlafrolle quer auf dem Deckel
        tube(body, 0.065, 0.065, 0.36, ARMOR, 0, 1.27, 0.32, true).rotation.z = Math.PI / 2;
        for (const x of [-0.185, 0.185]) disc(body, 0.045, 0.012, ARMOR_MID, x, 1.27, 0.32, 'x', true); // Rollenenden
        for (const x of [-0.11, 0.11]) part(body, 0.035, 0.02, 0.15, TRIM, x, 1.27, 0.32, false);
        part(body, 0.12, 0.025, 0.05, DARK, 0, 1.33, 0.31, false);              // Tragegriff
        part(body, 0.05, 0.30, 0.02, DARK, 0, 0.98, 0.41, false);               // Mittelriemen
        part(body, 0.07, 0.04, 0.02, TRIM, 0, 1.06, 0.425, false);              // Riemenschnalle
        for (const side of [-1, 1]) part(body, 0.06, 0.12, 0.04, DARK, side * 0.16, 1.22, 0.19, false).rotation.x = -0.3; // Schultergurt
    } else {
        // Späher: kein Rucksack, nur eine flache Rückenplatte mit Funkgerät.
        part(body, 0.40, 0.34, 0.05, ARMOR_MID, 0, 0.98, 0.24);                  // flache Rückenplatte
        part(body, 0.30, 0.02, 0.02, TRIM, 0, 1.15, 0.27, false);                // Kante
        part(body, 0.10, 0.14, 0.05, DARK, -0.12, 0.94, 0.255, false);           // Funkgerät
        part(body, 0.025, 0.02, 0.012, TRIM, -0.12, 0.98, 0.285, false);         // LED
        part(body, 0.02, 0.02, 0.012, TRIM, -0.145, 0.93, 0.287, false);         // Knopf
        for (const side of [-1, 1]) {
            part(body, 0.05, 0.30, 0.025, DARK, side * 0.14, 1.00, 0.255, false); // Rückenriemen
            part(body, 0.05, 0.10, 0.035, DARK, side * 0.16, 1.19, 0.19, false).rotation.x = -0.3; // Schultergurt
        }
        part(body, 0.12, 0.025, 0.05, DARK, 0, 1.31, 0.23, false);               // Haken
    }

    // --- Kopf: vier klar getrennte Kopfsilhouetten (Helm, Kappe, Juggernaut, Kapuze) ---
    tube(body, 0.075, 0.09, 0.16, DARK, 0, 1.30, 0, true);                        // Hals
    part(body, 0.30, 0.07, 0.28, ARMOR_MID, 0, 1.24, 0.0);                       // Kragen
    part(body, 0.24, 0.09, 0.07, ARMOR, 0, 1.27, 0.13, false);                   // Nackenschutz

    if (variant === 0) {
        // Sturm: runder Helm mit Visier, Wangenschutz und Helmantenne.
        ball(body, 0.185, ARMOR, 0, 1.55, 0.005, { sx: 1.05, sy: 1.0, sz: 1.05 });   // Helmkalotte
        part(body, 0.09, 0.045, 0.24, ARMOR_MID, 0, 1.72, 0.02);                     // Helmfirst
        part(body, 0.035, 0.018, 0.20, TRIM, 0, 1.742, 0.02, false);                 // Firstkante
        part(body, 0.36, 0.06, 0.11, ARMOR_MID, 0, 1.625, -0.165);                   // Stirnplatte
        part(body, 0.32, 0.025, 0.035, TRIM, 0, 1.602, -0.218, false);               // Stirnkante
        part(body, 0.30, 0.20, 0.055, DARK, 0, 1.50, -0.195);                        // Gesichtsrecess
        part(body, 0.32, 0.022, 0.035, TRIM, 0, 1.585, -0.218, false);               // Visierrahmen oben
        part(body, 0.32, 0.022, 0.035, TRIM, 0, 1.47, -0.218, false);                // Visierrahmen unten
        for (const side of [-1, 1]) part(body, 0.022, 0.14, 0.035, TRIM, side * 0.16, 1.53, -0.218, false);
        neon(body, 0.26, 0.045, 0.018, accentMat, 0, 1.53, -0.245);                  // Visierschlitz
        for (const side of [-1, 1]) {
            part(body, 0.05, 0.15, 0.13, ARMOR, side * 0.18, 1.46, -0.12, false).rotation.z = side * 0.08; // Wangenschutz
            disc(body, 0.055, 0.04, DARK, side * 0.195, 1.52, 0.01, 'x', true);       // Ohrmuschel
            part(body, 0.035, 0.09, 0.13, DARK, side * 0.205, 1.55, 0.02, false);     // Helm-Rail
            part(body, 0.02, 0.02, 0.02, TRIM, side * 0.218, 1.575, -0.02, false);    // Rail-Schraube
        }
        part(body, 0.25, 0.07, 0.11, ARMOR_MID, 0, 1.38, -0.165);                    // Kieferschutz
        part(body, 0.20, 0.07, 0.09, DARK, 0, 1.39, -0.195);                         // Atemmaske
        for (const x of [-0.055, 0, 0.055]) part(body, 0.03, 0.015, 0.012, TRIM, x, 1.39, -0.245, false); // Lüftungsschlitze
        part(body, 0.27, 0.16, 0.06, ARMOR_MID, 0, 1.52, 0.185);                      // Hinterkopfplatte
        part(body, 0.07, 0.13, 0.03, TRIM, 0, 1.52, 0.215, false);                    // Hinterkopf-Rippe
        const antenna = tube(body, 0.005, 0.005, 0.15, 0x9aa0a8, 0.18, 1.84, 0.08);
        antenna.raycast = () => {};
        antenna.userData.noMerge = true;
        const antennaTip = ball(body, 0.01, accentMat, 0.18, 1.925, 0.08);
        antennaTip.raycast = () => {};
        antennaTip.userData.noMerge = true;
        antennaTip.userData.accent = true;
    } else if (variant === 1) {
        // Späher: Balaclava, Kappe mit Schirm, Headset und Brille statt Helm.
        ball(body, 0.185, DARK, 0, 1.55, 0.005, { sx: 1.02, sy: 1.02, sz: 1.02 });  // Kopf/Balaclava
        hemi(body, 0.205, ARMOR_MID, 0, 1.62, 0.01, { sx: 1.0, sy: 0.62, sz: 1.0 }); // runde Kappe
        part(body, 0.42, 0.028, 0.22, ARMOR, 0, 1.64, -0.175, false);                // Schirm
        part(body, 0.03, 0.02, 0.03, TRIM, 0, 1.752, 0.01, false);                   // Knopf
        part(body, 0.30, 0.09, 0.05, DARK, 0, 1.555, -0.175);                        // Brillenrahmen
        neon(body, 0.26, 0.038, 0.016, accentMat, 0, 1.555, -0.205);                 // Brille
        disc(body, 0.055, 0.045, DARK, 0.195, 1.53, 0.0, 'x', true);                 // Headset-Ohrmuschel
        part(body, 0.025, 0.13, 0.03, DARK, 0.20, 1.61, 0.0, false).rotation.z = 0.15; // Bügel
        part(body, 0.018, 0.018, 0.13, DARK, 0.16, 1.45, -0.09, false).rotation.x = -0.25; // Mikrofonarm
        part(body, 0.026, 0.026, 0.02, TRIM, 0.145, 1.43, -0.16, false);             // Mikrofonkapsel
        for (const [x, z, ry] of [[-0.09, -0.13, -0.2], [0.07, -0.15, 0.15], [0.0, -0.16, 0.0]]) {
            part(body, 0.18, 0.06, 0.06, DARK, x, 1.31, z, false).rotation.y = ry;   // Schal
        }
    } else if (variant === 2) {
        // Schwer: großer Juggernaut-Helm mit schmalem Visier und breitem Kinnschutz.
        ball(body, 0.215, ARMOR, 0, 1.55, 0.005, { sx: 1.06, sy: 1.0, sz: 1.08 }); // Helm
        part(body, 0.44, 0.10, 0.13, ARMOR_MID, 0, 1.64, -0.175);                    // Stirnplatte
        part(body, 0.40, 0.028, 0.04, TRIM, 0, 1.60, -0.235, false);                 // Stirnkante
        part(body, 0.28, 0.24, 0.06, DARK, 0, 1.50, -0.20);                          // Visierrecess
        neon(body, 0.24, 0.035, 0.018, accentMat, 0, 1.545, -0.245);                 // Visierschlitz
        part(body, 0.40, 0.09, 0.16, ARMOR_MID, 0, 1.36, -0.155);                    // Kinnschutz
        part(body, 0.34, 0.13, 0.10, DARK, 0, 1.34, -0.20);                          // Atemmaske
        for (const x of [-0.075, 0, 0.075]) part(body, 0.035, 0.02, 0.012, TRIM, x, 1.35, -0.255, false); // Schlitze
        part(body, 0.12, 0.06, 0.26, ARMOR, 0, 1.76, 0.02);                          // Helmfirst
        for (const side of [-1, 1]) {
            part(body, 0.08, 0.18, 0.11, ARMOR_MID, side * 0.21, 1.50, 0.0, false);  // Ohrenblock
            part(body, 0.04, 0.03, 0.03, TRIM, side * 0.225, 1.56, -0.04, false);    // Schraube
        }
        part(body, 0.34, 0.20, 0.06, ARMOR_MID, 0, 1.55, 0.19);                      // Hinterkopfplatte
        part(body, 0.06, 0.12, 0.03, TRIM, 0, 1.55, 0.215, false);                   // Rippe
    } else {
        // Phantom: Kapuze, Gasmaske mit zwei Filtern und leuchtender Brille.
        ball(body, 0.185, DARK, 0, 1.55, 0.005, { sx: 1.0, sy: 1.0, sz: 1.0 });      // Kopf
        plate(body, 0.40, 0.36, 0.10, 0.36, 0.32, ARMOR_MID, 0, 1.76, 0.03);     // Kapuze oben
        part(body, 0.38, 0.02, 0.30, TRIM, 0, 1.815, 0.03, false);                   // Kapuzennaht
        for (const side of [-1, 1]) {
            part(body, 0.075, 0.28, 0.26, ARMOR_MID, side * 0.20, 1.58, 0.04, false).rotation.z = side * 0.08; // Seiten
        }
        plate(body, 0.40, 0.50, 0.42, 0.10, 0.06, ARMOR_MID, 0, 1.42, 0.17);     // Nackenumhang
        part(body, 0.44, 0.03, 0.02, DARK, 0, 1.22, 0.24, false);                    // Saum
        part(body, 0.22, 0.14, 0.12, DARK, 0, 1.40, -0.19);                          // Gasmaske
        for (const side of [-1, 1]) {
            disc(body, 0.055, 0.06, DARK, side * 0.115, 1.42, -0.225, 'z', true);     // Filter
            disc(body, 0.035, 0.012, TRIM, side * 0.115, 1.42, -0.258, 'z', true);    // Filterkappe
        }
        part(body, 0.30, 0.07, 0.04, DARK, 0, 1.57, -0.185);                         // Brillenrahmen
        neon(body, 0.26, 0.038, 0.018, accentMat, 0, 1.57, -0.21);                   // Brille
    }

    // Helm, Kappe, Kapuze, Visier und Masken bleiben sichtbar und trefferbar. Für Kopftreffer
    // zählt nur die gemeinsame, unsichtbare Kugel; so hat jedes Modell dieselbe Kopftrefferfläche.
    const headProxy = new THREE.Mesh(ballGeo(HEAD_HIT_RADIUS), mat(0x000000));
    headProxy.position.set(HEAD_HIT_CENTER.x, HEAD_HIT_CENTER.y, HEAD_HIT_CENTER.z);
    headProxy.visible = false;
    body.add(headProxy);

    // --- Arme: feste Schulterpanzer, Oberarm und Unterarm über Zwei-Knochen-IK zum Griff ---
    // Die Hand sitzt exakt am Griffpunkt der Waffe; das Handgelenk ist der Endpunkt des
    // Unterarms. Dadurch knickt der Arm am Ellbogen, statt als gerader Stock zur Waffe zu laufen.
    const arms = [];
    const UPPER = 0.32;
    for (const side of [-1, 1]) {
        const support = side < 0;
        const S = new THREE.Vector3(side * 0.375, 1.12, -0.02);

        // Schulterpanzer bleibt fest am Torso und dreht nicht mit dem Oberarm mit.
        const pauldron = new THREE.Group();
        pauldron.position.copy(S);
        if (variant === 1) {
            // Späher: kleine, flache Schulterpolster.
            ball(pauldron, 0.10, ARMOR_MID, 0, 0, 0, { sx: 1.1, sy: 0.8, sz: 1.0 });
            hemi(pauldron, 0.115, ARMOR, 0, 0.02, 0, { sx: 1.0, sy: 0.55, sz: 1.0 }).rotation.z = side * 0.18;
            part(pauldron, 0.17, 0.025, 0.18, ARMOR_MID, 0, -0.005, 0).rotation.z = side * 0.22;
            neon(pauldron, 0.03, 0.016, 0.13, accentMat, side * 0.01, 0.10, -0.02).rotation.z = side * 0.22;
        } else if (variant === 2) {
            // Schwer: doppelte, breite Schulterplatten.
            ball(pauldron, 0.135, ARMOR_MID, 0, 0, 0, { sx: 1.12, sy: 0.8, sz: 1.08 });
            hemi(pauldron, 0.175, ARMOR, 0, 0.03, 0, { sx: 1.05, sy: 0.68, sz: 1.05 }).rotation.z = side * 0.30;
            hemi(pauldron, 0.15, ARMOR_MID, 0, -0.02, 0, { sx: 1.02, sy: 0.45, sz: 1.02 }).rotation.z = side * 0.30;
            part(pauldron, 0.29, 0.045, 0.26, ARMOR_MID, 0, -0.015, 0).rotation.z = side * 0.34;
            part(pauldron, 0.27, 0.016, 0.25, TRIM, 0, -0.045, 0).rotation.z = side * 0.34;
            neon(pauldron, 0.04, 0.02, 0.18, accentMat, side * 0.02, 0.14, -0.02).rotation.z = side * 0.30;
            part(pauldron, 0.06, 0.06, 0.04, TRIM, 0, 0.12, 0.09, false);
            if (side < 0) {
                part(pauldron, 0.08, 0.06, 0.10, DARK, -0.10, 0.10, -0.06, false); // Schulterlampe
                neon(pauldron, 0.03, 0.03, 0.02, accentMat, -0.10, 0.10, -0.115);
            }
        } else if (variant === 3) {
            // Phantom: nur die rechte Schulter ist gepanzert, links ein Stoffriemen.
            if (side > 0) {
                ball(pauldron, 0.115, ARMOR_MID, 0, 0, 0, { sx: 1.1, sy: 0.75, sz: 1.05 });
                hemi(pauldron, 0.15, ARMOR, 0, 0.025, 0, { sx: 1.0, sy: 0.60, sz: 1.02 }).rotation.z = side * 0.20;
                part(pauldron, 0.25, 0.04, 0.22, ARMOR_MID, 0, -0.01, 0).rotation.z = side * 0.30;
                neon(pauldron, 0.035, 0.02, 0.16, accentMat, side * 0.015, 0.125, -0.02).rotation.z = side * 0.28;
            } else {
                ball(pauldron, 0.10, DARK, 0, 0, 0, { sx: 1.05, sy: 0.8, sz: 1.0 });
                part(pauldron, 0.16, 0.05, 0.18, DARK, 0, 0.02, 0, false);
                part(pauldron, 0.10, 0.025, 0.14, TRIM, 0, 0.075, -0.02, false);
            }
        } else {
            ball(pauldron, 0.115, ARMOR_MID, 0, 0, 0, { sx: 1.1, sy: 0.75, sz: 1.05 }); // Schultergelenk
            hemi(pauldron, 0.145, ARMOR, 0, 0.025, 0, { sx: 1.0, sy: 0.62, sz: 1.05 }).rotation.z = side * 0.22; // Pauldron-Schale
            part(pauldron, 0.22, 0.035, 0.22, ARMOR_MID, 0, -0.005, 0).rotation.z = side * 0.28; // Panzerkante
            part(pauldron, 0.21, 0.012, 0.21, TRIM, 0, -0.03, 0).rotation.z = side * 0.28;      // helle Fuge
            neon(pauldron, 0.035, 0.02, 0.16, accentMat, side * 0.015, 0.125, -0.02).rotation.z = side * 0.28;
            part(pauldron, 0.05, 0.05, 0.035, TRIM, 0, 0.10, 0.09, false);            // Schultergurt-Schnalle
        }
        bakeGroup(pauldron, body);

        // Griffpunkt in Körperkoordinaten (das Gewehr steht noch nicht, die Werte sind fest).
        const G = support ? GRIP_L : GRIP_R;
        const P = new THREE.Vector3(G[0], RIFLE_Y + G[1], RIFLE_Z + G[2]);
        // Faustorientierung: rechte Faust senkrecht am Pistolengriff, linke Faust längs am
        // Handschutz. Das Handgelenk zeigt dabei nach unten bzw. hinten.
        const qHand = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, support ? Math.PI / 2 : 0, support ? 0 : -Math.PI / 2));

        const wristLocal = new THREE.Vector3(side < 0 ? -0.045 : 0.045, -0.048, 0.006).multiplyScalar(HAND_SCALE);
        const W = P.clone().add(wristLocal.clone().applyQuaternion(qHand));
        const { E, L } = solveArmIK(S, W, UPPER, side);

        const arm = new THREE.Group();
        arm.position.copy(S);
        arm.rotation.x = 0;
        const aim = new THREE.Group();
        aim.quaternion.setFromUnitVectors(_down, E.clone().sub(S).normalize());
        arm.add(aim);

        const upperR = variant === 2 ? 0.098 : variant === 1 ? 0.075 : 0.085;
        tube(aim, upperR, upperR - 0.015, UPPER, variant === 1 ? DARK : ARMOR, 0, -UPPER / 2, 0); // Oberarm
        if (variant !== 1) part(aim, 0.11, 0.15, 0.07, ARMOR_MID, 0, -UPPER * 0.48, -0.075, false); // Bizepsplatte
        if (variant === 2) part(aim, 0.13, 0.17, 0.08, ARMOR, 0, -UPPER * 0.5, -0.08, false); // schwere Platte
        neon(aim, 0.02, 0.10, 0.02, accentMat, 0.09, -UPPER * 0.55, 0);          // Neonstreifen

        const elbow = new THREE.Group();
        elbow.position.set(0, -UPPER, 0);
        const foreLocal = W.clone().sub(E).applyQuaternion(aim.quaternion.clone().invert()).normalize();
        elbow.quaternion.setFromUnitVectors(_down, foreLocal);
        ball(elbow, 0.08, ARMOR_MID, 0, 0, -0.015);                              // Ellbogenschoner
        part(elbow, 0.09, 0.09, 0.055, ARMOR, side * 0.045, 0, -0.06, false);    // Ellbogenplatte
        const foreR = variant === 2 ? 0.085 : variant === 1 ? 0.068 : 0.075;
        tube(elbow, foreR, foreR - 0.012, L - 0.02, variant === 1 ? DARK : ARMOR_MID, 0, -L / 2, 0); // Unterarm
        if (variant === 1) {
            for (const y of [-0.12, -0.20, -0.28]) part(elbow, 0.15, 0.018, 0.15, DARK, 0, y, 0, false); // Stoffwickel
        } else {
            plate(elbow, variant === 2 ? 0.15 : 0.12, variant === 2 ? 0.12 : 0.09, L - 0.03, variant === 2 ? 0.08 : 0.065, 0.05, ARMOR, 0, -L / 2, -0.075); // Unterarmschutz
            part(elbow, 0.02, L - 0.06, 0.02, TRIM, 0, -L / 2, -0.11, false);    // Unterarm-Rippe
        }
        tube(elbow, 0.065, 0.06, 0.06, DARK, 0, -(L - 0.03), 0, true);           // Handschuhstulpe
        part(elbow, 0.08, 0.035, 0.08, TRIM, 0, -(L - 0.02), 0, false);          // Stulpenring
        aim.add(elbow);

        // Hand ans Unterarmende setzen, aber mit der Griffachse der Waffe ausrichten. Das
        // Handgelenk liegt am Unterarmende; die Faust sitzt exakt auf dem Griffpunkt.
        const qHandElbow = elbow.quaternion.clone().invert()
            .multiply(aim.quaternion.clone().invert())
            .multiply(qHand);
        const hand = buildPlayerHand(side < 0);
        hand.scale.setScalar(HAND_SCALE);
        hand.quaternion.copy(qHandElbow);
        hand.position.copy(new THREE.Vector3(0, -L, 0)).sub(wristLocal.clone().applyQuaternion(qHandElbow));
        elbow.add(hand);
        aim.userData.handAnchor = new THREE.Vector3(0, -UPPER, 0)
            .add(new THREE.Vector3(0, -L, 0).applyQuaternion(elbow.quaternion));
        bakeGroup(elbow, aim);                                                   // Unterarmteile in den Arm backen
        body.add(arm);
        arms.push(arm);
    }

    // --- Gewehr vor der Brust: Gehäuse, Handschutz, Lauf, Zielfernrohr, Magazin, Kolben ---
    const rifle = new THREE.Group();
    rifle.position.set(0, RIFLE_Y, RIFLE_Z);
    const RIFLE_DARK = 0x262833;
    const RIFLE_MID = 0x4a4f5d;
    part(rifle, 0.11, 0.11, 0.36, RIFLE_DARK, 0, 0, 0);                  // Gehäuse
    part(rifle, 0.14, 0.08, 0.26, RIFLE_MID, 0, 0, -0.20);               // breiter Handschutz für die Stützhand
    part(rifle, 0.085, 0.08, 0.20, RIFLE_MID, 0, 0, -0.38);              // vorderer Handschutz
    part(rifle, 0.035, 0.035, 0.30, 0x0c0c12, 0, 0.01, -0.46);           // Lauf
    part(rifle, 0.05, 0.05, 0.06, 0x0c0c12, 0, 0.01, -0.63);             // Mündung
    part(rifle, 0.06, 0.06, 0.05, TRIM, 0, 0.01, -0.68, false);           // Mündungsbremse
    part(rifle, 0.075, 0.105, 0.22, RIFLE_DARK, 0, -0.01, 0.30);         // Kolben
    part(rifle, 0.085, 0.115, 0.025, TRIM, 0, -0.01, 0.405, false);       // Kolbenkappe
    part(rifle, 0.055, 0.035, 0.12, RIFLE_MID, 0, 0.075, 0.28);           // Wangenauflage
    part(rifle, 0.07, 0.18, 0.09, 0x14141c, 0, -0.15, -0.02).rotation.x = 0.12; // Magazin
    part(rifle, 0.09, 0.075, 0.07, 0x14141c, GRIP_R[0], -0.10, -0.02);    // Pistolengriff (erreicht die rechte Faust)
    part(rifle, 0.02, 0.05, 0.05, TRIM, GRIP_R[0], -0.09, -0.04, false);   // Abzugsbügel
    part(rifle, 0.05, 0.025, 0.26, 0x14141c, 0, 0.085, -0.08);            // Optik-Schiene
    const scope = tube(rifle, 0.032, 0.032, 0.13, 0x0c0c12, 0, 0.12, -0.07, true);
    scope.rotation.x = Math.PI / 2;                                       // Zielfernrohr liegt längs
    part(rifle, 0.045, 0.02, 0.025, TRIM, 0, 0.12, 0.005, false);         // Okularring
    neon(rifle, 0.032, 0.032, 0.01, accentMat, 0, 0.12, -0.14);           // Objektivlinse
    part(rifle, 0.02, 0.045, 0.02, TRIM, 0, 0.09, -0.32, false);          // Kornträger
    part(rifle, 0.02, 0.02, 0.10, TRIM, 0, 0.065, -0.42, false);          // Gasblock
    // Anker für die Griffprüfung: je Hand ein eigener Punkt statt des ganzen Gewehr-AABBs.
    const gripAnchor = new THREE.Object3D();
    gripAnchor.position.set(...GRIP_R);
    rifle.add(gripAnchor);
    const supportAnchor = new THREE.Object3D();
    supportAnchor.position.set(...SUPPORT_ANCHOR);
    rifle.add(supportAnchor);
    rifle.userData.gripAnchor = gripAnchor;
    rifle.userData.supportAnchor = supportAnchor;
    body.add(rifle);

    // Rüstungsteile batchen: je Material ein Mesh pro Gruppe statt eines pro Platte.
    mergeStatic(body, [accentMat]);
    for (const leg of legs) mergeStatic(leg, [accentMat]);
    for (const arm of arms) {
        mergeStatic(arm, [accentMat]);
        for (const child of arm.children) if (child.isGroup) mergeStatic(child, [accentMat]);
    }
    mergeStatic(rifle, [accentMat]);
    body.userData.model = variant;

    return { body, legs, arms, rifle, headProxy, rainbowMat };
}

// Kopftreffer-Regel: nur die gemeinsame, unsichtbare Kopfkugel zählt. Helm, Kappe und Kapuze
// dürfen die Kopftrefferfläche nicht vergrößern. Der Aufrufer prüft vorher die Trefferhöhe.
// Die Kugel liegt hinter der sichtbaren Helmfläche; die Reichweite (z. B. Messer) wird für
// diese eine Prüfung aufgehoben und danach wiederhergestellt.
function isHeadshot(raycaster, hitGroup) {
    const proxy = hitGroup && hitGroup.userData && hitGroup.userData.parts && hitGroup.userData.parts.headProxy;
    if (!proxy) return true; // Figur ohne Proxy: die Höhenprüfung entscheidet
    const far = raycaster.far;
    let hit = false;
    try {
        raycaster.far = Infinity;
        hit = raycaster.intersectObject(proxy, false).length > 0;
    } finally {
        raycaster.far = far;
    }
    return hit;
}

// Eine Trefferzone für alle Figuren: Höhe über den Füßen plus gemeinsame Kopfkugel.
export function playerHitPart(raycaster, hitGroup, point) {
    const rel = point.y - hitGroup.position.y;
    if (rel > 1.45 && isHeadshot(raycaster, hitGroup)) return 'head';
    return rel > 1.0 ? 'chest' : rel > 0.6 ? 'stomach' : 'legs';
}

export function createPlayerMesh(id, skinId = 0, variant = null) {
    const group = new THREE.Group();
    group.userData.id = id; // Wichtig für Raycasting-Treffererkennung (main.js sucht userData.id nach oben)

    const parts = buildBody(group, id, skinId, variant);
    group.userData.parts = parts;
    group.userData.skinId = skinId;
    group.userData.rainbowMat = parts.rainbowMat;
    group.userData.phase = Math.random() * Math.PI * 2;
    group.userData.idlePhase = Math.random() * Math.PI * 2;
    group.userData.blend = 0;       // 0 = steht, 1 = läuft (weich übergeblendet)
    group.userData.lastMove = 0;
    group.userData.yaw = 0;         // aktuell dargestellte Blickrichtung
    group.userData.targetYaw = 0;   // Zielrichtung (vom Server oder aus der Laufrichtung)
    group.userData.hasNetYaw = false;

    return group;
}

// Gibt die pro Figur gebatchten Geometrien frei. Die geteilten Cache-Geometrien (Rundteile,
// Hände) tragen die Markierung nicht und bleiben erhalten.
export function disposePlayerMesh(mesh) {
    if (!mesh) return;
    mesh.traverse(o => {
        const geo = o.geometry;
        if (geo && geo.userData && geo.userData.merged) geo.dispose();
    });
}

// Skin eines vorhandenen Spielers wechseln (Körper neu aufbauen; Nametag und Animationszustand bleiben erhalten)
export function applySkin(mesh, skinId) {
    if (!mesh || !mesh.userData.parts || mesh.userData.skinId === skinId) return;
    disposePlayerMesh(mesh.userData.parts.body);
    mesh.remove(mesh.userData.parts.body);
    const parts = buildBody(mesh, mesh.userData.id, skinId);
    mesh.userData.parts = parts;
    mesh.userData.skinId = skinId;
    mesh.userData.rainbowMat = parts.rainbowMat;
}

// Blickrichtung (Yaw in Radiant, 0 = nach -Z) setzen — kommt von main.js aus dem 'playerMoved'-Event
export function setPlayerFacing(mesh, yaw) {
    if (!mesh || !Number.isFinite(yaw)) return;
    mesh.userData.targetYaw = yaw;
    mesh.userData.hasNetYaw = true;
}

// Setzt eine Figur in die ruhende Frontalansicht (z. B. für die 3D-Vorschau). Blickrichtung und
// Bewegungszustand gehören hierher, damit die Vorschau keine Animationsfelder selbst schreibt.
export function resetPlayerIdle(mesh) {
    if (!mesh || !mesh.userData) return;
    const u = mesh.userData;
    u.yaw = 0;
    u.targetYaw = 0;
    u.hasNetYaw = false;
    u.blend = 0;
    u.lastMove = -Infinity;
    u.phase = 0;
    u.idlePhase = 0;
    u.lx = mesh.position.x;
    u.lz = mesh.position.z;
    if (u.parts) {
        const { body, legs, arms, rifle } = u.parts;
        body.rotation.y = 0;
        body.position.y = 0;
        legs[0].rotation.x = 0;
        legs[1].rotation.x = 0;
        arms[0].rotation.x = 0;
        arms[1].rotation.x = 0;
        rifle.position.y = RIFLE_Y;
    }
}

function angleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
}

// Pro Frame aufrufen (mit delta in Sekunden): Lauf-Animation, ruhiges Atmen im Stand + Blickrichtung
export function updatePlayerAnimations(playerMeshesList, delta) {
    const now = performance.now();
    const smooth = Math.min(1, delta * 10);

    for (const mesh of playerMeshesList) {
        const u = mesh.userData;
        if (!u.parts) continue;

        // Bewegung erkennen: Positionen kommen nur mit Netzwerk-Takt, deshalb gilt "läuft" noch kurz nach der letzten Änderung
        const p = mesh.position;
        if (u.lx === undefined) { u.lx = p.x; u.lz = p.z; }
        const dx = p.x - u.lx, dz = p.z - u.lz;
        if (dx * dx + dz * dz > 1e-5) {
            u.lastMove = now;
            // Ohne Blickrichtung vom Server: in Laufrichtung schauen
            if (!u.hasNetYaw && dx * dx + dz * dz > 1e-3) u.targetYaw = Math.atan2(-dx, -dz);
            u.lx = p.x; u.lz = p.z;
        }
        const moving = now - u.lastMove < 250;
        u.blend += ((moving ? 1 : 0) - u.blend) * smooth;
        u.phase += delta * 10 * u.blend;
        u.idlePhase = (u.idlePhase || 0) + delta;

        // Blickrichtung weich nachführen (kürzester Weg)
        u.yaw -= angleDiff(u.yaw, u.targetYaw) * smooth;
        if (u.rainbowMat) u.rainbowMat.color.setHSL((now / 2500) % 1, 1, 0.55); // Regenbogen-Skin
        const { body, legs, arms, rifle } = u.parts;
        body.rotation.y = u.yaw;

        // Beine gegengleich schwingen, Körper wippt leicht; im Stand ein ruhiges Atmen
        const s = Math.sin(u.phase);
        legs[0].rotation.x = s * 0.75 * u.blend;
        legs[1].rotation.x = -s * 0.75 * u.blend;
        // Atmen blendet nach dem Ausrichten kurz ein (resetPlayerIdle lässt die Figur exakt still).
        const idleAmp = Math.max(0, Math.min(1, (u.idlePhase - 0.15) * 4));
        const breathe = Math.sin(u.idlePhase * 1.6) * 0.006 * idleAmp * (1 - u.blend * 0.6);
        body.position.y = Math.abs(Math.cos(u.phase)) * 0.05 * u.blend + breathe;

        // Arme + Gewehr bleiben vorn, wippen beim Laufen mit und atmen im Stand gegenläufig
        const sway = Math.sin(u.phase * 2) * 0.04 * u.blend;
        const idle = Math.sin(u.idlePhase * 1.3) * 0.012 * idleAmp * (1 - u.blend);
        arms[0].rotation.x = sway + idle;
        arms[1].rotation.x = sway - idle;
        rifle.position.y = RIFLE_Y + sway * 0.3 + breathe * 0.3;
    }
}

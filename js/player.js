// player.js — eigener Spieler-Skin, komplett aus Code gebaut (kein FBX-Modell, keine externen Bibliotheken).
// "Neon-Soldat": runder Helm mit leuchtendem Visier, getaperte Rüstung mit Weste und Magazintaschen,
// Rucksack mit Funkgerät, Schulter-, Ellbogen- und Knieschoner, behandschuhte Hände und Neon-Akzente.
// Jeder Spieler bekommt anhand seiner ID eine feste Akzentfarbe. Lauf-Animation (Beine/Arme/Wippen)
// läuft automatisch, sobald sich die Position ändert. Blickrichtung kommt vom Server (setPlayerFacing).
//
// Maße: Der Gruppen-Ursprung liegt 0.5 über dem Boden (main.js sendet pos.y - 1.5, Augenhöhe = 2.0 über
// dem Boden). Die Füße liegen deshalb bei y = -0.5, die Augen bei y = +1.5.

import { SKINS } from './skins.js';
import { playerSkinMaterial } from './skintex.js';
import { buildPlayerHand } from './hands.js';
import { shadeGeometry } from './gunparts.js';

const FOOT_Y = -0.5;
const PALETTE = [0x00f0ff, 0xff2bd6, 0xffaa00, 0x39ff14, 0x9d00ff, 0xff3355, 0xffee00, 0x3d7bff];

const EDGE = 0x4a4a5e;

// Geometrien/Materialien werden geteilt -> kaum Speicher pro Spieler. Alle Körpergeometrien bekommen
// eine gebackene Vertex-Helligkeit (wie die Waffen), damit gerundete Teile plastisch wirken. Skin-
// Muster ignorieren die Vertexfarben und legen weiter ihre Textur darüber.
const geoCache = new Map();
function boxGeo(w, h, d) {
    const key = w + '_' + h + '_' + d;
    if (!geoCache.has(key)) {
        const g = shadeGeometry(new THREE.BoxGeometry(w, h, d));
        g.userData = { edges: new THREE.EdgesGeometry(g) };
        geoCache.set(key, g);
    }
    return geoCache.get(key);
}
const roundGeoCache = new Map();
function tubeGeo(rTop, rBottom, len, seg) {
    const key = 'c' + rTop + '_' + rBottom + '_' + len + '_' + seg;
    if (!roundGeoCache.has(key)) roundGeoCache.set(key, shadeGeometry(new THREE.CylinderGeometry(rTop, rBottom, len, seg, 1)));
    return roundGeoCache.get(key);
}
function ballGeo(r, seg) {
    const key = 's' + r + '_' + seg;
    if (!roundGeoCache.has(key)) roundGeoCache.set(key, shadeGeometry(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2))));
    return roundGeoCache.get(key);
}
const matCache = new Map();
function mat(color) {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color, vertexColors: true }));
    return matCache.get(color);
}
const edgeMat = new THREE.LineBasicMaterial({ color: EDGE });

// Ein kantiges Rüstungsteil: Box, optional mit heller Kantenlinie (gibt der ungelitteten Fläche Kontur)
function part(parent, w, h, d, color, x, y, z, edge = true) {
    const geo = boxGeo(w, h, d);
    const m = new THREE.Mesh(geo, typeof color === 'object' ? color : mat(color)); // Zahl = geteiltes Material, Objekt = eigenes Material
    m.position.set(x, y, z);
    if (edge) {
        const lines = new THREE.LineSegments(geo.userData.edges, edgeMat);
        lines.raycast = () => {}; // Kantenlinien dürfen nicht an der Trefferprüfung teilnehmen (Line-Raycasts haben 1 m Toleranz!)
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
function tube(parent, rTop, rBottom, len, color, x, y, z) {
    const m = new THREE.Mesh(tubeGeo(rTop, rBottom, len, 12), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
}
function ball(parent, r, color, x, y, z, { sx = 1, sy = 1, sz = 1 } = {}) {
    const m = new THREE.Mesh(ballGeo(r, 14), typeof color === 'object' ? color : mat(color));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
}

// Batcht die vielen kleinen Boxen einer Gruppe je Material zu einem Mesh und fasst ihre
// Kantenlinien zu einer Linie zusammen. Runde Silhouette-Teile (Helm, Schulter-/Ellbogen-/
// Knieschoner, Gliedmaßen) und die Akzentteile bleiben einzeln — sie tragen den Look und
// kosten nur wenige Draw-Calls. Die geteilten Geometrien aus den Caches werden nicht entsorgt.
function mergeBoxes(group, keepMaterials = []) {
    const byMat = new Map();
    const edgeArrays = [];
    const merged = [];
    for (const mesh of group.children) {
        if (!mesh.isMesh || mesh.geometry.type !== 'BoxGeometry' || keepMaterials.includes(mesh.material)) continue;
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

function hashId(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
    return Math.abs(h);
}

// Setzt eine behandschuhte Faust aus hands.js ans Ende eines Armpivots (statt der alten dunklen
// Handbox). Die Handfläche zeigt zur Waffe, die Griffachse läuft in Verlängerung des Unterarms:
// rechts zeigt die +x-Achse der Faust zum Handgelenk, links ist sie gespiegelt und das Handgelenk
// liegt am -x-Ende, deshalb dreht sich dort die Achse um. Die Armdrehung wird herausgerechnet, damit
// die Faust ans Armende passt und die Wippe der Lauf-Animation mitmacht.
function addGlovedHand(pivot, side) {
    const armDir = new THREE.Vector3(0, -1, 0).applyQuaternion(pivot.quaternion);
    const handX = side < 0 ? armDir : armDir.clone().negate();
    const handZ = new THREE.Vector3().crossVectors(handX, new THREE.Vector3(0, 1, 0)).normalize();
    const handY = new THREE.Vector3().crossVectors(handZ, handX).normalize();
    const hand = buildPlayerHand(side < 0);
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(handX, handY, handZ));
    hand.quaternion.premultiply(pivot.quaternion.clone().invert());
    hand.position.set(0, -0.68, 0);
    hand.scale.setScalar(1.05);
    pivot.add(hand);
}

// Drei Ausrüstungs-Kits: Der Standard-Soldat und die Charakter-Skins unterscheiden sich nicht nur
// in der Textur, sondern auch in der Silhouette (Helmaufsatz, Rucksack, Funkgerät).
// 0 = Sturm (Antenne + Funkgerät), 1 = Späher (Headset, schlanker Rucksack), 2 = Schwer (breiter
// Rucksack mit Kanistern, Stirnplatte).
function kitVariant(skin, override) {
    if (Number.isInteger(override) && override >= 0 && override <= 2) return override;
    return skin.target === 'char' ? skin.id % 3 : 0;
}

// Baut den Körper (Rüstung, Kopf, Arme, Gewehr ...) passend zum Skin in "group" und gibt die animierten Teile zurück
function buildBody(group, id, skinId, variantOverride = null) {
    const skin = SKINS[skinId] || SKINS[0];
    const variant = kitVariant(skin, variantOverride);
    const DARK = skin.dark;
    // Mit Muster-Skin tragen Rüstung und Polster das Muster (zwei Helligkeiten für Tiefe), sonst einfache Farben
    const ARMOR = skin.pattern ? playerSkinMaterial(skin, 1.0) : skin.armor;
    const ARMOR_MID = skin.pattern ? playerSkinMaterial(skin, 0.8) : skin.mid;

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

    const hipY = FOOT_Y + 0.95; // 0.45

    // --- Beine (Pivot an der Hüfte, damit sie von dort aus schwingen) ---
    const legs = [];
    for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.16, hipY, 0);
        tube(pivot, 0.115, 0.095, 0.42, ARMOR, 0, -0.22, 0);                    // Oberschenkel
        part(pivot, 0.21, 0.26, 0.07, ARMOR_MID, 0, -0.22, -0.095, false);      // Oberschenkelplatte
        ball(pivot, 0.085, ARMOR_MID, 0, -0.46, -0.03, { sx: 1.1, sy: 0.8 });   // Knieschoner
        tube(pivot, 0.09, 0.075, 0.35, ARMOR_MID, 0, -0.69, 0);                 // Wade
        part(pivot, 0.15, 0.25, 0.05, ARMOR, 0, -0.69, -0.085, false);          // Schienbeinplatte
        part(pivot, 0.24, 0.15, 0.33, DARK, 0, -0.87, -0.045);                  // Stiefel
        part(pivot, 0.22, 0.09, 0.12, DARK, 0, -0.885, -0.235, false);          // Stiefelkappe
        part(pivot, 0.25, 0.03, 0.35, 0x08080c, 0, -0.935, -0.04, false);       // Sohle
        neon(pivot, 0.025, 0.05, 0.16, accentMat, side * 0.125, -0.85, -0.02); // Neonstreifen am Stiefel
        if (side > 0) part(pivot, 0.08, 0.15, 0.10, DARK, 0.115, -0.28, 0, false);    // Oberschenkel-Tasche
        body.add(pivot);
        legs.push(pivot);
    }

    // --- Oberkörper: getaperte Rüstung, Weste mit Magazintaschen, Gürtel mit Schloss ---
    part(body, 0.64, 0.09, 0.40, DARK, 0, hipY + 0.06, 0);                       // Gürtel
    part(body, 0.50, 0.26, 0.30, ARMOR, 0, 0.62, 0);                             // Bauch
    part(body, 0.62, 0.46, 0.36, ARMOR, 0, 0.96, 0);                             // Brust
    part(body, 0.52, 0.38, 0.08, ARMOR_MID, 0, 0.98, -0.20);                     // Westenplatte
    part(body, 0.34, 0.16, 0.06, ARMOR_MID, 0, 0.63, -0.17, false);              // Bauchplatte
    neon(body, 0.10, 0.06, 0.02, accentMat, 0, hipY + 0.025, -0.205);             // Gürtelschloss
    for (const x of [-0.14, 0, 0.14]) part(body, 0.10, 0.12, 0.06, DARK, x, 0.81, -0.215, false); // Magazintaschen
    for (const side of [-1, 1]) {
        part(body, 0.10, 0.14, 0.12, DARK, side * 0.33, 0.47, 0.02, false);      // Hüfttaschen
        part(body, 0.12, 0.40, 0.10, ARMOR_MID, side * 0.30, 0.97, 0, false);    // Seitenplatte
        // Westen-Tragegurte über der Brust
        part(body, 0.05, 0.34, 0.025, DARK, side * 0.15, 1.05, -0.247, false);
    }

    // --- Rucksack: je Kit unterschiedlich; der Deckel trägt Rüstungsfarbe, nur Riemen/Funkgerät
    // bleiben dunkel, damit der Rücken nicht als schwarze Fläche liest.
    if (variant === 2) {
        part(body, 0.50, 0.52, 0.20, ARMOR_MID, 0, 0.95, 0.30);                  // breiter Rucksack
        part(body, 0.34, 0.08, 0.16, ARMOR_MID, 0, 1.25, 0.30);                  // Deckel
        for (const side of [-1, 1]) tube(body, 0.045, 0.045, 0.34, DARK, side * 0.18, 1.0, 0.42); // Kanister
    } else if (variant === 1) {
        part(body, 0.36, 0.38, 0.12, ARMOR_MID, 0, 0.95, 0.255);                 // schlanker Rucksack
        part(body, 0.24, 0.06, 0.10, ARMOR_MID, 0, 1.16, 0.255);                 // Deckel
        part(body, 0.30, 0.04, 0.02, DARK, 0, 1.03, 0.32, false);                // Riemen
    } else {
        part(body, 0.44, 0.46, 0.16, ARMOR_MID, 0, 0.94, 0.28);                  // Rucksack
        part(body, 0.30, 0.10, 0.14, ARMOR_MID, 0, 1.18, 0.28);                  // Deckel
        for (const side of [-1, 1]) part(body, 0.05, 0.28, 0.02, DARK, side * 0.13, 1.0, 0.365, false); // Rucksack-Gurte
        part(body, 0.10, 0.16, 0.06, DARK, -0.13, 1.05, 0.375, false);           // Funkgerät
        tube(body, 0.005, 0.005, 0.22, 0x9aa0a8, 0.14, 1.16, 0.37).raycast = () => {}; // Funkantenne (nur Optik)
    }

    // --- Kopf: runder Helm mit Visier, Atemmaske, Wangenschutz und Antenne ---
    tube(body, 0.075, 0.09, 0.16, DARK, 0, 1.30, 0);                             // Hals
    part(body, 0.30, 0.06, 0.28, ARMOR_MID, 0, 1.255, 0, false);                 // Kragen
    ball(body, 0.235, ARMOR, 0, 1.55, 0.005, { sy: 1.02 });                      // Helmkalotte
    part(body, 0.40, 0.08, 0.34, ARMOR_MID, 0, 1.70, 0.02);                      // Helmplatte
    part(body, 0.32, 0.20, 0.06, DARK, 0, 1.50, -0.215);                         // Gesichtsplatte
    neon(body, 0.29, 0.045, 0.02, accentMat, 0, 1.525, -0.248);                  // leuchtender Visierschlitz
    part(body, 0.24, 0.08, 0.12, ARMOR_MID, 0, 1.385, -0.155, false);            // Atemmaske
    for (const side of [-1, 1]) {
        part(body, 0.05, 0.15, 0.11, ARMOR, side * 0.205, 1.46, -0.14, false);   // Wangenschutz
        part(body, 0.035, 0.09, 0.15, DARK, side * 0.225, 1.55, 0.02, false);    // Helm-Rail
    }
    if (variant === 1) {
        // Späher: Headset statt Helmantenne.
        part(body, 0.04, 0.11, 0.08, DARK, 0.225, 1.53, -0.02, false);           // Ohrmuschel
        part(body, 0.018, 0.018, 0.12, DARK, 0.18, 1.46, -0.10, false).rotation.x = -0.25; // Mikrofonarm
    } else if (variant === 2) {
        // Schwer: Stirnplatte über dem Visier.
        part(body, 0.36, 0.05, 0.10, ARMOR_MID, 0, 1.645, -0.195);               // Stirnplatte
    } else {
        tube(body, 0.006, 0.006, 0.20, 0x9aa0a8, 0.20, 1.80, 0.08).raycast = () => {}; // Antenne (nur Optik)
        const antennaTip = ball(body, 0.012, accentMat, 0.20, 1.90, 0.08);       // Antennenspitze
        antennaTip.raycast = () => {};
        antennaTip.userData.accent = true;
    }

    // --- Arme: runde Schultern, Ellbogenschoner, Unterarmschutz und Stulpe ---
    // (Euler-Reihenfolge YXZ: erst nach vorn, dann nach innen)
    const arms = [];
    for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.38, 1.12, -0.02);
        pivot.rotation.order = 'YXZ';
        pivot.rotation.x = 1.25 + (side < 0 ? 0.12 : 0);
        pivot.rotation.y = side * 0.42;
        ball(pivot, 0.115, ARMOR_MID, 0, 0, 0, { sx: 1.15, sy: 0.75, sz: 1.05 });  // Schulterkugel
        // Kleiner, schräg sitzender Schulterpanzer direkt auf der Kugel (keine Flügel-Silhouette).
        part(pivot, 0.20, 0.05, 0.22, ARMOR_MID, 0, 0.045, 0).rotation.z = side * 0.45;
        neon(pivot, 0.03, 0.02, 0.14, accentMat, 0, 0.075, -0.02).rotation.z = side * 0.45;
        tube(pivot, 0.085, 0.07, 0.32, ARMOR, 0, -0.18, 0);                      // Oberarm
        ball(pivot, 0.072, ARMOR_MID, 0, -0.355, -0.005);                        // Ellbogenschoner
        tube(pivot, 0.075, 0.058, 0.27, ARMOR_MID, 0, -0.50, 0);                 // Unterarm
        part(pivot, 0.10, 0.20, 0.06, ARMOR, 0, -0.50, -0.07, false);            // Unterarmplatte
        neon(pivot, 0.02, 0.10, 0.02, accentMat, 0.095, -0.18, 0);               // Neonstreifen
        tube(pivot, 0.066, 0.06, 0.055, DARK, 0, -0.635, 0);                     // Handschuhstulpe
        addGlovedHand(pivot, side);                                              // behandschuhte Faust
        body.add(pivot);
        arms.push(pivot);
    }

    // --- Gewehr vor der Brust ---
    const rifle = new THREE.Group();
    rifle.position.set(0, 0.96, -0.55);
    part(rifle, 0.12, 0.16, 0.62, 0x1a1a24, 0, 0, 0);                 // Gehäuse
    part(rifle, 0.05, 0.05, 0.40, 0x0c0c12, 0, 0.02, -0.5);           // Lauf
    part(rifle, 0.125, 0.025, 0.34, DARK, 0, 0.09, -0.04);            // Optik-Schiene
    part(rifle, 0.08, 0.20, 0.09, DARK, 0, -0.16, 0.04);              // Magazin
    part(rifle, 0.09, 0.10, 0.16, DARK, 0, -0.01, 0.37);              // Schulterstütze
    body.add(rifle);

    // Rüstungsteile batchen: je Material ein Mesh pro Gruppe statt eines pro Platte.
    mergeBoxes(body, [accentMat]);
    for (const leg of legs) mergeBoxes(leg, [accentMat]);
    for (const arm of arms) mergeBoxes(arm, [accentMat]);
    mergeBoxes(rifle);

    return { body, legs, arms, rifle, rainbowMat };
}

export function createPlayerMesh(id, skinId = 0, variant = null) {
    const group = new THREE.Group();
    group.userData.id = id; // Wichtig für Raycasting-Treffererkennung (main.js sucht userData.id nach oben)

    const parts = buildBody(group, id, skinId, variant);
    group.userData.parts = parts;
    group.userData.skinId = skinId;
    group.userData.rainbowMat = parts.rainbowMat;
    group.userData.phase = Math.random() * Math.PI * 2;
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
    u.lastMove = 0;
    u.phase = 0;
    u.lx = mesh.position.x;
    u.lz = mesh.position.z;
    if (u.parts && u.parts.body) {
        u.parts.body.rotation.y = 0;
        u.parts.body.position.y = 0;
    }
}

function angleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
}

// Pro Frame aufrufen (mit delta in Sekunden): Lauf-Animation + Blickrichtung aller Spieler-Meshes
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

        // Blickrichtung weich nachführen (kürzester Weg)
        u.yaw -= angleDiff(u.yaw, u.targetYaw) * smooth;
        if (u.rainbowMat) u.rainbowMat.color.setHSL((now / 2500) % 1, 1, 0.55); // Regenbogen-Skin
        const { body, legs, arms, rifle } = u.parts;
        body.rotation.y = u.yaw;

        // Beine gegengleich schwingen, Körper wippt leicht
        const s = Math.sin(u.phase);
        legs[0].rotation.x = s * 0.75 * u.blend;
        legs[1].rotation.x = -s * 0.75 * u.blend;
        body.position.y = Math.abs(Math.cos(u.phase)) * 0.05 * u.blend;

        // Arme + Gewehr bleiben vorn, wippen nur leicht mit
        const sway = Math.sin(u.phase * 2) * 0.04 * u.blend;
        arms[0].rotation.x = 1.25 + sway + 0.12;
        arms[1].rotation.x = 1.25 + sway;
        rifle.position.y = 0.96 + sway * 0.4;
    }
}

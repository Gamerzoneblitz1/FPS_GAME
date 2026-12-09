// hands.js — behandschuhte Hände für die Waffe: in der Ego-Ansicht im Spiel, in der 3D-Inspect-Ansicht
// im Inventar und am Spielermodell (andere Spieler, Bots und Charakter-Vorschau). Eine Faust umschließt
// den Griff: die vier gegliederten Finger greifen von der Handrückenseite über den Griff zur Handfläche,
// der Daumen liegt am linken Rand der Handflächenseite. Die Hand wird über eine Tabelle an den Griffpunkt
// der jeweiligen Waffe gesetzt (Waffenlokal: Mündung -z, oben +y). In der Ego-Ansicht kommen Unterarme
// dazu, die von unten aus dem Bild kommen — so ist sichtbar, dass die Waffe gehalten wird.
import { box, cyl, sphere, mat, shadeGeometry } from './gunparts.js';

// Zwei Paletten: Die Inventar-Vorschau steht vor einem dunklen Hintergrund und zeigt helles Leder.
// Die Finger sind bewusst eine Stufe dunkler als Handrücken und Handfläche, die Knöchelpolster
// heller: so bleiben die einzelnen Finger auch klein im Inventar als Finger lesbar. Im Spiel
// sollen die Handschuhe dagegen vor Holz und Waffenmetall auffallen: mittelbraunes Leder und
// helle Knöchelpolster.
export const PREVIEW_PALETTE = {
    glove: 0x9a7b56, gloveL: 0x745639, pad: 0xd2b78c, palm: 0x4f3a27, cuff: 0x2a2118
};
const VIEW_PALETTE = {
    glove: 0x6a5138, gloveL: 0x8a6a48, pad: 0xb89a6c, palm: 0x3a2b1d, cuff: 0x14100c, sleeve: 0x0d1014
};
// Dritte Person: Die Spielerfigur steht im Spiel einige Meter entfernt im Bild. Die Handschuhe
// bekommen deshalb das hellere Leder der Vorschau mit kräftigen Polstern, damit Hand und Finger
// auch auf Distanz lesbar bleiben. Den Unterarm stellt das Spielermodell, ein Ärmel entfällt hier.
export const PLAYER_PALETTE = {
    glove: 0x8a6a48, gloveL: 0x6f5439, pad: 0xc2a575, palm: 0x3a2b1d, cuff: 0x1a130d
};

// Pose nur für die Inventar-Vorschau. Die Ego-Hände (buildViewHands) behalten die alte Ausrichtung.
// Bei Schusswaffen zeigt die Handfläche mit Fingerspitzen und Daumen zur Kamera; das Messer wird
// leicht gedreht, damit Daumen und Fingerring in der Seitenansicht frei bleiben.
const PREVIEW_POSE = {
    knifeRoll: Math.PI / 6,
    knifeForward: -0.018,            // Faust zum Blatt schieben, damit der Fingerring frei bleibt
    supportOut: -0.035               // Stützhand zur Kamera aus dem Handschutz holen
};

// Ego-Ansicht: Standardversatz; nur breite Handschützer und der R8 haben eigene Werte.
// Die Inventar-Vorschau liest nichts davon, sie kennt nur GRIPS.
const VIEW_DEFAULT = { rightZ: 0.035, left: [-0.045, 0.02, 0.015] };
const VIEW_SUPPORT = {
    4: [-0.12, 0.06, 0.015],     // Nova
    17: [-0.125, 0.07, 0.015],   // P90
    18: [-0.12, 0.06, 0.015]     // XM1014
};
const VIEW_R8 = 5;               // R8 Revolver
const VIEW_R8_RISE = 0.04;

// Griffpunkte je Waffe (Index aus WEAPON_CONFIGS): rechte Hand [y, z], linke Hand [y, z] oder
// ohne Eintrag. x ist bei allen Griffen 0 (die Waffe liegt mittig in der Hand).
export const GRIPS = {
    0:  { r: [-0.082, 0.107], l: [0.005, -0.34] },        // AK-47
    1:  { r: [-0.09, 0.075] },                            // Desert Eagle
    2:  { r: [-0.045, 0.115], l: [-0.02, -0.52] },        // AWP
    3:  { r: [-0.07, 0.1], l: [-0.01, -0.25] },           // MP5-SD
    4:  { r: [-0.07, 0.12], l: [-0.01, -0.35] },          // Nova
    5:  { r: [-0.115, 0.1] },                             // R8 Revolver
    6:  { r: [-0.012, 0.025] },                           // Messer, Fingerring bleibt frei
    7:  { r: [-0.08, 0.08] },                             // Glock-18
    8:  { r: [-0.083, 0.08] },                            // USP-S
    9:  { r: [-0.085, 0.075] },                           // P250
    10: { r: [-0.075, 0.1], l: [0.005, -0.33] },          // M4A4
    11: { r: [-0.075, 0.1], l: [0.005, -0.33] },          // M4A1-S
    12: { r: [-0.08, 0.1], l: [0.005, -0.32] },           // Galil AR
    13: { r: [-0.135, 0.09], l: [0, -0.29] },             // AUG
    14: { r: [-0.14, 0.1], l: [0, -0.3] },                // SG 553
    15: { r: [-0.085, 0.1], l: [0, -0.2] },               // MAC-10
    16: { r: [-0.085, 0.1], l: [-0.01, -0.17] },          // MP9
    17: { r: [-0.1, 0.1], l: [0, -0.31] },                // P90
    18: { r: [-0.07, 0.12], l: [-0.01, -0.35] },          // XM1014
    19: { r: [-0.05, 0.12], l: [-0.01, -0.46] }           // SSG 08
};

// Unterarm am +x-Ende der Faust (dort liegt das Handgelenk bei beiden Griffarten).
// `dir` zeigt in Handkoordinaten dorthin, wo der Arm aus dem Bild läuft; das Ärmelende
// liegt weit genug weg, dass es beim Zielen nicht vor der Kamera auftaucht.
// Bei der gespiegelten linken Hand liegt das Handgelenk am -x-Ende.
const _armX = new THREE.Vector3(1, 0, 0);
function addArm(hand, dir, pal, mirror) {
    const arm = new THREE.Group();
    arm.userData.arm = true;
    arm.position.set(mirror ? -0.045 : 0.045, -0.048, 0.006);
    arm.quaternion.setFromUnitVectors(_armX, new THREE.Vector3(dir[0], dir[1], dir[2]).normalize());
    cyl(arm, 0.043, 0.055, pal.cuff, 0.022, 0, 0, 'x', { seg: 14, edge: null });      // Handschuhstulpe
    cyl(arm, 0.048, 0.30, pal.sleeve, 0.20, 0, 0, 'x', { r2: 0.04, seg: 14, edge: null }); // Ärmel
    mergeByMaterial(arm);
    hand.add(arm);
}

// Knochen zwischen zwei Punkten (beliebige Richtung in der yz-Ebene). Die alten Finger waren
// nur achsenparallele Zylinder und dadurch ein einziger Block; so bekommt jedes Fingerglied
// eine eigene Richtung und die Faust einen echten, gerundeten Umriss.
const _boneUp = new THREE.Vector3(0, 1, 0);
function bone(g, a, b, r, color, seg = 8) {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = dir.length();
    if (len < 1e-5) return;
    const geo = shadeGeometry(new THREE.CylinderGeometry(r * 0.94, r, len, seg, 1));
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(_boneUp, dir.normalize());
    m.userData.body = true;
    m.userData.baseColor = color;
    g.add(m);
    return m;
}

// Eine Faust um einen Griff, der lokal entlang x läuft. Die Kamera der Inventar-Ansicht steht
// auf der Handflächenseite (+z): dort liegen die Fingerspitzen und der Daumen, dahinter die
// dunkle Handfläche. Die vier Finger sind einzeln gegliedert (Grund-, Mittel- und Endglied),
// mit dunklen Gelenken, hellen Knöchelpolstern und echten Fugen. Der Daumen liegt als eigener,
// hellerer Finger am linken Rand der Handfläche — nicht mehr als flache Tube neben dem Handballen.
// `mirror` spiegelt für die linke Hand.
// arm: Richtung des Unterarms in Handkoordinaten (null = kein Arm, z. B. in der Inventar-Vorschau).
function fist(mirror = false, { arm = null, pal = PREVIEW_PALETTE } = {}) {
    const h = new THREE.Group();
    const s = mirror ? -1 : 1;
    const add = (w, ht, d, color, x, y, z, opts) => box(h, w, ht, d, color, x * s, y, z, opts);
    const boneAt = (a, b, r, color, seg) => bone(h, [a[0] * s, a[1], a[2]], [b[0] * s, b[1], b[2]], r, color, seg);
    const ball = (r, color, x, y, z, opts) => sphere(h, r, color, x * s, y, z, opts);

    // Handrücken, Handfläche und die beiden Seitenwände. Dazwischen bleibt der Griff frei:
    // ein massiver Kern würde die Finger von der Seite verdecken und die Faust wieder zum Klumpen machen.
    cyl(h, 0.029, 0.062, pal.glove, 0, -0.058, -0.018, 'x', { seg: 12, edge: null });       // Handballen
    ball(0.022, pal.glove, 0.031, -0.058, -0.018, { seg: 10 });                            // schmaler zum Fingerring
    ball(0.030, pal.glove, -0.036, -0.058, -0.018, { seg: 10 });
    add(0.010, 0.050, 0.060, pal.gloveL, 0.036, -0.030, -0.030, { edge: null });            // Seitenwand
    add(0.010, 0.050, 0.060, pal.gloveL, -0.036, -0.030, -0.030, { edge: null });
    // dunkle Handfläche: gibt den Fingern und Fugen den nötigen Kontrast
    add(0.072, 0.055, 0.014, pal.palm, 0, -0.030, -0.002, { edge: null });
    add(0.070, 0.050, 0.010, pal.glove, 0, -0.030, -0.062, { edge: null });            // Handrücken

    // vier Finger: vom Handrücken über den Griff zur Handfläche. Die x-Positionen haben echte
    // Fugen (Radius 0.0086, Abstand 0.0228), die Spitzen sind einzelne helle Kuppen. Die
    // Fingerglieder sitzen bewusst über dem Griff, damit sie in der Seitenansicht nicht
    // hinter dem Waffenkörper verschwinden.
    const fingers = [
        { x: -0.0342, z0: -0.050, k: 0.00, tip: 0.0105 },   // Zeigefinger
        { x: -0.0114, z0: -0.051, k: 0.06, tip: 0.0120 },   // Mittelfinger
        { x: 0.0114, z0: -0.050, k: 0.02, tip: 0.0110 },    // Ringfinger
        { x: 0.0342, z0: -0.049, k: -0.05, tip: 0.0090 }    // kleiner Finger
    ];
    for (const f of fingers) {
        const p0 = [f.x, -0.020, f.z0];
        const p1 = [f.x, 0.018 + f.k * 0.006, f.z0 - 0.002];
        const p2 = [f.x, 0.042 + f.k * 0.012, -0.030 + f.k * 0.004];
        const p3 = [f.x, 0.034 + f.k * 0.004, 0.000];
        const p4 = [f.x * 1.03, 0.018 + f.k * 0.003, f.tip];
        boneAt(p0, p1, 0.0086, pal.gloveL);
        ball(0.0096, pal.cuff, f.x, p1[1], p1[2], { seg: 8 });
        boneAt(p1, p2, 0.0085, pal.gloveL);
        ball(0.0092, pal.cuff, f.x, p2[1], p2[2], { seg: 8 });
        boneAt(p2, p3, 0.0082, pal.gloveL);
        ball(0.0088, pal.cuff, f.x, p3[1], p3[2], { seg: 8 });
        boneAt(p3, p4, 0.0078, pal.gloveL);
        ball(0.0082, pal.pad, p4[0], p4[1], p4[2], { seg: 8 });                     // Fingerspitze
        // helles Knöchelpolster auf dem Handrücken
        add(0.0125, 0.010, 0.0045, pal.pad, f.x, p1[1] + 0.002, p1[2] - 0.0075, { edge: null });
    }

    // Daumen: Handballen am Zeigefinger, dann ein kräftiges Grundglied und ein Endglied mit
    // heller Kuppe. Er liegt auf der Handflächenseite (+z) am linken Rand und bleibt so in der
    // Vorschau als eigener Finger neben den vier Fingerspitzen lesbar.
    ball(0.019, pal.glove, -0.040, -0.030, 0.004, { seg: 10 });
    const tA = [-0.043, -0.022, 0.006];
    const tB = [-0.049, 0.008, 0.022];
    const tC = [-0.052, 0.026, 0.030];
    boneAt(tA, tB, 0.0115, pal.glove);
    ball(0.0115, pal.cuff, tB[0], tB[1], tB[2], { seg: 8 });
    boneAt(tB, tC, 0.0105, pal.gloveL);
    ball(0.0105, pal.pad, tC[0], tC[1], tC[2], { seg: 8 });
    // dunkler Daumennagel auf der Kuppe: unterscheidet den Daumen auch klein von den hellen Knöchelpolstern
    add(0.007, 0.010, 0.002, pal.cuff, tC[0], tC[1] + 0.002, 0.0428, { edge: null });

    // Unsichtbare Landmarken für die Pose-Prüfung am Spielermodell: Daumen- und Zeigefinger-
    // Spitze in Handkoordinaten. Sie kosten keine Draw-Calls und werden mit der Hand geklont.
    const thumbTip = new THREE.Object3D();
    thumbTip.name = 'thumbTip';
    thumbTip.position.set(-0.052 * s, 0.026, 0.030);
    h.add(thumbTip);
    const indexTip = new THREE.Object3D();
    indexTip.name = 'indexTip';
    indexTip.position.set(-0.0342 * s, 0.018, 0.0105);
    h.add(indexTip);

    // Keine Manschette in der Vorschau: die Hand endet am Handgelenk, in der Ego-Ansicht übernimmt
    // der Unterarm die Stulpe.
    if (arm) addArm(h, arm, pal, mirror);
    mergeByMaterial(h);
    return h;
}

// Fasst die Hand-Meshes je Material zu einem Mesh zusammen. Die Geometrie wird dabei in den
// Hand-Raum gebacken; Klone teilen anschließend diese wenigen Geometrien. Dadurch bleibt die
// Hand aus vielen kleinen Formen gebaut, kostet aber nur wenige Draw-Calls.
function mergeByMaterial(group) {
    const byMat = new Map();
    for (const mesh of group.children.filter(o => o.isMesh)) {
        mesh.updateMatrix();
        const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrix);
        const key = mesh.material.uuid;
        if (!byMat.has(key)) byMat.set(key, { material: mesh.material, geos: [] });
        byMat.get(key).geos.push(geo);
        group.remove(mesh);
    }
    for (const { material, geos } of byMat.values()) {
        let total = 0;
        for (const geo of geos) total += geo.attributes.position.count;
        const pos = new Float32Array(total * 3);
        const nor = new Float32Array(total * 3);
        const col = new Float32Array(total * 3);
        let off = 0;
        for (const geo of geos) {
            const n = geo.attributes.position.count;
            pos.set(geo.attributes.position.array, off * 3);
            if (geo.attributes.normal) nor.set(geo.attributes.normal.array, off * 3);
            if (geo.attributes.color) col.set(geo.attributes.color.array, off * 3);
            off += n;
        }
        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, material);
        mesh.userData.body = false;
        group.add(mesh);
        for (const geo of geos) geo.dispose();
    }
}

// Die Hand-Meshes sind keine Waffenteile: sie bekommen weder Skin-Muster noch zählen sie zur
// Waffensilhouette (modelFit in framing.js unterscheidet Körper und Hände über userData.hands).
// mergeByMaterial setzt userData.body schon beim Zusammenfassen; hier bleibt nur die Markierung.
function markHands(g) {
    g.userData.hands = true;
    return g;
}

// Eine Faust wird pro Ausführung (Seite, Palette, Unterarm) einmal gebaut und dann geklont:
// Klone teilen sich Geometrie und Material, nur Position/Drehung/Skalierung unterscheiden sich.
const _handTemplates = new Map();
const PALETTE_VARIANTS = new Map([[PREVIEW_PALETTE, 'preview'], [VIEW_PALETTE, 'view'], [PLAYER_PALETTE, 'player']]);
function handTemplate(mirror, opts = {}) {
    const o = { arm: null, pal: PREVIEW_PALETTE, ...opts };
    // Bekannte Paletten bekommen einen kurzen Namen; jede andere Palette (auch eine Kopie) einen
    // eigenen Schlüssel aus ihren Farben, damit niemals versehentlich die Vorschau-Faust mit
    // fremden Farben wiederverwendet wird.
    const variant = PALETTE_VARIANTS.get(o.pal) || Object.values(o.pal).join('_');
    const armKey = o.arm ? o.arm.join(',') : 'noarm';
    const key = [mirror ? 'L' : 'R', variant, armKey].join('|');
    let t = _handTemplates.get(key);
    if (!t) { t = fist(mirror, o); _handTemplates.set(key, t); }
    return t;
}

// `roll` dreht die fertige Faust zusätzlich um ihre lokale x-Achse (die Griffachse). In der
// Inventar-Vorschau nutzt das nur das Messer, damit Daumen und Fingerring frei bleiben.
function placeHand(g, hand, p, [rx, ry, rz], scale, roll = 0) {
    hand.position.set(p[0], p[1], p[2]);
    hand.rotation.set(rx, ry, rz);
    if (roll) hand.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), roll));
    hand.scale.setScalar(scale);
    g.add(hand);
}

function addHand(g, mirror, opts, p, rot, scale, roll = 0) {
    placeHand(g, handTemplate(mirror, opts).clone(true), p, rot, scale, roll);
}

// Baut beide Hände für die 3D-Inspect-Ansicht im Inventar. `index` ist der Waffenindex aus WEAPON_CONFIGS.
// Die Schusswaffen zeigen die Handfläche mit Fingerspitzen und Daumen; beim Messer dreht die Vorschau
// die rechte Faust 30° um die Griffachse, damit Daumen und Fingerring frei bleiben. Die Ego-Hände
// (buildViewHands) behalten ihre bisherige Ausrichtung.
export function buildWeaponHands(index, knife = false) {
    const g = new THREE.Group();
    const grips = GRIPS[index] || GRIPS[0];
    // Messer: die Faust ein Stück zum Blatt schieben. Der Griff endet am Fingerring; so bleibt
    // der Ring in der Inspect-Ansicht auch bei Drehung frei, statt hinter dem kleinen Finger
    // zu verschwinden. Die Ego-Hand bleibt am Griffpunkt (dort ist der Ring nicht im Bild).
    const r = [0, grips.r[0], grips.r[1] + (knife ? PREVIEW_POSE.knifeForward : 0)];
    const roll = knife ? PREVIEW_POSE.knifeRoll : 0;
    // Pistolengriff: Griffachse senkrecht, Finger greifen nach vorn; Messer: Griff liegt längs.
    addHand(g, false, {}, r, knife ? [0, -Math.PI / 2, 0] : [0, 0, -Math.PI / 2], 0.88, roll);
    if (grips.l) {
        // Stützhand in der Vorschau etwas zur Kamera schieben: sonst steckt sie im Handschutz und
        // nur der Handballen ist zu sehen. Die Ego-Hand behält ihren Griffpunkt.
        const lp = [PREVIEW_POSE.supportOut, grips.l[0], grips.l[1]];
        addHand(g, true, {}, lp, [0, -Math.PI / 2, 0], 0.88);   // Handschutz liegt längs
    }
    return markHands(g);
}

// Spielermodell (Third-Person): eine einzelne Faust ohne Unterarm — den Arm und die Schulter baut
// player.js. Der Aufrufer setzt die Faust ans Armende und dreht sie zur Waffe. Die Faust wird wie die
// Vorschau-Faust gebaut; Geometrie und Material sind je Palette gecacht und werden zwischen allen
// Figuren geteilt (nur die Palette ist eine eigene, hellere für die Distanz).
export function buildPlayerHand(mirror = false) {
    const g = handTemplate(mirror, { pal: PLAYER_PALETTE }).clone(true);
    g.userData.playerHand = true;
    return g;
}

// Erste Person: gleiche Fäuste, dazu Unterarme. Die Arme laufen von der Hand nach unten aus dem Bild:
// rechte Hand nach unten/rechts, linke Hand (Handschutz) nach unten/links, Messer nach unten/hinten.
export function buildViewHands(index, knife = false) {
    const g = new THREE.Group();
    const grips = GRIPS[index] || GRIPS[0];
    // rechter Arm: steiler nach unten, damit er beim Zielen nicht vor die Kamera gerät
    const rightArm = knife ? [0.45, -0.86, -0.22] : [0.96, 0.14, 0.2];
    // Nur im Spiel: die rechte Faust sitzt hinter dem Griff (zur Kamera). In der Inventar-Vorschau bleibt sie
    // am Griff, damit die Waffe von der Seite wie gewohnt in der Hand liegt.
    const rise = index === VIEW_R8 ? VIEW_R8_RISE : 0;
    const rightGrip = knife ? [0, grips.r[0], grips.r[1]] : [0, grips.r[0] + rise, grips.r[1] + VIEW_DEFAULT.rightZ];
    addHand(g, false, { arm: rightArm, pal: VIEW_PALETTE }, rightGrip, knife ? [0, -Math.PI / 2, 0] : [0, 0, -Math.PI / 2], 1.18);
    // Stützhand als C-Clamp an der linken Seite des Handschutzes: so bleibt sie auch beim Zielen sichtbar,
    // während sie von unten vom Handschutz verdeckt wäre. Der Unterarm kommt von hinten (Kameraseite).
    if (grips.l) {
        const lv = VIEW_SUPPORT[index] || VIEW_DEFAULT.left;
        const leftGrip = [lv[0], grips.l[0] + lv[1], grips.l[1] + lv[2]];
        addHand(g, true, { arm: [0.55, -0.62, 0.56], pal: VIEW_PALETTE }, leftGrip, [0, -Math.PI / 2, 0], 1.18);
    }
    g.userData.viewHands = true;
    return markHands(g);
}

import { weaponSkinMaterial, shadeForColor, scrollSkinTextures } from './skintex.js';
import { SprayState, sprayResetFor } from './spray.js';
import { buildWeaponHands, buildViewHands } from './hands.js';
import {
    buildAK47Model, buildDesertEagleModel, buildAWPModel, buildMp5Model, buildNovaModel, buildR8Model,
    buildGlockModel, buildUspModel, buildP250Model, buildM4A4Model, buildM4A1SModel, buildGalilModel,
    buildAugModel, buildSg553Model, buildMac10Model, buildMp9Model, buildP90Model, buildXm1014Model, buildSsg08Model,
    KNIFE_TYPES
} from './gunmodels.js';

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

// ---------- Waffen-Bausteine ----------
// Mesh-Helfer (box/cyl/torus/... mit gebackener Flächenschattierung) stehen in gunparts.js,
// die Modelle für Schusswaffen und Messer in gunmodels/*.js. Hier bleiben Skin-Projektion und Auswahl.
// ---------- Messer: 6 Typen (Auswahl im Inventar, Builder in gunmodels/knife.js) ----------
// KNIFE_TYPES (id, Name, Reihenfolge) kommt aus gunmodels/knife.js, zusammen mit den Buildern.
export { KNIFE_TYPES };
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
// spray = festes Muster aus spray.js. Nur Waffen mit schnellen Folgeschüssen haben eins;
//   AWP/SSG 08 (Einzelschuss) und Shotguns (eigene Streuung) bleiben ohne Muster.
export const WEAPON_CONFIGS = [
    // Reihenfolge 0..6 bleibt fest (Skins/Spielstände in data/progress.json hängen an den Indizes!), Messer = 6.
    {
        name: 'AK-47', price: 2700, team: 'T', cat: 'rifle', damage: 36, fireCooldown: 0.1, automatic: true, armorPen: 0.775,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2500, infiniteAmmo: false,
        color: 0xffa53a, tracerWidth: 0.03, tracerLife: 0.09, holeSize: 0.28,
        kick: 0.07, kickRot: 0.065,
        aimFov: 55, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        spray: 'ak47',
        buildModel: buildAK47Model
    },
    {
        name: 'Desert Eagle', price: 700, team: 'both', cat: 'pistol', damage: 53, fireCooldown: 0.225, sidearm: true, armorPen: 0.938,
        magSize: 7, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0xffd27a, tracerWidth: 0.03, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.16, kickRot: 0.24,
        aimFov: 60, aimPos: [0, -0.105, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.36, unlockLevel: 1,
        spray: 'deagle',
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
        spray: 'mp5',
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
        spray: 'r8',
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
        spray: 'glock',
        buildModel: buildGlockModel
    },
    {
        name: 'USP-S', price: 200, team: 'CT', cat: 'pistol', damage: 35, fireCooldown: 0.17, sidearm: true, armorPen: 0.505,
        magSize: 12, reserveAmmo: Infinity, reloadDuration: 2100, infiniteAmmo: false,
        color: 0x8ae6ff, tracerWidth: 0.026, tracerLife: 0.1, holeSize: 0.24,
        kick: 0.07, kickRot: 0.07,
        aimFov: 58, aimPos: [0, -0.108, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        spray: 'usp',
        buildModel: buildUspModel
    },
    {
        name: 'P250', price: 300, team: 'both', cat: 'pistol', damage: 38, fireCooldown: 0.12, sidearm: true, armorPen: 0.64,
        magSize: 13, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0x7affd4, tracerWidth: 0.026, tracerLife: 0.1, holeSize: 0.24,
        kick: 0.08, kickRot: 0.08,
        aimFov: 58, aimPos: [0, -0.11, -0.36], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        spray: 'p250',
        buildModel: buildP250Model
    },
    {
        name: 'M4A4', price: 3100, team: 'CT', cat: 'rifle', damage: 33, fireCooldown: 0.09, automatic: true, armorPen: 0.70,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x7fd9ff, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.06,
        aimFov: 60, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        spray: 'm4a4',
        buildModel: buildM4A4Model
    },
    {
        name: 'M4A1-S', price: 2900, team: 'CT', cat: 'rifle', damage: 38, fireCooldown: 0.1, automatic: true, armorPen: 0.70,
        magSize: 20, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x9bdcff, tracerWidth: 0.024, tracerLife: 0.1, holeSize: 0.26,
        kick: 0.05, kickRot: 0.05,
        aimFov: 60, aimPos: [0, -0.172, -0.30], aimSpeed: 9, aimMoveFactor: 0.8, scopeOverlay: false, drawTime: 0.45, unlockLevel: 1,
        spray: 'm4a1s',
        buildModel: buildM4A1SModel
    },
    {
        name: 'Galil AR', price: 1800, team: 'T', cat: 'rifle', damage: 30, fireCooldown: 0.09, automatic: true, armorPen: 0.775,
        magSize: 35, reserveAmmo: Infinity, reloadDuration: 2800, infiniteAmmo: false,
        color: 0xffa53a, tracerWidth: 0.03, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.06,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 10, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.42, unlockLevel: 1,
        spray: 'galil',
        buildModel: buildGalilModel
    },
    {
        name: 'AUG', price: 3300, team: 'CT', cat: 'rifle', damage: 28, fireCooldown: 0.09, automatic: true, armorPen: 0.90,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0x8ad9ff, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.06, kickRot: 0.05,
        aimFov: 20, aimPos: [0, -0.15, -0.40], aimSpeed: 8, aimMoveFactor: 0.6, scopeOverlay: true, drawTime: 0.45, unlockLevel: 1,
        spray: 'aug',
        buildModel: buildAugModel
    },
    {
        name: 'SG 553', price: 3000, team: 'T', cat: 'rifle', damage: 30, fireCooldown: 0.09, automatic: true, armorPen: 0.90,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 3000, infiniteAmmo: false,
        color: 0xff9a2a, tracerWidth: 0.028, tracerLife: 0.1, holeSize: 0.28,
        kick: 0.065, kickRot: 0.055,
        aimFov: 20, aimPos: [0, -0.15, -0.40], aimSpeed: 8, aimMoveFactor: 0.6, scopeOverlay: true, drawTime: 0.45, unlockLevel: 1,
        spray: 'sg553',
        buildModel: buildSg553Model
    },
    {
        name: 'MAC-10', price: 1050, team: 'T', cat: 'smg', damage: 29, fireCooldown: 0.075, automatic: true, armorPen: 0.575,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0xff7a1a, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.035, kickRot: 0.035,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        spray: 'mac10',
        buildModel: buildMac10Model
    },
    {
        name: 'MP9', price: 1250, team: 'CT', cat: 'smg', damage: 26, fireCooldown: 0.07, automatic: true, armorPen: 0.60,
        magSize: 30, reserveAmmo: Infinity, reloadDuration: 2200, infiniteAmmo: false,
        color: 0x8affb0, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.03, kickRot: 0.03,
        aimFov: 60, aimPos: [0, -0.16, -0.32], aimSpeed: 11, aimMoveFactor: 0.9, scopeOverlay: false, drawTime: 0.32, unlockLevel: 1,
        spray: 'mp9',
        buildModel: buildMp9Model
    },
    {
        name: 'P90', price: 2350, team: 'both', cat: 'smg', damage: 26, fireCooldown: 0.07, automatic: true, armorPen: 0.69,
        magSize: 50, reserveAmmo: Infinity, reloadDuration: 3200, infiniteAmmo: false,
        color: 0x00f0ff, tracerWidth: 0.022, tracerLife: 0.08, holeSize: 0.2,
        kick: 0.035, kickRot: 0.03,
        aimFov: 60, aimPos: [0, -0.15, -0.32], aimSpeed: 11, aimMoveFactor: 0.85, scopeOverlay: false, drawTime: 0.4, unlockLevel: 1,
        spray: 'p90',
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
    constructor(camera, scene, config, onAmmoChange = null, index = WEAPON_CONFIGS.indexOf(config)) {
        if (!Number.isInteger(index) || index < 0 || index >= WEAPON_CONFIGS.length) {
            throw new Error(`Weapon: ungültiger Waffenindex (${index})`);
        }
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
        this.sprayState = new SprayState(config.spray ?? null, sprayResetFor(this.fireCooldown));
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

        // Hände in der Ego-Ansicht: erst NACH dem Sammeln der Skin-Meshes anhängen, damit Handschuhe und
        // Ärmel nie ein Skin-Muster bekommen. Sie hängen an der Waffe und machen jede Bewegung mit
        // (Ziehen, Rückstoß, Nachladen, Zielen, Ducken, Inspect).
        this.handsGroup = buildViewHands(index, !!config.melee);
        this.weaponGroup.add(this.handsGroup);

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
        this.sprayState.fire(now); // erster Schuss exakt, danach feste Bahn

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
        this.resetSpray();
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

    resetSpray() {
        this.sprayState.reset();
    }

    get sprayX() { return this.sprayState.x; }
    get sprayY() { return this.sprayState.y; }

    // Volle Munition (Respawn)
    refill() {
        this.cancelReload();
        this.resetSpray();
        this.ammoInMag = this.magSize;
        this.reserveAmmo = this.maxReserve;
        this._notifyAmmoChange();
    }

    // Rücksetzen beim Waffenwechsel (sonst bliebe ein halber Rückstoß "stehen")
    resetAnimation() {
        this.resetSpray();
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
        const cw = 1 - 0.7 * e;                 // Ducken: beim Zielen gedämpft
        const sl = this._slideBlend * (1 - e);   // Sliden: beim Zielen aus, sonst kippt die Waffe samt Händen aus dem Bild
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
            (config, i) => new Weapon(camera, scene, config, (w) => this._handleWeaponAmmoChange(w), i)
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
    get sprayX() { return this.current.sprayX; }
    get sprayY() { return this.current.sprayY; }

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
export function buildPreviewWeapon(index, { hands = false } = {}) {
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
    if (hands) group.add(buildWeaponHands(index, index === KNIFE_INDEX));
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

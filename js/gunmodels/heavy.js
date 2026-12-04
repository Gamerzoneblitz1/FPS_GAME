// gunmodels/heavy.js — Scharfschützengewehre (AWP, SSG 08) und Schrotflinten (Nova, XM1014).
// Alle Teile nutzen die gemeinsamen Bausteine aus ../gunparts.js. Koordinaten:
// -z = Laufrichtung, +y = oben, +x = rechte Waffenseite. Rückgabe = Mündungspunkt für Tracer/Flash.
import { box, cyl, torus, sphere, row, neon, markAccent, rail, screw } from '../gunparts.js';

// ============================================================================================
// AWP — bolt-action sniper rifle with olive chassis, fluted barrel, large scope and bipod
// ============================================================================================
export function buildAWPModel(g) {
    const GREEN = 0x4f5d36, GREEN_D = 0x333d24, GREEN_L = 0x66774a;
    const BLACK = 0x13151a, DARK = 0x1c2025, STEEL = 0x2f343b, STEEL_L = 0x59616b;
    const LENS = 0x7fd9ff, RUBBER = 0x0d0e12;

    // ---------- Schaft: Grundkörper, Wangenauflage, Schaftkappe ----------
    box(g, 0.060, 0.125, 0.300, GREEN, 0, 0.005, 0.300, { rx: -0.055 });
    box(g, 0.064, 0.150, 0.030, RUBBER, 0, 0.000, 0.465, { rx: -0.055 });          // Schaftkappe
    row(4, (i) => box(g, 0.066, 0.008, 0.006, BLACK, 0, -0.052 + i * 0.034, 0.481, { rx: -0.055, edge: null }));
    box(g, 0.058, 0.036, 0.200, GREEN_D, 0, 0.079, 0.300, { rx: -0.02 });          // Wangenauflage
    box(g, 0.050, 0.012, 0.250, GREEN, 0, 0.100, 0.305, { rx: -0.02 });            // Kamm
    box(g, 0.030, 0.014, 0.070, BLACK, 0, 0.104, 0.208);                           // Verstellblock
    sideScrews(g, 0.031, 0.005, 0.085, 0.300);                                     // Wangenauflage-Schrauben
    sideScrews(g, 0.031, 0.005, 0.085, 0.360);

    // Daumenloch (dunkler Durchbruch, von beiden Seiten sichtbar) + Griff
    box(g, 0.063, 0.050, 0.095, 0x0a0c0f, 0, -0.002, 0.165, { edge: null });
    box(g, 0.055, 0.100, 0.062, GREEN, 0, -0.078, 0.140, { rx: 0.34 });
    box(g, 0.050, 0.045, 0.190, GREEN, 0, -0.095, 0.265, { rx: 0.12 });
    box(g, 0.054, 0.020, 0.032, GREEN_D, 0, -0.135, 0.355, { rx: 0.10 });          // Griffabschluss
    box(g, 0.052, 0.010, 0.080, GREEN_D, 0, -0.130, 0.150, { rx: 0.34, edge: null });

    // Seitliche Schaftflicken + Naht + Riemenöse
    for (const sx of [1, -1]) box(g, 0.002, 0.070, 0.180, GREEN_D, sx * 0.0305, 0.010, 0.315, { edge: null });
    torus(g, 0.013, 0.0035, STEEL, 0, -0.045, 0.455, { ry: Math.PI / 2, seg: 14 });
    box(g, 0.010, 0.030, 0.010, STEEL, 0, -0.055, 0.445, { edge: null });
    sideScrews(g, 0.0305, 0.006, 0.030, 0.250);                                    // Schaftschrauben
    sideScrews(g, 0.0305, 0.006, 0.030, 0.390);

    // ---------- Gehäuse / System ----------
    box(g, 0.078, 0.105, 0.340, BLACK, 0, 0.035, -0.030);
    box(g, 0.080, 0.014, 0.300, STEEL, 0, 0.088, -0.030);                          // Systemoberkante
    rail(g, 0.050, 0.300, STEEL, 0, 0.101, -0.030, { teeth: 8, h: 0.012, ridge: 0x23262b });
    box(g, 0.003, 0.034, 0.100, DARK, 0.0402, 0.050, -0.020, { edge: null });      // Auswurffenster
    box(g, 0.003, 0.012, 0.190, DARK, 0.0402, 0.080, -0.045, { edge: null });      // Verschlussbahn
    box(g, 0.0015, 0.028, 0.075, STEEL_L, 0.0398, 0.050, -0.020, { edge: null });  // Fensterkante
    sideScrews(g, 0.0402, 0.006, 0.050, -0.160);
    sideScrews(g, 0.0402, 0.006, 0.050, 0.070);
    sideScrews(g, 0.0402, 0.006, 0.018, 0.120);
    box(g, 0.020, 0.012, 0.045, STEEL, 0.048, 0.070, 0.105, { edge: null });        // Sicherungsflügel
    box(g, 0.012, 0.020, 0.012, STEEL_L, 0.052, 0.058, 0.095, { edge: null });

    // Kammer: Verschlusskörper, Stängel, Kugel, hintere Kappe
    cyl(g, 0.020, 0.055, STEEL, 0, 0.052, 0.150, 'z', { seg: 16 });
    cyl(g, 0.008, 0.110, STEEL_L, 0.078, 0.052, 0.020, 'x', { seg: 12 });
    sphere(g, 0.016, STEEL_L, 0.137, 0.052, 0.020, { seg: 12 });
    cyl(g, 0.016, 0.020, BLACK, 0.105, 0.052, 0.020, 'x', { seg: 12 });
    box(g, 0.030, 0.020, 0.055, STEEL, 0.045, 0.052, 0.020, { edge: null });       // Kammerwurzel
    cyl(g, 0.009, 0.030, DARK, 0, 0.052, 0.178, 'z', { seg: 10 });

    // Magazin + Abzugsgruppe
    box(g, 0.052, 0.110, 0.090, BLACK, 0, -0.075, -0.060);
    box(g, 0.056, 0.014, 0.100, STEEL, 0, -0.137, -0.060, { rx: -0.05 });
    row(3, (i) => box(g, 0.054, 0.005, 0.088, DARK, 0, -0.042 - i * 0.030, -0.060, { edge: null }));
    box(g, 0.016, 0.030, 0.012, STEEL, 0.040, -0.030, 0.000, { edge: null });      // Magazinlöser
    box(g, 0.020, 0.008, 0.100, BLACK, 0, -0.060, 0.030);                          // Abzugsbügel unten
    box(g, 0.012, 0.034, 0.012, BLACK, 0, -0.040, 0.076, { edge: null });
    box(g, 0.014, 0.024, 0.012, BLACK, 0, -0.050, -0.018, { edge: null });
    markAccent(box(g, 0.010, 0.028, 0.010, LENS, 0, -0.032, 0.012, { edge: null }), LENS);

    // ---------- Vorderschaft ----------
    box(g, 0.062, 0.078, 0.440, GREEN, 0, 0.020, -0.360);
    box(g, 0.050, 0.018, 0.420, GREEN_D, 0, 0.058, -0.360);                        // Laufkanal
    box(g, 0.064, 0.012, 0.420, GREEN_D, 0, -0.022, -0.360);                       // Unterkante
    for (const sx of [1, -1]) row(3, (i) => box(g, 0.003, 0.010, 0.170, GREEN_D, sx * 0.0325, -0.002 + i * 0.022, -0.360, { edge: null }));
    box(g, 0.070, 0.085, 0.026, GREEN_D, 0, 0.018, -0.575);                        // Laufring
    sideScrews(g, 0.034, 0.006, 0.030, -0.575);
    rail(g, 0.030, 0.170, DARK, 0, -0.030, -0.420, { teeth: 5, h: 0.010, ridge: 0x0d0f12 });
    box(g, 0.012, 0.016, 0.028, STEEL, 0, -0.042, -0.540, { edge: null });         // Riemenbügel
    torus(g, 0.013, 0.003, STEEL, 0, -0.058, -0.540, { ry: Math.PI / 2, seg: 12 });
    sideScrews(g, 0.0325, 0.006, 0.020, -0.190);

    // ---------- Lauf: geflutet, Stufe, Mündungsbremse ----------
    cyl(g, 0.0155, 0.600, STEEL, 0, 0.060, -0.720, 'z', { seg: 20 });
    cyl(g, 0.020, 0.055, STEEL_L, 0, 0.060, -0.560, 'z', { seg: 18 });             // Laufschulter
    cyl(g, 0.0175, 0.070, STEEL_L, 0, 0.060, -0.450, 'z', { seg: 18 });
    row(6, (i) => {
        const a = i * Math.PI / 3 + 0.26;
        box(g, 0.003, 0.004, 0.400, DARK, Math.cos(a) * 0.0146, 0.060 + Math.sin(a) * 0.0146, -0.750, { edge: null });
    });
    cyl(g, 0.026, 0.090, STEEL, 0, 0.060, -1.030, 'z', { seg: 18 });               // Mündungsbremse
    cyl(g, 0.028, 0.012, DARK, 0, 0.060, -1.001, 'z', { seg: 18 });                // Ring
    row(3, (i) => {
        box(g, 0.024, 0.010, 0.014, DARK, 0, 0.094, -1.045 + i * 0.024, { edge: null });
        box(g, 0.010, 0.024, 0.014, DARK, 0.027, 0.060, -1.045 + i * 0.024, { edge: null });
        box(g, 0.010, 0.024, 0.014, DARK, -0.027, 0.060, -1.045 + i * 0.024, { edge: null });
    });
    cyl(g, 0.012, 0.004, 0x05070a, 0, 0.060, -1.076, 'z', { seg: 18 });            // Mündung
    cyl(g, 0.022, 0.010, BLACK, 0, 0.060, -1.071, 'z', { seg: 18 });

    // ---------- Zielfernrohr ----------
    box(g, 0.030, 0.020, 0.290, STEEL, 0, 0.112, -0.075, { edge: null });          // Montagebasis
    cyl(g, 0.033, 0.400, BLACK, 0, 0.175, -0.080, 'z', { seg: 20 });               // Tubus
    cyl(g, 0.037, 0.100, BLACK, 0, 0.175, -0.325, 'z', { r2: 0.052, seg: 20 });    // Objektivglocke
    cyl(g, 0.053, 0.012, STEEL, 0, 0.175, -0.372, 'z', { seg: 20 });               // Objektivring
    markAccent(cyl(g, 0.048, 0.006, LENS, 0, 0.175, -0.381, 'z', { seg: 20 }), LENS);
    cyl(g, 0.040, 0.004, 0x0a1a24, 0, 0.175, -0.385, 'z', { seg: 20 }).userData.body = false;
    cyl(g, 0.040, 0.070, BLACK, 0, 0.175, 0.150, 'z', { r2: 0.045, seg: 20 });     // Okular
    cyl(g, 0.046, 0.010, RUBBER, 0, 0.175, 0.188, 'z', { seg: 20 });
    cyl(g, 0.014, 0.006, 0x05080c, 0, 0.175, 0.194, 'z', { seg: 16 });             // Okularlinse
    cyl(g, 0.038, 0.020, STEEL_L, 0, 0.175, 0.112, 'z', { seg: 18 });              // Zoomring
    row(8, (i) => {
        const a = i * Math.PI / 4;
        box(g, 0.005, 0.006, 0.018, DARK, Math.cos(a) * 0.038, 0.175 + Math.sin(a) * 0.038, 0.112, { ry: -a, edge: null });
    });

    // Montageringe + Klemmschrauben
    for (const z of [-0.225, 0.035]) {
        torus(g, 0.037, 0.007, STEEL, 0, 0.175, z, { seg: 18 });
        box(g, 0.040, 0.040, 0.022, STEEL, 0, 0.132, z);
        box(g, 0.046, 0.014, 0.026, DARK, 0, 0.112, z, { edge: null });
        screw(g, 0.024, 0.112, z, 'x', { r: 0.006, len: 0.008, color: STEEL_L, slot: 0x0b0c0f });
        screw(g, -0.024, 0.112, z, 'x', { r: 0.006, len: 0.008, color: STEEL_L, slot: 0x0b0c0f });
    }

    // Höhen-/Seiten-/Parallaxetürme mit Rändelung
    cyl(g, 0.017, 0.050, STEEL, 0, 0.222, -0.080, 'y', { seg: 16 });
    cyl(g, 0.020, 0.012, STEEL_L, 0, 0.249, -0.080, 'y', { seg: 16 });
    row(4, (i) => box(g, 0.030, 0.005, 0.005, DARK, 0, 0.242, -0.091 + i * 0.007, { edge: null }));
    cyl(g, 0.016, 0.040, STEEL, 0.048, 0.175, -0.080, 'x', { seg: 16 });
    cyl(g, 0.019, 0.010, STEEL_L, 0.071, 0.175, -0.080, 'x', { seg: 16 });
    cyl(g, 0.015, 0.035, STEEL, -0.045, 0.175, -0.080, 'x', { seg: 16 });
    cyl(g, 0.018, 0.008, STEEL_L, -0.065, 0.175, -0.080, 'x', { seg: 16 });

    // ---------- Eingeklapptes Zweibein ----------
    box(g, 0.034, 0.022, 0.070, STEEL, 0, -0.038, -0.470);                          // Halter
    screw(g, 0.020, -0.038, -0.470, 'x', { r: 0.007, len: 0.006, color: STEEL_L });
    for (const sx of [1, -1]) {
        box(g, 0.009, 0.009, 0.240, DARK, sx * 0.036, -0.032, -0.500, { rx: 0.05, edge: null });
        box(g, 0.012, 0.012, 0.035, STEEL, sx * 0.040, -0.048, -0.615, { rx: 0.05, edge: null });
        cyl(g, 0.009, 0.014, RUBBER, sx * 0.042, -0.055, -0.633, 'z', { seg: 10 });
    }
    box(g, 0.070, 0.010, 0.020, DARK, 0, -0.030, -0.610, { edge: null });          // Fußbrücke

    return [0, 0.06, -1.075];
}

// kleine Hilfsfunktion: zwei Schrauben gegenüberliegend auf beiden Gehäuseseiten
function sideScrews(g, wallX, r, y, z) {
    screw(g, wallX, y, z, 'x', { r, len: 0.006, color: 0x8b939e, slot: 0x14161a });
    screw(g, -wallX, y, z, 'x', { r, len: 0.006, color: 0x8b939e, slot: 0x14161a });
}

// ============================================================================================
// SSG 08 — lightweight bolt-action scout rifle with slim chassis and 10-round magazine
// ============================================================================================
export function buildSsg08Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x8a94a1, STEEL_D = 0x59616b;
    const RUBBER = 0x111216, LENS = 0x8ad9ff, ACCENT = 0x9bdcff;

    // ---------- Schaft ----------
    box(g, 0.055, 0.140, 0.300, BODY, 0, -0.010, 0.310, { rx: -0.045 });
    box(g, 0.058, 0.024, 0.032, RUBBER, 0, -0.010, 0.465, { rx: -0.045 });         // Schaftkappe
    row(3, (i) => box(g, 0.060, 0.006, 0.006, DARK, 0, -0.040 + i * 0.030, 0.480, { rx: -0.045, edge: null }));
    box(g, 0.052, 0.034, 0.180, MID, 0, 0.077, 0.300, { rx: -0.02 });              // Wangenauflage
    box(g, 0.046, 0.010, 0.220, BODY, 0, 0.096, 0.305, { rx: -0.02 });
    box(g, 0.026, 0.012, 0.060, DARK, 0, 0.100, 0.235);
    screw(g, 0.027, 0.082, 0.280, 'x', { r: 0.005, len: 0.006, color: STEEL, slot: 0x111216 });
    screw(g, -0.027, 0.082, 0.280, 'x', { r: 0.005, len: 0.006, color: STEEL, slot: 0x111216 });

    // Daumenloch + Griff
    box(g, 0.058, 0.045, 0.085, 0x0a0c0f, 0, -0.005, 0.175, { edge: null });
    box(g, 0.050, 0.115, 0.060, BODY, 0, -0.080, 0.135, { rx: 0.30 });
    box(g, 0.046, 0.045, 0.200, BODY, 0, -0.090, 0.270, { rx: 0.12 });
    box(g, 0.052, 0.014, 0.030, DARK, 0, -0.133, 0.360, { rx: 0.10 });
    row(3, (i) => box(g, 0.052, 0.005, 0.045, MID, 0, -0.045 - i * 0.026, 0.120 + i * 0.008, { rx: 0.30, edge: null }));
    torus(g, 0.011, 0.003, STEEL, 0, -0.045, 0.450, { ry: Math.PI / 2, seg: 12 });
    sideScrews(g, 0.028, 0.005, 0.030, 0.260);
    sideScrews(g, 0.028, 0.005, 0.030, 0.400);

    // ---------- System ----------
    box(g, 0.062, 0.080, 0.300, BODY, 0, 0.030, 0.000);
    box(g, 0.064, 0.012, 0.260, MID, 0, 0.074, 0.000);
    rail(g, 0.046, 0.250, MID, 0, 0.086, 0.000, { teeth: 7, h: 0.010, ridge: 0x24272c });
    box(g, 0.003, 0.030, 0.085, DARK, 0.0322, 0.045, 0.010, { edge: null });       // Auswurf
    box(g, 0.003, 0.010, 0.160, DARK, 0.0322, 0.070, -0.020, { edge: null });      // Verschlussbahn
    sideScrews(g, 0.0322, 0.005, 0.020, 0.110);
    sideScrews(g, 0.0322, 0.005, 0.045, -0.120);
    box(g, 0.016, 0.010, 0.040, MID, 0.038, 0.060, -0.105, { edge: null });        // Sicherung
    box(g, 0.010, 0.018, 0.010, STEEL, 0.042, 0.050, -0.098, { edge: null });

    // Kammerstängel
    cyl(g, 0.007, 0.100, STEEL, 0.070, 0.050, 0.050, 'x', { seg: 12 });
    sphere(g, 0.013, STEEL, 0.122, 0.050, 0.050, { seg: 12 });
    box(g, 0.024, 0.018, 0.045, STEEL_D, 0.040, 0.050, 0.050, { edge: null });

    // Magazin, Abzug, Bügel
    box(g, 0.050, 0.095, 0.070, DARK, 0, -0.060, 0.040);
    box(g, 0.054, 0.012, 0.078, MID, 0, -0.111, 0.040);
    row(3, (i) => box(g, 0.052, 0.004, 0.068, MID, 0, -0.035 - i * 0.027, 0.040, { edge: null }));
    box(g, 0.020, 0.008, 0.100, BODY, 0, -0.050, 0.020);
    box(g, 0.012, 0.032, 0.012, DARK, 0, -0.030, 0.066, { edge: null });
    box(g, 0.014, 0.024, 0.012, BODY, 0, -0.040, -0.026, { edge: null });
    markAccent(box(g, 0.010, 0.026, 0.010, ACCENT, 0, -0.025, 0.010, { edge: null }), ACCENT);

    // ---------- Vorderschaft / Chassis ----------
    box(g, 0.050, 0.062, 0.320, BODY, 0, 0.010, -0.360);
    box(g, 0.044, 0.014, 0.300, MID, 0, 0.044, -0.360);
    box(g, 0.052, 0.010, 0.300, DARK, 0, -0.022, -0.360);
    for (const sx of [1, -1]) row(3, (i) => box(g, 0.003, 0.008, 0.150, DARK, sx * 0.0265, 0.000 + i * 0.018, -0.360, { edge: null }));
    box(g, 0.058, 0.070, 0.024, MID, 0, 0.010, -0.520);                            // Laufring
    sideScrews(g, 0.029, 0.005, 0.020, -0.520);
    rail(g, 0.026, 0.150, DARK, 0, -0.030, -0.390, { teeth: 5, h: 0.008, ridge: 0x0d0f12 });
    box(g, 0.010, 0.014, 0.026, STEEL, 0, -0.040, -0.480, { edge: null });
    torus(g, 0.011, 0.003, STEEL, 0, -0.052, -0.480, { ry: Math.PI / 2, seg: 12 });

    // ---------- Lauf + Mündungsbremse ----------
    cyl(g, 0.0135, 0.820, STEEL, 0, 0.060, -0.510, 'z', { seg: 20 });
    cyl(g, 0.017, 0.050, STEEL_D, 0, 0.060, -0.400, 'z', { seg: 18 });             // Laufwurzel
    cyl(g, 0.0155, 0.060, STEEL_D, 0, 0.060, -0.480, 'z', { seg: 18 });
    cyl(g, 0.021, 0.090, DARK, 0, 0.060, -0.920, 'z', { seg: 18 });               // Bremse
    row(3, (i) => {
        box(g, 0.020, 0.008, 0.012, 0x08090c, 0, 0.087, -0.936 + i * 0.022, { edge: null });
        box(g, 0.008, 0.020, 0.012, 0x08090c, 0.022, 0.060, -0.936 + i * 0.022, { edge: null });
        box(g, 0.008, 0.020, 0.012, 0x08090c, -0.022, 0.060, -0.936 + i * 0.022, { edge: null });
    });
    cyl(g, 0.014, 0.012, STEEL, 0, 0.060, -0.888, 'z', { seg: 16 });
    cyl(g, 0.010, 0.004, 0x05070a, 0, 0.060, -0.963, 'z', { seg: 14 });

    // ---------- Zielfernrohr ----------
    box(g, 0.026, 0.018, 0.230, MID, 0, 0.100, -0.030, { edge: null });
    cyl(g, 0.028, 0.280, DARK, 0, 0.155, -0.040, 'z', { seg: 20 });
    cyl(g, 0.032, 0.075, DARK, 0, 0.155, -0.220, 'z', { r2: 0.040, seg: 20 });
    cyl(g, 0.041, 0.010, MID, 0, 0.155, -0.260, 'z', { seg: 20 });
    markAccent(cyl(g, 0.036, 0.005, LENS, 0, 0.155, -0.268, 'z', { seg: 20 }), LENS);
    cyl(g, 0.030, 0.003, 0x0a1a24, 0, 0.155, -0.271, 'z', { seg: 18 }).userData.body = false;
    cyl(g, 0.033, 0.060, DARK, 0, 0.155, 0.125, 'z', { r2: 0.037, seg: 20 });
    cyl(g, 0.038, 0.008, RUBBER, 0, 0.155, 0.158, 'z', { seg: 20 });
    cyl(g, 0.012, 0.005, 0x05080c, 0, 0.155, 0.163, 'z', { seg: 14 });
    cyl(g, 0.031, 0.018, MID, 0, 0.155, 0.095, 'z', { seg: 18 });
    row(6, (i) => {
        const a = i * Math.PI / 3;
        box(g, 0.004, 0.005, 0.015, DARK, Math.cos(a) * 0.031, 0.155 + Math.sin(a) * 0.031, 0.095, { ry: -a, edge: null });
    });
    for (const z of [-0.165, 0.030]) {
        torus(g, 0.031, 0.006, STEEL, 0, 0.155, z, { seg: 18 });
        box(g, 0.034, 0.034, 0.020, MID, 0, 0.120, z);
        box(g, 0.040, 0.012, 0.024, DARK, 0, 0.102, z, { edge: null });
        screw(g, 0.020, 0.102, z, 'x', { r: 0.005, len: 0.007, color: STEEL, slot: 0x111216 });
        screw(g, -0.020, 0.102, z, 'x', { r: 0.005, len: 0.007, color: STEEL, slot: 0x111216 });
    }
    cyl(g, 0.014, 0.040, STEEL, 0, 0.194, -0.040, 'y', { seg: 16 });
    cyl(g, 0.017, 0.009, STEEL, 0, 0.216, -0.040, 'y', { seg: 16 });
    row(3, (i) => box(g, 0.024, 0.004, 0.004, DARK, 0, 0.210, -0.049 + i * 0.008, { edge: null }));
    cyl(g, 0.013, 0.032, STEEL, 0.038, 0.155, -0.040, 'x', { seg: 16 });
    cyl(g, 0.016, 0.008, STEEL, 0.056, 0.155, -0.040, 'x', { seg: 16 });
    cyl(g, 0.012, 0.026, STEEL, -0.036, 0.155, -0.040, 'x', { seg: 16 });

    // ---------- Eingeklapptes Zweibein ----------
    box(g, 0.030, 0.020, 0.060, DARK, 0, -0.034, -0.430);
    screw(g, 0.018, -0.034, -0.430, 'x', { r: 0.006, len: 0.006, color: STEEL });
    for (const sx of [1, -1]) {
        box(g, 0.008, 0.008, 0.220, MID, sx * 0.031, -0.030, -0.455, { rx: 0.05, edge: null });
        box(g, 0.011, 0.011, 0.030, STEEL, sx * 0.035, -0.044, -0.558, { rx: 0.05, edge: null });
    }

    return [0, 0.06, -0.96];
}

// ============================================================================================
// Nova — pump-action shotgun with vent rib, tube magazine, wood furniture and shell holder
// ============================================================================================
export function buildNovaModel(g) {
    const BODY = 0x343941, DARK = 0x1c1f24, MID = 0x4e5560, STEEL = 0x838d9a, STEEL_D = 0x59616b;
    const WOOD = 0x6b3d1f, WOOD_L = 0x8a5229, WOOD_D = 0x43230f;
    const BRASS = 0xb08a2a, SHELL = 0xb02020, BEAD = 0xffb347;

    // ---------- Gehäuse ----------
    box(g, 0.078, 0.105, 0.260, BODY, 0, 0.030, 0.020);
    box(g, 0.068, 0.022, 0.240, MID, 0, 0.092, 0.020);                             // Systemoberkante
    box(g, 0.070, 0.012, 0.055, DARK, 0, 0.110, 0.100);                            // Verschlussbrücke
    row(5, (i) => box(g, 0.030, 0.005, 0.040, STEEL, 0, 0.114, 0.060 - i * 0.020, { edge: null })); // Verschlussrillen
    box(g, 0.003, 0.036, 0.090, DARK, 0.0402, 0.060, 0.010, { edge: null });       // Auswurffenster
    box(g, 0.0015, 0.030, 0.085, 0x0a0b0e, 0.0398, 0.060, 0.010, { edge: null });
    box(g, 0.040, 0.010, 0.120, DARK, 0, -0.030, 0.010, { edge: null });           // Ladeöffnung unten
    box(g, 0.020, 0.018, 0.050, MID, 0.044, 0.062, 0.095);                         // Auswurfkante
    sideScrews(g, 0.0402, 0.006, 0.050, -0.080);
    sideScrews(g, 0.0402, 0.006, 0.015, -0.060);
    sideScrews(g, 0.0402, 0.006, 0.050, 0.100);

    // Abzugsgruppe + Cross-Bolt-Sicherung
    box(g, 0.024, 0.008, 0.080, BODY, 0, -0.050, 0.045);
    box(g, 0.012, 0.034, 0.012, DARK, 0, -0.030, 0.080, { edge: null });
    markAccent(box(g, 0.010, 0.030, 0.008, STEEL, 0, -0.032, 0.035, { edge: null }), STEEL);
    cyl(g, 0.010, 0.014, SHELL, 0.043, -0.020, 0.050, 'x', { seg: 12 });            // Sicherung rot
    cyl(g, 0.010, 0.008, DARK, -0.043, -0.020, 0.050, 'x', { seg: 12 });
    box(g, 0.050, 0.008, 0.018, DARK, 0, -0.060, 0.010, { edge: null });           // Magazinlöser

    // ---------- Lauf mit Lüftungsschiene + Perlkorn ----------
    cyl(g, 0.020, 0.650, STEEL, 0, 0.075, -0.420, 'z', { seg: 20 });
    cyl(g, 0.024, 0.030, STEEL_D, 0, 0.075, -0.735, 'z', { seg: 18 });             // Mündung
    cyl(g, 0.019, 0.036, STEEL_D, 0, 0.075, -0.758, 'z', { seg: 18 });             // Mündungsgewinde
    cyl(g, 0.015, 0.006, 0x05070a, 0, 0.075, -0.775, 'z', { seg: 16 });
    box(g, 0.012, 0.009, 0.580, MID, 0, 0.097, -0.410, { edge: null });            // Lüftungsschiene
    row(9, (i) => box(g, 0.014, 0.014, 0.007, STEEL_D, 0, 0.104, -0.660 + i * 0.058, { edge: null })); // Schienenstützen
    box(g, 0.028, 0.024, 0.028, DARK, 0, 0.103, -0.690);                           // Kornfuß
    neon(g, 0.010, 0.008, 0.010, BEAD, 0, 0.119, -0.690);
    box(g, 0.026, 0.016, 0.020, DARK, 0, 0.100, -0.300);                           // Mittelkorn
    neon(g, 0.007, 0.006, 0.006, BEAD, 0, 0.111, -0.300);
    cyl(g, 0.024, 0.014, STEEL_D, 0, 0.075, -0.245, 'z', { seg: 18 });             // Laufring

    // ---------- Rohrmagazin ----------
    cyl(g, 0.022, 0.540, DARK, 0, 0.028, -0.400, 'z', { seg: 18 });
    cyl(g, 0.026, 0.022, MID, 0, 0.028, -0.675, 'z', { seg: 18 });                 // Kappe
    cyl(g, 0.010, 0.010, STEEL_D, 0, 0.028, -0.690, 'z', { seg: 12 });
    box(g, 0.056, 0.052, 0.018, MID, 0, 0.048, -0.570);                            // Magazinschelle
    screw(g, 0.030, 0.048, -0.570, 'x', { r: 0.005, len: 0.006, color: STEEL, slot: 0x111216 });
    row(4, (i) => box(g, 0.010, 0.005, 0.018, MID, 0, 0.006, -0.570 + i * 0.080, { edge: null }));

    // ---------- Vorderschaft / Pump ----------
    box(g, 0.070, 0.074, 0.190, WOOD, 0, 0.020, -0.315);
    box(g, 0.072, 0.010, 0.180, WOOD_D, 0, 0.058, -0.315, { edge: null });          // obere Kante
    row(6, (i) => box(g, 0.074, 0.006, 0.012, WOOD_D, 0, 0.020, -0.395 + i * 0.030, { edge: null }));
    for (const sx of [1, -1]) row(4, (i) => box(g, 0.003, 0.046, 0.010, WOOD_D, sx * 0.0365, 0.020, -0.380 + i * 0.040, { edge: null }));
    box(g, 0.076, 0.082, 0.022, WOOD_D, 0, 0.020, -0.405);                          // Pumpvorderkante
    box(g, 0.076, 0.082, 0.018, WOOD, 0, 0.020, -0.235);

    // ---------- Schaft ----------
    box(g, 0.060, 0.120, 0.310, WOOD, 0, 0.005, 0.300, { rx: -0.04 });
    box(g, 0.056, 0.032, 0.180, WOOD_L, 0, 0.080, 0.290);                          // Wangenauflage
    box(g, 0.064, 0.130, 0.028, DARK, 0, 0.000, 0.460, { rx: -0.04 });             // Schaftkappe
    row(4, (i) => box(g, 0.066, 0.006, 0.006, MID, 0, -0.045 + i * 0.032, 0.477, { rx: -0.04, edge: null }));
    row(4, (i) => box(g, 0.003, 0.005, 0.240, WOOD_D, 0.0315, 0.025 + i * 0.018, 0.300, { edge: null })); // Maserung
    row(4, (i) => box(g, 0.003, 0.005, 0.240, WOOD_D, -0.0315, 0.025 + i * 0.018, 0.300, { edge: null }));

    // Pistolengriff
    box(g, 0.052, 0.135, 0.072, WOOD, 0, -0.080, 0.110, { rx: 0.26 });
    row(4, (i) => box(g, 0.054, 0.005, 0.064, WOOD_D, 0, -0.045 - i * 0.026, 0.098 + i * 0.007, { rx: 0.26, edge: null }));
    box(g, 0.056, 0.014, 0.074, WOOD_D, 0, -0.142, 0.125, { rx: 0.26 });
    torus(g, 0.012, 0.003, STEEL, 0, -0.020, 0.320, { ry: Math.PI / 2, seg: 12 }); // Riemenöse

    // ---------- Seitenhalter mit vier roten Schrotpatronen ----------
    box(g, 0.008, 0.100, 0.100, DARK, -0.044, 0.045, 0.075);                       // Halterplatte
    box(g, 0.010, 0.014, 0.090, MID, -0.048, 0.095, 0.075, { edge: null });
    row(4, (i) => {
        cyl(g, 0.012, 0.036, SHELL, -0.054, 0.075 - i * 0.028, 0.075, 'x', { seg: 12 });
        cyl(g, 0.0125, 0.010, BRASS, -0.073, 0.075 - i * 0.028, 0.075, 'x', { seg: 12 });
        cyl(g, 0.010, 0.004, DARK, -0.035, 0.075 - i * 0.028, 0.075, 'x', { seg: 12 });
    });

    return [0, 0.075, -0.77];
}


// ============================================================================================
// XM1014 — semi-automatic shotgun with heat shield, ghost ring sights and synthetic stock
// ============================================================================================
export function buildXm1014Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x5e6671, STEEL_D = 0x3e444c;
    const RUBBER = 0x121317, BEAD = 0xff7a00, LENS = 0xffb066;

    // ---------- Gehäuse ----------
    box(g, 0.078, 0.100, 0.300, BODY, 0, 0.028, -0.020);
    box(g, 0.070, 0.026, 0.280, MID, 0, 0.086, -0.020);                            // Oberkante
    box(g, 0.064, 0.010, 0.260, DARK, 0, 0.101, -0.020, { edge: null });
    box(g, 0.003, 0.036, 0.095, DARK, 0.0402, 0.060, 0.020, { edge: null });       // Auswurf
    box(g, 0.0015, 0.030, 0.090, 0x0a0b0e, 0.0398, 0.060, 0.020, { edge: null });
    box(g, 0.020, 0.014, 0.050, STEEL, 0.046, 0.068, 0.070, { edge: null });       // Ladegriff
    box(g, 0.014, 0.030, 0.014, STEEL_D, 0.046, 0.048, 0.070, { edge: null });
    box(g, 0.016, 0.020, 0.030, MID, 0.043, 0.020, 0.095);                         // Bolt-Release
    cyl(g, 0.008, 0.016, BEAD, 0.043, -0.005, 0.060, 'x', { seg: 10 });            // Sicherung
    box(g, 0.004, 0.028, 0.080, MID, -0.040, 0.060, 0.020, { edge: null });        // Staubschutz
    sideScrews(g, 0.0402, 0.006, 0.050, -0.110);
    sideScrews(g, 0.0402, 0.006, 0.050, 0.110);

    // Ghost-Ring-Visierung hinten
    box(g, 0.040, 0.014, 0.060, DARK, 0, 0.106, -0.120);
    torus(g, 0.017, 0.005, DARK, 0, 0.126, -0.130, { seg: 18 });
    box(g, 0.036, 0.010, 0.012, MID, 0, 0.112, -0.150, { edge: null });

    // Abzugsgruppe
    box(g, 0.022, 0.008, 0.080, BODY, 0, -0.050, 0.030);
    box(g, 0.012, 0.034, 0.012, DARK, 0, -0.030, 0.065, { edge: null });
    markAccent(box(g, 0.010, 0.028, 0.008, STEEL, 0, -0.032, 0.020, { edge: null }), STEEL);
    box(g, 0.054, 0.010, 0.020, DARK, 0, -0.062, -0.010, { edge: null });

    // ---------- Lauf, Hitzeschild, Rohrmagazin ----------
    cyl(g, 0.020, 0.570, STEEL, 0, 0.068, -0.405, 'z', { seg: 20 });
    cyl(g, 0.024, 0.030, STEEL_D, 0, 0.068, -0.700, 'z', { seg: 18 });             // Mündungsring
    cyl(g, 0.018, 0.034, STEEL_D, 0, 0.068, -0.722, 'z', { seg: 18 });             // Mündung
    cyl(g, 0.014, 0.006, 0x05070a, 0, 0.068, -0.739, 'z', { seg: 16 });
    box(g, 0.050, 0.058, 0.350, MID, 0, 0.062, -0.340);                            // Hitzeschild
    row(6, (i) => box(g, 0.052, 0.010, 0.012, DARK, 0, 0.084, -0.470 + i * 0.040, { edge: null }));
    for (const sx of [1, -1]) row(4, (i) => box(g, 0.004, 0.010, 0.070, DARK, sx * 0.027, 0.060, -0.480 + i * 0.060, { edge: null }));
    box(g, 0.060, 0.062, 0.020, MID, 0, 0.062, -0.505);                            // vorderer Ring
    box(g, 0.060, 0.062, 0.018, MID, 0, 0.062, -0.175);                            // hinterer Ring
    cyl(g, 0.021, 0.480, DARK, 0, 0.022, -0.370, 'z', { seg: 18 });                // Rohrmagazin
    cyl(g, 0.025, 0.020, MID, 0, 0.022, -0.615, 'z', { seg: 18 });                 // Magazinkappe
    cyl(g, 0.009, 0.010, STEEL_D, 0, 0.022, -0.628, 'z', { seg: 12 });
    box(g, 0.048, 0.040, 0.014, MID, 0, 0.045, -0.560);                            // Schelle
    sideScrews(g, 0.026, 0.005, 0.045, -0.560);

    // Korn mit Leuchtpunkt
    box(g, 0.030, 0.040, 0.024, DARK, 0, 0.100, -0.640);
    box(g, 0.034, 0.010, 0.020, MID, 0, 0.122, -0.640, { edge: null });
    neon(g, 0.008, 0.008, 0.008, LENS, 0, 0.130, -0.640);

    // ---------- Vorderschaft ----------
    box(g, 0.066, 0.068, 0.180, BODY, 0, 0.020, -0.290);
    row(5, (i) => box(g, 0.068, 0.008, 0.010, DARK, 0, 0.052, -0.360 + i * 0.035, { edge: null }));
    for (const sx of [1, -1]) box(g, 0.003, 0.040, 0.140, DARK, sx * 0.0345, 0.018, -0.290, { edge: null });
    box(g, 0.072, 0.074, 0.018, STEEL_D, 0, 0.020, -0.380);
    box(g, 0.072, 0.074, 0.016, STEEL_D, 0, 0.020, -0.205);

    // ---------- Schaft mit Pistolengriff ----------
    box(g, 0.060, 0.115, 0.285, BODY, 0, 0.010, 0.290, { rx: -0.035 });
    box(g, 0.056, 0.030, 0.160, MID, 0, 0.078, 0.280);                            // Wangenauflage
    box(g, 0.064, 0.125, 0.028, RUBBER, 0, 0.005, 0.447, { rx: -0.035 });         // Schaftkappe
    row(4, (i) => box(g, 0.066, 0.007, 0.007, DARK, 0, -0.045 + i * 0.030, 0.463, { rx: -0.035, edge: null }));
    box(g, 0.052, 0.135, 0.072, BODY, 0, -0.078, 0.105, { rx: 0.28 });             // Pistolengriff
    row(4, (i) => box(g, 0.054, 0.006, 0.064, MID, 0, -0.042 - i * 0.026, 0.092 + i * 0.007, { rx: 0.28, edge: null }));
    box(g, 0.056, 0.014, 0.074, DARK, 0, -0.142, 0.120, { rx: 0.28 });
    torus(g, 0.012, 0.003, STEEL, 0, -0.025, 0.260, { ry: Math.PI / 2, seg: 12 }); // Riemenöse
    torus(g, 0.012, 0.003, STEEL, 0, -0.020, 0.420, { ry: Math.PI / 2, seg: 12 });
    sideScrews(g, 0.0305, 0.006, 0.010, 0.360);

    return [0, 0.068, -0.73];
}

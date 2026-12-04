import { box, cyl, torus, row, neon, markAccent, screw } from '../gunparts.js';

// pistol models — five sidearms with real-world proportions and small mechanical details.
// Coordinate system: -z is the muzzle direction, +y up, +x the right side of the weapon.
// Every builder returns the muzzle position used for tracers and muzzle flash.

const DARK = 0x14161a, BLACK = 0x1c1f24, STEEL = 0x5b636d, MID = 0x737d89;

// Passive Griff-Textur: kleine erhabene Noppen auf beiden Seiten.
// Aufruf erfolgt innerhalb der sx-Schleife, deshalb hier nur eine Seite.
function stipple(g, sx, halfW, y0, z0, rowsN, colsN, dy, dz, color, rx = 0, size = 0.0035) {
    row(rowsN, (r) => row(colsN, (c) =>
        box(g, size, size * 1.25, size * 1.15, color, sx * halfW, y0 - r * dy, z0 + c * dz, { rx, edge: null })));
}

// ---------- Desert Eagle ----------
export function buildDesertEagleModel(g) {
    const FRAME = 0x15171b, SLIDE = 0x3a4047, SLIDE_L = 0x4a515a, DARKM = 0x0c0d10, GOLD = 0xd9a441, BORE = 0x07080a;

    // Rahmen, Staubschutzdeckel und Zubehörschiene
    box(g, 0.068, 0.062, 0.25, FRAME, 0, 0.004, 0.01);
    box(g, 0.066, 0.036, 0.13, FRAME, 0, -0.012, -0.155);
    box(g, 0.05, 0.012, 0.115, DARKM, 0, -0.032, -0.155, { edge: null });
    row(3, (i) => box(g, 0.036, 0.009, 0.018, STEEL, 0, -0.04, -0.115 - i * 0.036, { edge: null }));
    box(g, 0.03, 0.014, 0.03, STEEL, 0, -0.012, -0.225);                                  // Gasblock unter dem Lauf

    // Beavertail + Griff mit geriffelten Griffschalen
    box(g, 0.05, 0.024, 0.07, FRAME, 0, 0.038, 0.118, { rx: -0.18 });
    box(g, 0.07, 0.165, 0.088, FRAME, 0, -0.09, 0.075, { rx: 0.22 });
    box(g, 0.072, 0.028, 0.092, STEEL, 0, -0.187, 0.108, { rx: 0.22 });                  // Magazinboden
    box(g, 0.052, 0.008, 0.078, DARKM, 0, -0.2, 0.111, { rx: 0.22, edge: null });
    for (const sx of [1, -1]) {
        box(g, 0.004, 0.115, 0.072, SLIDE, sx * 0.036, -0.083, 0.075, { rx: 0.22, edge: null });
        row(6, (i) => box(g, 0.003, 0.004, 0.058, DARKM, sx * 0.039, -0.04 - i * 0.018, 0.075 + i * 0.004, { rx: 0.22, edge: null }));
        screw(g, sx * 0.039, -0.055, 0.075, 'x', { r: 0.0045, len: 0.004, color: STEEL });
        screw(g, sx * 0.039, -0.13, 0.098, 'x', { r: 0.0045, len: 0.004, color: STEEL });
    }
    box(g, 0.056, 0.012, 0.03, FRAME, 0, -0.197, 0.128, { rx: 0.22 });                    // Magazin-Auslöser hinten

    // Massiver Schlitten
    box(g, 0.083, 0.086, 0.355, SLIDE, 0, 0.053, -0.07);
    box(g, 0.084, 0.008, 0.3, SLIDE_L, 0, 0.093, -0.065, { edge: null });               // leichte Oberkante
    for (const sx of [1, -1]) box(g, 0.01, 0.006, 0.35, SLIDE_L, sx * 0.036, 0.097, -0.07, { rz: sx * 0.42, edge: null });
    box(g, 0.046, 0.012, 0.33, SLIDE_L, 0, 0.102, -0.072);                               // obere Zielschiene
    row(10, (i) => box(g, 0.048, 0.005, 0.006, DARKM, 0, 0.109, -0.215 + i * 0.032, { edge: null }));

    // Schlitten-Riffelung hinten und vorn
    row(7, (i) => box(g, 0.0845, 0.052, 0.005, DARKM, 0, 0.052, 0.086 - i * 0.011, { edge: null }));
    row(4, (i) => box(g, 0.0845, 0.052, 0.005, DARKM, 0, 0.052, -0.165 - i * 0.012, { edge: null }));

    // Auswurffenster rechts + Auszieher
    box(g, 0.004, 0.038, 0.1, DARKM, 0.0435, 0.064, -0.028, { edge: null });
    box(g, 0.006, 0.012, 0.03, SLIDE_L, 0.045, 0.082, -0.073, { edge: null });
    box(g, 0.004, 0.03, 0.02, SLIDE_L, 0.045, 0.05, 0.026, { edge: null });

    // Laufmantel mit .50-AE-Dreiecksprofil, Mündungsring und Bohrung
    box(g, 0.066, 0.056, 0.085, SLIDE, 0, 0.049, -0.282);
    box(g, 0.04, 0.012, 0.085, SLIDE_L, 0, 0.085, -0.282, { edge: null });
    for (const sx of [1, -1]) box(g, 0.008, 0.026, 0.085, SLIDE, sx * 0.021, 0.074, -0.282, { rz: sx * 0.62, edge: null });
    box(g, 0.03, 0.02, 0.04, STEEL, 0, 0.018, -0.275);                                   // Laufunterseite
    cyl(g, 0.026, 0.014, STEEL, 0, 0.052, -0.312, 'z', { seg: 18 });
    cyl(g, 0.017, 0.006, BORE, 0, 0.052, -0.317, 'z', { seg: 16 });

    // Dreipunkt-Visierung
    box(g, 0.044, 0.01, 0.02, DARKM, 0, 0.112, 0.094);
    for (const sx of [1, -1]) {
        box(g, 0.009, 0.016, 0.014, SLIDE_L, sx * 0.013, 0.122, 0.094, { edge: null });
        neon(g, 0.0045, 0.0045, 0.004, GOLD, sx * 0.013, 0.124, 0.101);
    }
    box(g, 0.012, 0.03, 0.014, SLIDE_L, 0, 0.105, -0.25, { edge: null });
    neon(g, 0.005, 0.005, 0.004, GOLD, 0, 0.108, -0.257);

    // Sicherungsflügel beidseitig, Schlittenfang, Magazinauslöser
    for (const sx of [1, -1]) {
        box(g, 0.007, 0.02, 0.038, STEEL, sx * 0.045, 0.072, 0.02);
        row(3, (i) => box(g, 0.008, 0.004, 0.006, DARKM, sx * 0.049, 0.064 + i * 0.008, 0.012 + i * 0.003, { edge: null }));
    }
    box(g, 0.006, 0.014, 0.08, STEEL, -0.045, 0.018, -0.005);
    box(g, 0.012, 0.014, 0.018, STEEL, -0.043, -0.012, 0.055);
    box(g, 0.006, 0.014, 0.022, STEEL, 0.045, 0.02, 0.045);

    // Hahn mit Sporn
    box(g, 0.018, 0.036, 0.02, STEEL, 0, 0.082, 0.135, { rx: -0.35 });
    box(g, 0.032, 0.01, 0.026, STEEL, 0, 0.1, 0.15, { rx: -0.55 });
    row(3, (i) => box(g, 0.034, 0.004, 0.004, DARKM, 0, 0.103, 0.157 + i * 0.006, { edge: null }));

    // Abzugsbügel + goldener Abzug
    box(g, 0.02, 0.009, 0.105, FRAME, 0, -0.058, 0.008);
    box(g, 0.014, 0.048, 0.012, FRAME, 0, -0.035, -0.048, { rx: 0.12 });
    box(g, 0.014, 0.034, 0.012, FRAME, 0, -0.041, 0.058);
    markAccent(box(g, 0.011, 0.03, 0.01, GOLD, 0, -0.036, 0.006, { edge: null }), GOLD);
    box(g, 0.008, 0.02, 0.012, DARKM, 0, -0.046, 0.018, { edge: null });

    return [0, 0.052, -0.315];
}

// ---------- Glock-18 ----------
export function buildGlockModel(g) {
    const POLY = 0x32363d, POLY_L = 0x3d424a, SLIDE = 0x2b3037, SLIDE_L = 0x3a4149, DARKM = 0x101216, TRIT = 0x7aff8a, BORE = 0x08090b;

    // Polymer-Rahmen mit Staubschutzdeckel und Zubehörschiene
    box(g, 0.058, 0.042, 0.2, POLY, 0, -0.004, -0.005);
    box(g, 0.054, 0.03, 0.105, POLY, 0, -0.019, -0.105);
    box(g, 0.04, 0.012, 0.1, DARKM, 0, -0.035, -0.107, { edge: null });
    row(3, (i) => box(g, 0.03, 0.01, 0.018, POLY_L, 0, -0.043, -0.068 - i * 0.036, { edge: null }));

    // Griff, verlängertes 20-Schuss-Magazin und Magazinboden
    box(g, 0.052, 0.128, 0.074, POLY, 0, -0.072, 0.078, { rx: 0.2 });
    box(g, 0.05, 0.07, 0.066, POLY, 0, -0.155, 0.1, { rx: 0.2 });
    box(g, 0.054, 0.014, 0.078, DARKM, 0, -0.197, 0.113, { rx: 0.2 });
    row(4, (i) => box(g, 0.004, 0.007, 0.007, DARKM, 0.027, -0.128 - i * 0.018, 0.105 + i * 0.003, { rx: 0.2, edge: null })); // Ladeanzeige
    for (const sx of [1, -1]) {
        row(3, (i) => box(g, 0.0035, 0.005, 0.055, POLY_L, sx * 0.027, -0.038 - i * 0.022, 0.07, { rx: 0.2, edge: null })); // Fingerrillen
        stipple(g, sx, 0.0275, -0.06, 0.055, 4, 3, 0.018, 0.013, POLY_L, 0.2);
        stipple(g, sx, 0.0275, -0.145, 0.09, 2, 3, 0.014, 0.013, POLY_L, 0.2);
    }
    box(g, 0.048, 0.012, 0.02, POLY_L, 0, -0.012, 0.105, { rx: 0.2 });                   // Griffrücken oben

    // Schlitten mit abgeschrägter Oberkante
    box(g, 0.062, 0.054, 0.235, SLIDE, 0, 0.045, -0.047);
    for (const sx of [1, -1]) box(g, 0.01, 0.005, 0.235, SLIDE_L, sx * 0.026, 0.074, -0.047, { rz: sx * 0.5, edge: null });
    box(g, 0.044, 0.006, 0.2, SLIDE_L, 0, 0.073, -0.05, { edge: null });

    // Serrations hinten + vorn
    row(7, (i) => box(g, 0.063, 0.034, 0.0045, DARKM, 0, 0.043, 0.058 - i * 0.0095, { edge: null }));
    row(4, (i) => box(g, 0.063, 0.032, 0.0045, DARKM, 0, 0.043, -0.1 - i * 0.0095, { edge: null }));

    // Auswurffenster + Auszieher + Ladezustandsanzeiger
    box(g, 0.004, 0.03, 0.072, DARKM, 0.0315, 0.052, -0.012, { edge: null });
    box(g, 0.006, 0.012, 0.026, SLIDE_L, 0.033, 0.069, -0.056, { edge: null });
    box(g, 0.005, 0.007, 0.012, STEEL, 0.0335, 0.062, 0.02, { edge: null });

    // Lauf, Mündung und Führungsstange
    cyl(g, 0.011, 0.036, STEEL, 0, 0.042, -0.168, 'z', { seg: 14 });
    cyl(g, 0.017, 0.012, SLIDE, 0, 0.042, -0.181, 'z', { seg: 16 });
    cyl(g, 0.0115, 0.004, BORE, 0, 0.042, -0.186, 'z', { seg: 14 });
    cyl(g, 0.006, 0.03, MID, 0, 0.022, -0.16, 'z', { seg: 10 });

    // Feststehende Visierung: U-Kimme mit zwei Punkten, Korn mit Tritium
    box(g, 0.042, 0.012, 0.016, SLIDE, 0, 0.078, 0.062);
    for (const sx of [1, -1]) {
        box(g, 0.012, 0.011, 0.014, SLIDE_L, sx * 0.014, 0.086, 0.062, { edge: null });
        neon(g, 0.0045, 0.0045, 0.004, 0xd8f5dc, sx * 0.014, 0.087, 0.069);
    }
    box(g, 0.008, 0.006, 0.016, DARKM, 0, 0.084, 0.062, { edge: null });
    box(g, 0.01, 0.02, 0.012, SLIDE, 0, 0.082, -0.143, { edge: null });
    neon(g, 0.005, 0.0055, 0.004, TRIT, 0, 0.094, -0.145);

    // Abzugsbügel mit Undercut, Abzug mit Sicherheitszüngel
    box(g, 0.019, 0.009, 0.1, POLY, 0, -0.055, 0.012);
    box(g, 0.014, 0.045, 0.012, POLY, 0, -0.033, -0.042, { rx: 0.18 });
    box(g, 0.014, 0.03, 0.012, POLY, 0, -0.04, 0.06);
    box(g, 0.011, 0.028, 0.01, DARKM, 0, -0.032, 0.006, { rx: 0.08, edge: null });
    markAccent(box(g, 0.004, 0.018, 0.004, STEEL, 0, -0.035, 0.013, { edge: null }), STEEL);

    // Bedienelemente: Schlittenfang, Magazinauslöser, Zerlegebolzen, Wahlfeuerhebel
    box(g, 0.005, 0.012, 0.052, STEEL, -0.031, 0.018, -0.002);
    box(g, 0.008, 0.014, 0.016, STEEL, -0.031, -0.012, 0.058);
    screw(g, 0.0315, -0.003, 0.032, 'x', { r: 0.006, len: 0.004, color: STEEL });
    screw(g, 0.0315, -0.003, -0.02, 'x', { r: 0.005, len: 0.004, color: STEEL });
    box(g, 0.008, 0.018, 0.016, STEEL, -0.033, 0.058, 0.04, { edge: null });
    box(g, 0.014, 0.008, 0.026, SLIDE_L, -0.033, 0.066, 0.028, { edge: null });
    row(3, (i) => box(g, 0.003, 0.005, 0.004, DARKM, -0.04, 0.058 + i * 0.005, 0.04, { edge: null }));

    return [0, 0.042, -0.185];
}

// ---------- P250 ----------
export function buildP250Model(g) {
    const POLY = 0x34383f, POLY_L = 0x40454d, SLIDE = 0x555d67, SLIDE_L = 0x6a737e, DARKM = 0x111318, BORE = 0x08090b;

    // Rahmen mit Staubschutzdeckel + Zubehörschiene
    box(g, 0.056, 0.04, 0.18, POLY, 0, -0.003, -0.005);
    box(g, 0.052, 0.028, 0.1, POLY, 0, -0.016, -0.095);
    box(g, 0.038, 0.011, 0.095, DARKM, 0, -0.031, -0.098, { edge: null });
    row(3, (i) => box(g, 0.028, 0.009, 0.016, POLY_L, 0, -0.039, -0.062 - i * 0.033, { edge: null }));

    // Griff, Magazinboden, Textur
    box(g, 0.05, 0.125, 0.07, POLY, 0, -0.07, 0.072, { rx: 0.22 });
    box(g, 0.052, 0.014, 0.075, DARKM, 0, -0.148, 0.095, { rx: 0.22 });
    box(g, 0.044, 0.008, 0.06, POLY_L, 0, -0.154, 0.096, { rx: 0.22, edge: null });     // Magazinbodendetail
    for (const sx of [1, -1]) {
        box(g, 0.004, 0.1, 0.058, POLY_L, sx * 0.026, -0.065, 0.072, { rx: 0.22, edge: null });
        row(4, (i) => box(g, 0.0035, 0.005, 0.05, DARKM, sx * 0.029, -0.035 - i * 0.024, 0.072, { rx: 0.22, edge: null }));
        stipple(g, sx, 0.0295, -0.045, 0.052, 3, 3, 0.02, 0.014, POLY_L, 0.22, 0.0032);
    }
    box(g, 0.044, 0.026, 0.05, POLY, 0, -0.002, 0.022);                                  // Rahmenbrücke

    // Zweifarbiger Schlitten mit Fasen
    box(g, 0.058, 0.052, 0.205, SLIDE, 0, 0.043, -0.048);
    box(g, 0.05, 0.014, 0.205, SLIDE_L, 0, 0.064, -0.048, { edge: null });
    for (const sx of [1, -1]) box(g, 0.008, 0.005, 0.205, SLIDE_L, sx * 0.025, 0.071, -0.048, { rz: sx * 0.5, edge: null });
    box(g, 0.056, 0.019, 0.06, POLY_L, 0, 0.026, 0.018);                                 // dunkler Verschlussbereich

    // Serrations hinten/vorn
    row(6, (i) => box(g, 0.059, 0.032, 0.0045, DARKM, 0, 0.043, 0.042 - i * 0.0095, { edge: null }));
    row(3, (i) => box(g, 0.059, 0.028, 0.0045, DARKM, 0, 0.043, -0.113 - i * 0.0095, { edge: null }));

    // Auswurffenster
    box(g, 0.004, 0.028, 0.062, DARKM, 0.0295, 0.05, -0.018, { edge: null });
    box(g, 0.005, 0.01, 0.022, SLIDE_L, 0.031, 0.064, -0.055, { edge: null });

    // Lauf + Mündung
    cyl(g, 0.012, 0.03, STEEL, 0, 0.043, -0.143, 'z', { seg: 14 });
    cyl(g, 0.016, 0.012, SLIDE, 0, 0.043, -0.151, 'z', { seg: 16 });
    cyl(g, 0.0115, 0.004, BORE, 0, 0.043, -0.156, 'z', { seg: 14 });

    // Visierung mit grünen Leuchtpunkten
    box(g, 0.038, 0.012, 0.018, SLIDE, 0, 0.074, 0.045);
    for (const sx of [1, -1]) {
        box(g, 0.009, 0.01, 0.014, SLIDE_L, sx * 0.012, 0.081, 0.045, { edge: null });
        neon(g, 0.004, 0.004, 0.004, 0x8affb0, sx * 0.012, 0.082, 0.052);
    }
    box(g, 0.009, 0.018, 0.012, SLIDE, 0, 0.08, -0.118, { edge: null });
    neon(g, 0.0045, 0.005, 0.004, 0x8affb0, 0, 0.091, -0.12);

    // Abzugsbügel, Abzug, Hahn
    box(g, 0.018, 0.009, 0.088, POLY, 0, -0.052, 0.008);
    box(g, 0.013, 0.04, 0.012, POLY, 0, -0.031, -0.036, { rx: 0.2 });
    box(g, 0.013, 0.028, 0.012, POLY, 0, -0.038, 0.05);
    box(g, 0.01, 0.026, 0.01, DARKM, 0, -0.031, 0.004, { rx: 0.1, edge: null });
    box(g, 0.014, 0.024, 0.018, STEEL, 0, 0.072, 0.078, { rx: -0.4 });
    box(g, 0.02, 0.008, 0.02, STEEL, 0, 0.084, 0.09, { rx: -0.5 });

    // Bedienelemente
    box(g, 0.005, 0.012, 0.05, STEEL, -0.028, 0.016, -0.002);
    box(g, 0.008, 0.013, 0.016, STEEL, -0.028, -0.014, 0.045);
    screw(g, 0.0295, 0.0, 0.02, 'x', { r: 0.0055, len: 0.004, color: STEEL });
    screw(g, -0.0295, 0.012, -0.035, 'x', { r: 0.005, len: 0.004, color: STEEL });
    box(g, 0.007, 0.012, 0.03, STEEL, -0.029, 0.055, 0.055);                            // Sicherung

    return [0, 0.043, -0.155];
}

// ---------- USP-S ----------
export function buildUspModel(g) {
    const POLY = 0x33373e, POLY_L = 0x3e434b, SLIDE = 0x2b3038, SLIDE_L = 0x394049, DARKM = 0x111318, SUPP = 0x3f454e, SUPP_L = 0x4b525c, LENS = 0x8ae6ff, BORE = 0x07080a;

    // Polymer-Rahmen mit Zubehörschiene
    box(g, 0.058, 0.044, 0.185, POLY, 0, -0.004, -0.002);
    box(g, 0.054, 0.03, 0.1, POLY, 0, -0.018, -0.1);
    box(g, 0.04, 0.011, 0.095, DARKM, 0, -0.034, -0.102, { edge: null });
    row(3, (i) => box(g, 0.03, 0.009, 0.016, POLY_L, 0, -0.042, -0.066 - i * 0.034, { edge: null }));

    // Griff mit geriffelten Seitenflächen (USP-typisch)
    box(g, 0.052, 0.135, 0.074, POLY, 0, -0.075, 0.076, { rx: 0.2 });
    box(g, 0.054, 0.014, 0.079, DARKM, 0, -0.16, 0.098, { rx: 0.2 });
    for (const sx of [1, -1]) {
        box(g, 0.004, 0.11, 0.06, POLY_L, sx * 0.027, -0.07, 0.076, { rx: 0.2, edge: null });
        row(5, (i) => box(g, 0.004, 0.005, 0.052, DARKM, sx * 0.030, -0.032 - i * 0.022, 0.076, { rx: 0.2, edge: null }));
        stipple(g, sx, 0.0305, -0.05, 0.056, 3, 3, 0.021, 0.014, POLY_L, 0.2, 0.0032);
        screw(g, sx * 0.0305, -0.125, 0.1, 'x', { r: 0.004, len: 0.004, color: STEEL });
    }
    box(g, 0.048, 0.012, 0.02, POLY_L, 0, -0.006, 0.1, { rx: 0.2 });

    // Schlitten mit vorderer und hinterer Riffelung
    box(g, 0.06, 0.058, 0.24, SLIDE, 0, 0.045, -0.045);
    for (const sx of [1, -1]) box(g, 0.009, 0.005, 0.24, SLIDE_L, sx * 0.026, 0.078, -0.045, { rz: sx * 0.5, edge: null });
    box(g, 0.044, 0.006, 0.22, SLIDE_L, 0, 0.077, -0.045, { edge: null });
    row(6, (i) => box(g, 0.061, 0.034, 0.0045, DARKM, 0, 0.044, 0.055 - i * 0.01, { edge: null }));
    row(4, (i) => box(g, 0.061, 0.028, 0.0045, DARKM, 0, 0.044, -0.105 - i * 0.01, { edge: null }));

    // Auswurffenster + Auszieher
    box(g, 0.004, 0.032, 0.078, DARKM, 0.031, 0.052, -0.03, { edge: null });
    box(g, 0.006, 0.012, 0.03, SLIDE_L, 0.0325, 0.07, -0.075, { edge: null });

    // Schalldämpfer mit Riffelringen, Endkappe und Mündungslinse
    cyl(g, 0.028, 0.255, SUPP, 0, 0.048, -0.285, 'z', { seg: 20 });
    cyl(g, 0.0315, 0.028, SUPP_L, 0, 0.048, -0.162, 'z', { seg: 20 });                  // Adapter
    row(4, (i) => torus(g, 0.0285, 0.0032, SUPP_L, 0, 0.048, -0.225 - i * 0.055, { seg: 20 }));
    cyl(g, 0.03, 0.022, DARKM, 0, 0.048, -0.418, 'z', { seg: 20 });                     // Endkappe
    markAccent(cyl(g, 0.0275, 0.005, LENS, 0, 0.048, -0.431, 'z', { seg: 20 }), LENS);
    cyl(g, 0.017, 0.004, BORE, 0, 0.048, -0.434, 'z', { seg: 14 });
    box(g, 0.05, 0.008, 0.04, SUPP_L, 0, 0.019, -0.2, { edge: null });                  // Halterung unten

    // Target-Visierung
    box(g, 0.04, 0.014, 0.018, SLIDE, 0, 0.082, 0.062);
    for (const sx of [1, -1]) {
        box(g, 0.01, 0.016, 0.014, SLIDE_L, sx * 0.013, 0.09, 0.062, { edge: null });
        neon(g, 0.0045, 0.0045, 0.004, 0xd8f5dc, sx * 0.013, 0.092, 0.069);
    }
    box(g, 0.009, 0.022, 0.012, SLIDE, 0, 0.087, -0.13, { edge: null });
    neon(g, 0.0045, 0.005, 0.004, 0xd8f5dc, 0, 0.099, -0.132);

    // Sicherungs-/Entspannhebel links, Hahn, Abzug
    box(g, 0.007, 0.018, 0.055, STEEL, -0.032, 0.052, 0.062, { rx: -0.1 });
    row(3, (i) => box(g, 0.008, 0.004, 0.006, DARKM, -0.037, 0.047 + i * 0.006, 0.055 + i * 0.004, { edge: null }));
    box(g, 0.016, 0.03, 0.018, STEEL, 0, 0.078, 0.112, { rx: -0.45 });
    box(g, 0.024, 0.009, 0.022, STEEL, 0, 0.09, 0.125, { rx: -0.6 });
    box(g, 0.019, 0.01, 0.09, POLY, 0, -0.059, 0.008);
    box(g, 0.014, 0.042, 0.012, POLY, 0, -0.036, -0.04, { rx: 0.2 });
    box(g, 0.014, 0.03, 0.012, POLY, 0, -0.042, 0.055);
    box(g, 0.011, 0.029, 0.01, DARKM, 0, -0.034, 0.002, { rx: 0.08, edge: null });

    // Schlittenfang, Magazinauslöser, Zerlegebolzen
    box(g, 0.005, 0.012, 0.05, STEEL, -0.031, 0.018, -0.005);
    box(g, 0.008, 0.014, 0.016, STEEL, -0.031, -0.015, 0.05);
    screw(g, 0.0315, -0.004, 0.03, 'x', { r: 0.0055, len: 0.004, color: STEEL });
    screw(g, -0.0315, 0.0, -0.04, 'x', { r: 0.005, len: 0.004, color: STEEL });

    return [0, 0.048, -0.44];
}

// ---------- R8 Revolver ----------
export function buildR8Model(g) {
    const BODY = 0x3f454e, DARKM = 0x171a1f, MID = 0x5b626d, STEEL = 0x828c99, STEEL_L = 0x99a3b0, WOOD = 0x7a4f2a, WOOD_D = 0x5b371b, GOLD = 0xd9a441, BORE = 0x07080a;

    // Rahmen und Griffgerüst — der Rahmen endet vor der Trommel, damit sie frei liegt.
    box(g, 0.068, 0.09, 0.15, BODY, 0, 0.006, 0.030);
    // Oberer und unterer Rahmensteg über/unter der Trommel verbinden Lauf und Rahmen.
    box(g, 0.03, 0.018, 0.075, BODY, 0, 0.055, -0.070);
    box(g, 0.03, 0.014, 0.06, BODY, 0, -0.042, -0.065);
    box(g, 0.058, 0.055, 0.06, BODY, 0, -0.048, 0.045);                                 // Griffgerüst
    box(g, 0.05, 0.03, 0.055, BODY, 0, 0.058, 0.09);                                    // Rahmenrücken / Kimmenblock

    // Achteckige Trommel mit Rillen und acht Kammern
    cyl(g, 0.043, 0.118, STEEL, 0, 0.014, -0.05, 'z', { seg: 8, edge: 0x3b424b });
    row(8, (i) => {
        const a = i * Math.PI / 4;
        box(g, 0.011, 0.012, 0.1, DARKM, Math.cos(a) * 0.039, 0.014 + Math.sin(a) * 0.039, -0.05, { rz: a - Math.PI / 2, edge: null });
    });
    row(8, (i) => {
        const a = i * Math.PI / 4 + Math.PI / 8;
        cyl(g, 0.0065, 0.005, DARKM, Math.cos(a) * 0.026, 0.014 + Math.sin(a) * 0.026, -0.108, 'z', { seg: 8 });
    });
    cyl(g, 0.009, 0.012, STEEL_L, 0, 0.014, -0.108, 'z', { seg: 10 });                  // Achsbolzen
    box(g, 0.014, 0.014, 0.05, MID, 0.036, 0.036, 0.055);                                // Trommelentriegelung
    row(3, (i) => box(g, 0.004, 0.006, 0.012, DARKM, 0.044, 0.036, 0.045 + i * 0.011, { edge: null }));
    box(g, 0.005, 0.014, 0.1, MID, -0.033, 0.005, 0.0);                                 // Schwenkbiegung

    // Schwerer Laufmantel mit oben/unten liegender Schiene
    box(g, 0.05, 0.055, 0.43, STEEL, 0, 0.045, -0.315);
    for (const sx of [1, -1]) box(g, 0.008, 0.006, 0.43, STEEL_L, sx * 0.021, 0.071, -0.315, { rz: sx * 0.45, edge: null });
    box(g, 0.036, 0.009, 0.34, MID, 0, 0.013, -0.3);                                    // untere Schiene
    box(g, 0.036, 0.01, 0.3, MID, 0, 0.079, -0.3);                                       // obere Schiene
    row(7, (i) => box(g, 0.038, 0.006, 0.016, DARKM, 0, 0.086, -0.43 + i * 0.045, { edge: null }));
    row(5, (i) => box(g, 0.006, 0.014, 0.03, DARKM, 0.021, 0.045, -0.42 + i * 0.075, { edge: null })); // Seitenentlastung
    row(5, (i) => box(g, 0.006, 0.014, 0.03, DARKM, -0.021, 0.045, -0.42 + i * 0.075, { edge: null }));
    cyl(g, 0.027, 0.025, MID, 0, 0.045, -0.542, 'z', { seg: 16 });                      // Mündungskappe
    cyl(g, 0.017, 0.006, BORE, 0, 0.045, -0.556, 'z', { seg: 14 });
    box(g, 0.022, 0.03, 0.026, STEEL, 0, 0.085, -0.5);                                   // Kornfuß

    // Visierung
    box(g, 0.012, 0.028, 0.012, STEEL, 0, 0.094, -0.5, { edge: null });
    neon(g, 0.006, 0.006, 0.004, GOLD, 0, 0.109, -0.503);
    box(g, 0.046, 0.012, 0.02, DARKM, 0, 0.09, 0.09);
    for (const sx of [1, -1]) {
        box(g, 0.012, 0.012, 0.012, STEEL_L, sx * 0.013, 0.098, 0.09, { edge: null });
        neon(g, 0.0045, 0.0045, 0.004, GOLD, sx * 0.013, 0.1, 0.097);
    }
    box(g, 0.008, 0.006, 0.016, DARKM, 0, 0.096, 0.09, { edge: null });

    // Hahn mit Sporn, Abzug, Bügel
    box(g, 0.016, 0.05, 0.02, DARKM, 0, 0.078, 0.112, { rx: -0.5 });
    box(g, 0.03, 0.009, 0.026, DARKM, 0, 0.1, 0.13, { rx: -0.7 });
    box(g, 0.02, 0.008, 0.088, BODY, 0, -0.06, 0.02);
    box(g, 0.014, 0.038, 0.012, BODY, 0, -0.038, -0.03, { rx: 0.15 });
    box(g, 0.014, 0.03, 0.012, BODY, 0, -0.043, 0.052);
    box(g, 0.014, 0.035, 0.012, MID, 0, -0.04, 0.008, { rx: 0.12, edge: null });

    // Holzgriff mit Fingerillen, Wangen und goldenen Medaillons
    box(g, 0.058, 0.16, 0.09, WOOD, 0, -0.12, 0.098, { rx: 0.3 });
    box(g, 0.06, 0.02, 0.095, WOOD_D, 0, -0.198, 0.128, { rx: 0.3 });
    row(4, (i) => box(g, 0.06, 0.005, 0.012, WOOD_D, 0, -0.058 - i * 0.028, 0.129 + i * 0.008, { rx: 0.3, edge: null }));
    for (const sx of [1, -1]) {
        markAccent(cyl(g, 0.007, 0.004, GOLD, sx * 0.03, -0.115, 0.1, 'x', { seg: 16 }), GOLD);
        cyl(g, 0.0028, 0.005, DARKM, sx * 0.0315, -0.115, 0.1, 'x', { seg: 8 });
        row(3, (i) => box(g, 0.003, 0.004, 0.05, WOOD_D, sx * 0.0305, -0.165 - i * 0.012, 0.105, { rx: 0.3, edge: null }));
    }
    box(g, 0.044, 0.012, 0.022, MID, 0, -0.205, 0.136, { rx: 0.3 });                    // Griffkappe

    // Rahmen-Schrauben
    screw(g, 0.0345, 0.02, 0.06, 'x', { r: 0.005, len: 0.004, color: STEEL_L });
    screw(g, -0.0345, 0.02, 0.06, 'x', { r: 0.005, len: 0.004, color: STEEL_L });
    screw(g, 0.0345, -0.01, -0.04, 'x', { r: 0.0045, len: 0.004, color: STEEL_L });

    return [0, 0.045, -0.555];
}

// Bullpup- und Kompaktwaffen: AUG, SG 553 und P90.
// Alle drei sind deutlich detaillierter als die alten Platzhalter: echte Gehäusestrukturen,
// Bedienelemente, Visierung, Magazine und Kleinteile. Koordinaten: -z = Laufrichtung.
import { box, cyl, torus, row, neon, markAccent, rail, screw } from '../gunparts.js';

// =====================================================================================
// Steyr AUG — olive Polymer-Schale, integriertes ZFR im Tragebügel, Magazin hinter dem Griff.
// =====================================================================================
export function buildAugModel(g) {
    const BODY = 0x5c614b, DARK = 0x26281f, MID = 0x757b62, STEEL = 0x9aa084;
    const LENS = 0x8ad9ff, RUBBER = 0x1e2019, MAG = 0x6b727d, ALU = 0x8b9179;

    // ---- Schale / Gehäuse ----
    box(g, 0.078, 0.088, 0.44, BODY, 0, 0.026, 0.02);                       // Hauptschale
    box(g, 0.070, 0.050, 0.34, BODY, 0, 0.086, -0.03);                      // Verschlussgehäuse
    box(g, 0.082, 0.010, 0.42, MID, 0, 0.056, 0.02, { edge: null });        // Trennnaht
    box(g, 0.064, 0.026, 0.24, MID, 0, 0.113, -0.07);                       // Auflage unter dem ZFR
    box(g, 0.074, 0.100, 0.17, BODY, 0, 0.006, 0.315);                      // Schaft
    box(g, 0.080, 0.145, 0.030, DARK, 0, -0.004, 0.402);                    // Schaftkappe
    box(g, 0.072, 0.132, 0.012, RUBBER, 0, -0.004, 0.420, { edge: null });  // Gummipolster
    box(g, 0.030, 0.012, 0.006, DARK, 0, 0.020, 0.427, { edge: null });     // Riemenschlitz
    box(g, 0.058, 0.034, 0.21, MID, 0, 0.120, 0.215);                       // Wangenauflage
    box(g, 0.050, 0.008, 0.19, RUBBER, 0, 0.139, 0.215, { edge: null });    // Gummi auf der Wange
    row(3, (i) => box(g, 0.004, 0.008, 0.012, DARK, -0.030, 0.132, 0.15 + i * 0.055, { edge: null }));

    // Seitliche Gehäuseplatten + Nähte
    for (const s of [1, -1]) {
        box(g, 0.004, 0.052, 0.23, MID, s * 0.040, 0.038, -0.01, { edge: null });
        box(g, 0.005, 0.028, 0.09, BODY, s * 0.041, 0.075, 0.105, { edge: null });
        box(g, 0.003, 0.004, 0.18, DARK, s * 0.042, 0.012, 0.02, { edge: null });
    }

    // ---- Magazin hinter dem Griff ----
    box(g, 0.058, 0.050, 0.090, DARK, 0, 0.030, 0.190);                     // Magazinschacht
    box(g, 0.052, 0.160, 0.078, MAG, 0, -0.075, 0.196, { rx: 0.08 });
    row(4, (i) => box(g, 0.054, 0.005, 0.080, MID, 0, -0.020 - i * 0.036, 0.200, { rx: 0.08, edge: null }));
    box(g, 0.056, 0.014, 0.084, DARK, 0, -0.158, 0.212, { rx: 0.08 });
    row(3, (i) => box(g, 0.005, 0.014, 0.018, DARK, 0.027, -0.045 - i * 0.040, 0.192, { rx: 0.08, edge: null })); // Sichtlöcher
    box(g, 0.010, 0.022, 0.030, MID, 0.032, 0.030, 0.155);                  // Magazinhalter
    box(g, 0.006, 0.012, 0.020, STEEL, 0.038, 0.030, 0.155, { edge: null });

    // ---- Pistolengriff + Abzug ----
    box(g, 0.050, 0.145, 0.074, DARK, 0, -0.070, 0.055, { rx: 0.28 });
    row(4, (i) => box(g, 0.052, 0.005, 0.068, MID, 0, -0.028 - i * 0.027, 0.077 + i * 0.008, { rx: 0.28, edge: null }));
    box(g, 0.054, 0.014, 0.078, MID, 0, -0.145, 0.083, { rx: 0.28 });       // Griffboden
    box(g, 0.036, 0.008, 0.095, DARK, 0, -0.078, -0.005);                   // Abzugsbügel unten
    box(g, 0.012, 0.050, 0.012, DARK, 0, -0.048, -0.055);                   // Bügel vorn
    box(g, 0.010, 0.030, 0.014, STEEL, 0, -0.048, -0.012);                  // Abzug
    markAccent(box(g, 0.004, 0.022, 0.008, LENS, 0, -0.050, -0.004, { edge: null }), LENS); // Abzugzunge

    // ---- Vordergriff + Handschutz ----
    box(g, 0.066, 0.078, 0.200, BODY, 0, 0.030, -0.300);                    // Handschutz
    box(g, 0.036, 0.115, 0.050, DARK, 0, -0.048, -0.292);                   // vertikaler Vordergriff
    row(4, (i) => box(g, 0.038, 0.005, 0.044, MID, 0, -0.020 - i * 0.027, -0.292, { edge: null }));
    box(g, 0.040, 0.012, 0.054, MID, 0, -0.112, -0.292);                    // Griffkappe
    box(g, 0.012, 0.016, 0.020, STEEL, 0.028, 0.052, -0.292);               // Klappgelenk
    for (const s of [1, -1]) row(4, (i) => box(g, 0.004, 0.016, 0.018, DARK, s * 0.034, 0.038, -0.365 + i * 0.038, { edge: null }));
    box(g, 0.026, 0.014, 0.150, MID, 0, -0.020, -0.300, { edge: null });    // untere Schiene
    row(4, (i) => box(g, 0.028, 0.006, 0.012, DARK, 0, -0.026, -0.360 + i * 0.040, { edge: null }));

    // ---- Lauf, Gasblock, Mündung ----
    cyl(g, 0.014, 0.270, STEEL, 0, 0.055, -0.380, 'z', { seg: 24 });
    cyl(g, 0.017, 0.030, DARK, 0, 0.055, -0.255, 'z', { seg: 20 });         // Laufmutter
    box(g, 0.028, 0.034, 0.048, MID, 0, 0.083, -0.350);                     // Gasblock
    cyl(g, 0.006, 0.110, MID, 0, 0.098, -0.300, 'z', { seg: 12 });          // Gasrohr
    cyl(g, 0.024, 0.038, DARK, 0, 0.055, -0.502, 'z', { seg: 20 });         // Mündungsgewinde
    cyl(g, 0.023, 0.055, MID, 0, 0.055, -0.540, 'z', { seg: 20, r2: 0.021 });
    row(3, (i) => box(g, 0.040, 0.007, 0.012, DARK, 0, 0.070, -0.525 + i * 0.016, { edge: null })); // Bremsenschlitze
    cyl(g, 0.019, 0.010, DARK, 0, 0.055, -0.568, 'z', { seg: 20 });         // Mündung
    torus(g, 0.020, 0.003, MID, 0, 0.055, -0.562, { seg: 20 });

    // ---- Korn / Tragebügel ----
    box(g, 0.026, 0.026, 0.030, DARK, 0, 0.088, -0.408);                    // Kornfuß
    box(g, 0.008, 0.036, 0.010, DARK, -0.008, 0.116, -0.408, { edge: null });
    box(g, 0.008, 0.036, 0.010, DARK, 0.008, 0.116, -0.408, { edge: null });
    box(g, 0.006, 0.026, 0.007, MID, 0, 0.112, -0.408, { edge: null });
    neon(g, 0.005, 0.005, 0.004, LENS, 0, 0.126, -0.410);
    screw(g, 0.017, 0.090, -0.420, 'x', { r: 0.004, len: 0.008, color: STEEL });

    // ---- Integriertes Zielfernrohr im Tragebügel ----
    box(g, 0.048, 0.030, 0.250, DARK, 0, 0.130, -0.030);                    // Montageblock
    box(g, 0.040, 0.016, 0.210, MID, 0, 0.147, -0.030, { edge: null });
    cyl(g, 0.033, 0.245, DARK, 0, 0.171, -0.045, 'z', { seg: 24 });         // Tubus
    cyl(g, 0.043, 0.055, MID, 0, 0.171, -0.190, 'z', { seg: 24, r2: 0.040 }); // Objektiv
    torus(g, 0.041, 0.0035, MID, 0, 0.171, -0.218, { seg: 24 });
    markAccent(cyl(g, 0.034, 0.005, LENS, 0, 0.171, -0.221, 'z', { seg: 24 }), LENS);
    cyl(g, 0.038, 0.048, MID, 0, 0.171, 0.095, 'z', { seg: 24, r2: 0.034 }); // Okular
    torus(g, 0.034, 0.006, RUBBER, 0, 0.171, 0.121, { seg: 24 });           // Augenmuschel
    cyl(g, 0.012, 0.030, STEEL, 0, 0.207, -0.045, 'y', { seg: 14 });        // Höhenturm
    row(5, (i) => box(g, 0.004, 0.004, 0.010, DARK, 0, 0.222, -0.062 + i * 0.008, { edge: null }));
    cyl(g, 0.012, 0.030, STEEL, 0.049, 0.171, -0.045, 'x', { seg: 14 });    // Seitenturm
    torus(g, 0.034, 0.004, DARK, 0, 0.171, -0.135, { seg: 24 });           // Ringe
    torus(g, 0.034, 0.004, DARK, 0, 0.171, 0.045, { seg: 24 });
    box(g, 0.010, 0.040, 0.022, DARK, 0.034, 0.145, -0.135);                // Montagefüße
    box(g, 0.010, 0.040, 0.022, DARK, -0.034, 0.145, -0.135);
    box(g, 0.010, 0.040, 0.022, DARK, 0.034, 0.145, 0.045);
    box(g, 0.010, 0.040, 0.022, DARK, -0.034, 0.145, 0.045);

    // Tragebügel über dem ZFR (AUG-Merkmal)
    box(g, 0.010, 0.055, 0.018, MID, 0.027, 0.205, 0.070, { edge: null });
    box(g, 0.010, 0.055, 0.018, MID, -0.027, 0.205, 0.070, { edge: null });
    box(g, 0.010, 0.055, 0.018, MID, 0.027, 0.205, -0.155, { edge: null });
    box(g, 0.010, 0.055, 0.018, MID, -0.027, 0.205, -0.155, { edge: null });
    box(g, 0.064, 0.014, 0.245, MID, 0, 0.234, -0.042);
    row(5, (i) => box(g, 0.066, 0.004, 0.014, DARK, 0, 0.243, -0.135 + i * 0.045, { edge: null })); // Griffrillen

    // ---- Ladehebel, Auswurf, Sicherung ----
    box(g, 0.005, 0.014, 0.130, DARK, -0.041, 0.082, -0.070, { edge: null }); // Kulisse
    cyl(g, 0.010, 0.036, STEEL, -0.055, 0.082, -0.100, 'x', { seg: 12 });
    box(g, 0.012, 0.022, 0.014, MID, -0.074, 0.082, -0.100);
    box(g, 0.004, 0.038, 0.085, DARK, 0.040, 0.074, -0.065, { edge: null });  // Auswurffenster
    box(g, 0.020, 0.010, 0.030, MID, 0.043, 0.094, -0.055, { rx: 0.3, edge: null }); // Abweiser
    cyl(g, 0.011, 0.010, MID, -0.043, 0.045, 0.085, 'x', { seg: 12 });       // Sicherung
    box(g, 0.008, 0.010, 0.032, STEEL, -0.049, 0.045, 0.070);
    box(g, 0.008, 0.020, 0.012, STEEL, -0.049, 0.037, 0.055, { edge: null });

    // ---- Kleinteile: Schrauben, Riemenösen, Pins ----
    row(2, (i) => screw(g, 0.043, 0.045, 0.135 + i * 0.11, 'x', { r: 0.005, len: 0.008, color: STEEL, slot: DARK }));
    row(2, (i) => screw(g, -0.043, 0.045, 0.145 + i * 0.10, 'x', { r: 0.005, len: 0.008, color: STEEL, slot: DARK }));
    torus(g, 0.014, 0.0035, MID, -0.043, 0.020, -0.355, { ry: Math.PI / 2, seg: 14 }); // vordere Riemenöse
    torus(g, 0.013, 0.0035, MID, -0.041, -0.005, 0.300, { ry: Math.PI / 2, seg: 14 }); // hintere Riemenöse
    torus(g, 0.010, 0.003, STEEL, 0.040, 0.040, 0.190, { ry: Math.PI / 2, seg: 12 });
    box(g, 0.012, 0.008, 0.020, DARK, 0, 0.005, 0.245, { edge: null });     // Verschlussfang

    return [0, 0.05, -0.565];
}

// =====================================================================================
// SIG SG 553 — kantiges Gehäuse, Klappschaft, Zielfernrohr, gebogenes Magazin.
// =====================================================================================
export function buildSg553Model(g) {
    const BODY = 0x24272b, DARK = 0x15171b, MID = 0x616a76, STEEL = 0x8a94a1;
    const LENS = 0x9bdcff, POLY = 0x2e3238, RUBBER = 0x1b1d21, MAG = 0x33383f;

    // ---- Gehäuse ----
    box(g, 0.072, 0.090, 0.300, BODY, 0, 0.028, 0.000);
    box(g, 0.064, 0.044, 0.230, BODY, 0, -0.006, 0.020);                    // Lower
    box(g, 0.066, 0.020, 0.320, MID, 0, 0.090, -0.010);                     // Rail-Basis
    rail(g, 0.052, 0.300, MID, 0, 0.108, -0.010, { teeth: 8, h: 0.012, ridge: DARK });
    box(g, 0.074, 0.008, 0.290, DARK, 0, 0.070, 0.000, { edge: null });     // Gehäusenaht
    for (const s of [1, -1]) {
        box(g, 0.004, 0.030, 0.190, MID, s * 0.037, 0.040, -0.010, { edge: null });
        box(g, 0.003, 0.005, 0.200, DARK, s * 0.038, 0.012, -0.010, { edge: null });
        row(3, (i) => screw(g, s * 0.040, 0.032, 0.075 + i * 0.070, 'x', { r: 0.0045, len: 0.008, color: STEEL, slot: DARK }));
    }

    // ---- Klappschaft ----
    box(g, 0.060, 0.060, 0.036, MID, 0, 0.035, 0.165);                      // Gelenkblock
    cyl(g, 0.012, 0.070, STEEL, 0, 0.035, 0.165, 'x', { seg: 14 });         // Scharnierbolzen
    box(g, 0.012, 0.012, 0.230, MID, 0.029, 0.050, 0.285, { edge: null });  // Rohrrahmen
    box(g, 0.012, 0.012, 0.230, MID, -0.029, 0.050, 0.285, { edge: null });
    box(g, 0.010, 0.030, 0.020, MID, 0.033, 0.040, 0.170);                  // Klapplager
    box(g, 0.050, 0.026, 0.160, MID, 0, 0.075, 0.285);                      // Wangenauflage
    box(g, 0.044, 0.007, 0.145, RUBBER, 0, 0.091, 0.285, { edge: null });
    box(g, 0.062, 0.110, 0.026, DARK, 0, 0.020, 0.405);                     // Schaftkappe
    box(g, 0.056, 0.100, 0.010, RUBBER, 0, 0.020, 0.420, { edge: null });
    box(g, 0.056, 0.016, 0.020, MID, 0, -0.030, 0.395);                     // unterer Abschluss
    box(g, 0.014, 0.022, 0.026, MID, -0.035, 0.028, 0.190, { edge: null }); // Entriegelung
    torus(g, 0.013, 0.0035, STEEL, -0.033, 0.020, 0.360, { ry: Math.PI / 2, seg: 14 });

    // ---- Handschutz mit Lüftungsschlitzen ----
    box(g, 0.068, 0.072, 0.220, POLY, 0, 0.028, -0.300);
    box(g, 0.064, 0.060, 0.050, MID, 0, 0.030, -0.172);                     // Übergang zum Gehäuse
    cyl(g, 0.032, 0.018, STEEL, 0, 0.030, -0.198, 'z', { seg: 20 });        // Laufmutter
    for (const s of [1, -1]) {
        row(5, (i) => box(g, 0.004, 0.016, 0.024, DARK, s * 0.035, 0.042, -0.365 + i * 0.040, { edge: null }));
        box(g, 0.006, 0.008, 0.190, MID, s * 0.035, 0.002, -0.300, { edge: null });
    }
    box(g, 0.026, 0.012, 0.150, MID, 0, -0.012, -0.300, { edge: null });    // untere Schiene
    row(4, (i) => box(g, 0.028, 0.006, 0.011, DARK, 0, -0.018, -0.350 + i * 0.036, { edge: null }));
    box(g, 0.030, 0.018, 0.030, MID, 0, -0.020, -0.395);                    // Handstopper
    box(g, 0.004, 0.030, 0.090, DARK, -0.036, 0.035, -0.300, { edge: null }); // Seitenrail
    row(3, (i) => box(g, 0.006, 0.006, 0.010, MID, -0.039, 0.035, -0.335 + i * 0.03, { edge: null }));

    // ---- Lauf, Gasblock, Mündung ----
    cyl(g, 0.014, 0.240, STEEL, 0, 0.052, -0.480, 'z', { seg: 24 });
    cyl(g, 0.016, 0.026, DARK, 0, 0.052, -0.355, 'z', { seg: 20 });
    box(g, 0.030, 0.038, 0.050, MID, 0, 0.085, -0.410);                     // Gasblock
    box(g, 0.012, 0.012, 0.024, STEEL, 0, 0.108, -0.410, { edge: null });
    box(g, 0.014, 0.026, 0.014, DARK, 0.013, 0.082, -0.430, { edge: null }); // Gasregler
    cyl(g, 0.020, 0.070, DARK, 0, 0.052, -0.628, 'z', { seg: 20, r2: 0.018 }); // MFD
    row(3, (i) => box(g, 0.030, 0.006, 0.012, MID, 0, 0.066, -0.615 + i * 0.018, { edge: null }));
    torus(g, 0.019, 0.003, STEEL, 0, 0.052, -0.660, { seg: 20 });
    // Korn mit Schutzbügel
    box(g, 0.026, 0.030, 0.028, MID, 0, 0.088, -0.455);
    box(g, 0.008, 0.040, 0.012, DARK, -0.010, 0.115, -0.455, { edge: null });
    box(g, 0.008, 0.040, 0.012, DARK, 0.010, 0.115, -0.455, { edge: null });
    box(g, 0.020, 0.008, 0.012, DARK, 0, 0.135, -0.455, { edge: null });
    neon(g, 0.005, 0.008, 0.004, LENS, 0, 0.118, -0.458);

    // ---- Zielfernrohr auf Rail ----
    box(g, 0.036, 0.028, 0.200, DARK, 0, 0.132, -0.020);                    // Montage
    cyl(g, 0.030, 0.230, DARK, 0, 0.166, -0.045, 'z', { seg: 24 });
    cyl(g, 0.039, 0.050, MID, 0, 0.166, -0.175, 'z', { seg: 24, r2: 0.036 });
    torus(g, 0.037, 0.003, MID, 0, 0.166, -0.200, { seg: 24 });
    markAccent(cyl(g, 0.031, 0.005, LENS, 0, 0.166, -0.203, 'z', { seg: 24 }), LENS);
    cyl(g, 0.034, 0.040, MID, 0, 0.166, 0.080, 'z', { seg: 22, r2: 0.030 });
    torus(g, 0.030, 0.005, RUBBER, 0, 0.166, 0.102, { seg: 22 });
    cyl(g, 0.011, 0.028, STEEL, 0, 0.199, -0.045, 'y', { seg: 12 });
    cyl(g, 0.011, 0.028, STEEL, 0.044, 0.166, -0.045, 'x', { seg: 12 });
    torus(g, 0.031, 0.0035, DARK, 0, 0.166, -0.120, { seg: 22 });
    torus(g, 0.031, 0.0035, DARK, 0, 0.166, 0.030, { seg: 22 });
    box(g, 0.010, 0.040, 0.018, DARK, 0.030, 0.142, -0.120);
    box(g, 0.010, 0.040, 0.018, DARK, -0.030, 0.142, -0.120);
    box(g, 0.010, 0.040, 0.018, DARK, 0.030, 0.142, 0.030);
    box(g, 0.010, 0.040, 0.018, DARK, -0.030, 0.142, 0.030);
    // Kimme + Korn als Backup
    box(g, 0.036, 0.014, 0.016, DARK, 0, 0.108, 0.095);
    box(g, 0.008, 0.012, 0.008, MID, -0.010, 0.116, 0.093, { edge: null });
    box(g, 0.008, 0.012, 0.008, MID, 0.010, 0.116, 0.093, { edge: null });

    // ---- Magazin ----
    box(g, 0.054, 0.045, 0.070, DARK, 0, -0.028, -0.010);                   // Schacht
    for (let i = 0; i < 3; i++) {
        box(g, 0.050, 0.080, 0.074, MAG, 0, -0.075 - i * 0.052, -0.030 - i * 0.028, { rx: -0.10 - i * 0.11 });
        box(g, 0.052, 0.006, 0.076, MID, 0, -0.045 - i * 0.052, -0.026 - i * 0.028, { rx: -0.10 - i * 0.11, edge: null });
    }
    box(g, 0.054, 0.014, 0.080, MID, 0, -0.225, -0.105, { rx: -0.33 });     // Magazinboden
    row(3, (i) => box(g, 0.006, 0.016, 0.020, DARK, 0.026, -0.060 - i * 0.048, -0.028 - i * 0.026, { rx: -0.10 - i * 0.11, edge: null }));
    box(g, 0.012, 0.020, 0.024, STEEL, -0.032, -0.020, -0.005);             // Magazinhalter

    // ---- Griff + Abzug ----
    box(g, 0.052, 0.132, 0.070, BODY, 0, -0.075, 0.100, { rx: 0.30 });
    row(4, (i) => box(g, 0.054, 0.005, 0.062, MID, 0, -0.038 - i * 0.028, 0.122 + i * 0.008, { rx: 0.30, edge: null }));
    box(g, 0.056, 0.014, 0.072, DARK, 0, -0.140, 0.128, { rx: 0.30 });
    box(g, 0.018, 0.008, 0.072, DARK, 0, -0.058, 0.020);
    box(g, 0.012, 0.032, 0.012, DARK, 0, -0.034, 0.012, { edge: null });
    box(g, 0.010, 0.026, 0.010, STEEL, 0, -0.045, 0.000);                   // Abzug
    box(g, 0.004, 0.018, 0.006, LENS, 0, -0.050, 0.008, { edge: null });    // Abzugzunge
    // Sicherung / Feuerwahl beidseitig
    for (const s of [1, -1]) {
        cyl(g, 0.010, 0.008, MID, s * 0.037, 0.040, 0.070, 'x', { seg: 12 });
        box(g, 0.005, 0.010, 0.030, STEEL, s * 0.043, 0.040, 0.058);
    }
    // Ladehebel links
    box(g, 0.005, 0.012, 0.120, DARK, -0.038, 0.072, -0.055, { edge: null });
    cyl(g, 0.009, 0.032, STEEL, -0.052, 0.072, -0.095, 'x', { seg: 12 });
    box(g, 0.010, 0.020, 0.012, MID, -0.070, 0.072, -0.095);
    // Auswurf rechts
    box(g, 0.004, 0.036, 0.080, DARK, 0.037, 0.070, -0.060, { edge: null });
    box(g, 0.018, 0.010, 0.028, MID, 0.040, 0.090, -0.045, { rx: 0.25, edge: null });
    // Riemenösen
    torus(g, 0.013, 0.0035, MID, -0.037, 0.020, -0.380, { ry: Math.PI / 2, seg: 14 });
    torus(g, 0.012, 0.003, STEEL, 0.034, 0.020, 0.345, { ry: Math.PI / 2, seg: 14 });
    // Verschlussfang + Pin
    box(g, 0.010, 0.020, 0.030, STEEL, 0.040, 0.008, 0.045);
    screw(g, 0.040, 0.058, 0.135, 'x', { r: 0.005, len: 0.008, color: STEEL, slot: DARK });

    return [0, 0.05, -0.665];
}

// =====================================================================================
// FN P90 — glatte Polymer-Schale, oben liegendes 50-Schuss-Magazin, Ringvisier.
// =====================================================================================
export function buildP90Model(g) {
    const BODY = 0x3b3f47, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e;
    const MAG = 0x6b727d, LENS = 0x9bdcff, RUBBER = 0x191b1f;

    // ---- Schale ----
    box(g, 0.082, 0.075, 0.360, BODY, 0, 0.020, 0.000);                     // untere Schale
    box(g, 0.076, 0.038, 0.300, BODY, 0, 0.068, 0.005);                     // obere Schale
    box(g, 0.070, 0.050, 0.080, BODY, 0, 0.028, -0.205);                    // Nasenstück
    box(g, 0.084, 0.006, 0.320, MID, 0, 0.010, 0.000, { edge: null });      // Trennnaht
    for (const s of [1, -1]) {
        box(g, 0.003, 0.040, 0.260, MID, s * 0.042, 0.030, 0.000, { edge: null });
        box(g, 0.002, 0.004, 0.300, DARK, s * 0.043, 0.018, 0.000, { edge: null });
        row(3, (i) => box(g, 0.004, 0.014, 0.026, DARK, s * 0.042, 0.020, -0.150 + i * 0.055, { edge: null })); // Griffrillen
    }
    box(g, 0.072, 0.060, 0.130, BODY, 0, 0.015, 0.150);                     // Schaftoberteil
    box(g, 0.070, 0.050, 0.110, BODY, 0, -0.020, 0.165);                    // Schaftunterteil
    torus(g, 0.032, 0.008, MID, 0, 0.025, 0.195, { ry: Math.PI / 2, seg: 24 }); // Daumenloch
    box(g, 0.066, 0.020, 0.050, MID, 0, 0.058, 0.205, { edge: null });      // Steg über dem Loch
    box(g, 0.070, 0.090, 0.026, DARK, 0, 0.005, 0.245);                     // Schaftkappe
    box(g, 0.062, 0.080, 0.010, RUBBER, 0, 0.005, 0.260, { edge: null });
    row(3, (i) => box(g, 0.030, 0.005, 0.006, MID, 0, -0.030 + i * 0.024, 0.262, { edge: null })); // Kappenrillen

    // ---- 50-Schuss-Magazin oben ----
    box(g, 0.098, 0.040, 0.235, MAG, 0, 0.108, 0.010);
    row(9, (i) => box(g, 0.100, 0.006, 0.014, DARK, 0, 0.129, -0.092 + i * 0.026, { edge: null })); // Rippen
    box(g, 0.090, 0.012, 0.024, MID, 0, 0.108, -0.115);                     // vordere Magazinkappe
    box(g, 0.100, 0.024, 0.018, BODY, 0, 0.106, 0.132);                     // hinterer Verschluß
    for (const s of [1, -1]) row(4, (i) => box(g, 0.004, 0.010, 0.014, DARK, s * 0.051, 0.108, -0.060 + i * 0.045, { edge: null })); // Sichtfenster
    row(5, (i) => box(g, 0.006, 0.003, 0.010, LENS, 0.050, 0.112, -0.045 + i * 0.030, { edge: null })); // Ladeanzeige
    box(g, 0.014, 0.018, 0.020, STEEL, -0.050, 0.092, 0.100);               // Magazinhalter
    box(g, 0.020, 0.008, 0.030, MID, 0, 0.092, 0.120);                      // Magazinschloss
    box(g, 0.062, 0.006, 0.012, STEEL, 0, 0.090, -0.117);                   // vordere Magazinlippe
    box(g, 0.014, 0.008, 0.014, DARK, -0.030, 0.086, -0.112, { edge: null });
    box(g, 0.014, 0.008, 0.014, DARK, 0.030, 0.086, -0.112, { edge: null });

    // ---- Ringvisier ----
    box(g, 0.032, 0.020, 0.032, DARK, 0, 0.128, -0.105);                    // Sockel
    box(g, 0.008, 0.030, 0.010, MID, -0.026, 0.145, -0.105, { edge: null });
    box(g, 0.008, 0.030, 0.010, MID, 0.026, 0.145, -0.105, { edge: null });
    torus(g, 0.029, 0.005, DARK, 0, 0.163, -0.105, { seg: 28 });
    torus(g, 0.022, 0.0025, MID, 0, 0.163, -0.105, { seg: 28 });
    neon(g, 0.005, 0.005, 0.004, LENS, 0.025, 0.140, -0.105);
    box(g, 0.010, 0.008, 0.008, DARK, -0.031, 0.163, -0.105, { edge: null });

    // ---- Lauf / Mündung ----
    cyl(g, 0.019, 0.055, MID, 0, 0.040, -0.248, 'z', { seg: 20 });          // Laufmantel am Nasenstück
    cyl(g, 0.014, 0.190, STEEL, 0, 0.040, -0.345, 'z', { seg: 24 });
    cyl(g, 0.021, 0.050, DARK, 0, 0.040, -0.448, 'z', { seg: 20, r2: 0.019 });
    row(3, (i) => box(g, 0.030, 0.006, 0.011, MID, 0, 0.053, -0.435 + i * 0.015, { edge: null })); // Bremsenschlitze
    torus(g, 0.019, 0.0025, STEEL, 0, 0.040, -0.470, { seg: 20 });
    cyl(g, 0.016, 0.006, DARK, 0, 0.040, -0.476, 'z', { seg: 20 });         // Mündung
    box(g, 0.026, 0.030, 0.022, MID, 0, 0.072, -0.340);                     // Kornblock
    box(g, 0.006, 0.018, 0.008, DARK, 0, 0.090, -0.340, { edge: null });
    neon(g, 0.004, 0.005, 0.004, LENS, 0, 0.098, -0.342);

    // ---- Ladegriffe (beidseitig) ----
    for (const s of [1, -1]) {
        box(g, 0.004, 0.012, 0.100, DARK, s * 0.041, 0.060, -0.170, { edge: null });
        cyl(g, 0.008, 0.024, STEEL, s * 0.052, 0.060, -0.210, 'x', { seg: 12 });
        box(g, 0.012, 0.018, 0.012, MID, s * 0.065, 0.060, -0.210);
    }

    // ---- Griff, Abzug, Handschutz ----
    box(g, 0.052, 0.140, 0.076, DARK, 0, -0.078, 0.040, { rx: 0.20 });
    row(4, (i) => box(g, 0.054, 0.005, 0.068, MID, 0, -0.040 - i * 0.028, 0.062 + i * 0.007, { rx: 0.20, edge: null }));
    box(g, 0.056, 0.014, 0.080, MID, 0, -0.148, 0.070, { rx: 0.20 });
    box(g, 0.018, 0.008, 0.090, DARK, 0, -0.058, -0.025);                   // Abzugsbügel unten
    box(g, 0.012, 0.045, 0.012, DARK, 0, -0.032, -0.068);                   // Bügel vorn
    box(g, 0.010, 0.026, 0.010, STEEL, 0, -0.046, -0.008);                  // Abzug
    box(g, 0.004, 0.018, 0.006, LENS, 0, -0.050, -0.001, { edge: null });
    box(g, 0.032, 0.026, 0.120, MID, 0, -0.015, -0.115, { edge: null });    // Handschutz unten
    box(g, 0.020, 0.008, 0.100, DARK, 0, -0.032, -0.115, { edge: null });   // Accessory Rail
    row(3, (i) => box(g, 0.022, 0.005, 0.010, MID, 0, -0.037, -0.150 + i * 0.035, { edge: null }));
    box(g, 0.014, 0.020, 0.030, MID, 0.030, -0.008, -0.200);                // vorderer Handstopper
    for (const s of [1, -1]) {                                              // seitliche Accessory-Rails
        box(g, 0.006, 0.016, 0.090, MID, s * 0.043, -0.005, -0.120, { edge: null });
        row(3, (i) => box(g, 0.008, 0.006, 0.010, DARK, s * 0.046, -0.005, -0.150 + i * 0.030, { edge: null }));
    }
    for (const s of [1, -1]) row(3, (i) => box(g, 0.003, 0.004, 0.006, DARK, s * 0.027, -0.052 - i * 0.027, 0.038, { edge: null })); // Griffnoppen

    // ---- Auswurf unten ----
    box(g, 0.050, 0.016, 0.100, DARK, 0, -0.026, -0.060, { edge: null });   // Auswurfschacht
    box(g, 0.036, 0.006, 0.060, RUBBER, 0, -0.035, -0.060, { edge: null });
    box(g, 0.024, 0.010, 0.020, MID, 0, -0.020, -0.118, { rx: 0.25, edge: null }); // Abweiser

    // ---- Kleinteile ----
    for (const s of [1, -1]) {
        row(2, (i) => screw(g, s * 0.043, 0.052, 0.075 + i * 0.085, 'x', { r: 0.0045, len: 0.008, color: STEEL, slot: DARK }));
        torus(g, 0.011, 0.003, STEEL, s * 0.042, 0.000, s > 0 ? -0.230 : 0.220, { ry: Math.PI / 2, seg: 12 }); // Riemenösen
    }
    box(g, 0.014, 0.010, 0.030, DARK, -0.045, 0.070, 0.095);                // Sicherung
    box(g, 0.010, 0.006, 0.018, MID, -0.050, 0.070, 0.085);
    box(g, 0.010, 0.014, 0.020, MID, 0.040, 0.042, 0.080);                  // Feuerwahl
    box(g, 0.006, 0.030, 0.030, DARK, 0, 0.080, 0.145, { edge: null });     // Verschlussfang
    box(g, 0.040, 0.008, 0.050, MID, 0, 0.072, 0.205, { edge: null });      // Wangenauflage
    box(g, 0.030, 0.008, 0.010, DARK, 0, 0.006, 0.262, { edge: null });     // Riemenschlitz
    torus(g, 0.010, 0.0025, STEEL, -0.040, 0.030, 0.230, { ry: Math.PI / 2, seg: 12 });
    screw(g, 0.038, -0.040, 0.010, 'x', { r: 0.004, len: 0.008, color: STEEL, slot: DARK }); // Abzugsstift

    return [0, 0.04, -0.48];
}

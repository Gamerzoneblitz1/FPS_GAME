// smgs.js — Viewmodels für MP5-SD, MAC-10 und MP9.
// Alle drei sind deutlich detaillierter als die alten Platzhalter: Gehäusenähte, Schrauben,
// Serienfeuer-Wahlhebel, Riffelungen, Schienen, Riemenösen und korrekte Visierungen.
// Koordinaten: -z = Laufrichtung, +y = oben, +x = rechts. Die Mündungspunkte bleiben exakt
// bei den alten Werten, damit Tracer und Mündungsfeuer weiter stimmen.
import { box, cyl, torus, sphere, row, neon, rail, screw } from '../gunparts.js';

export function buildMp5Model(g) {
    const BODY = 0x3f454e, DARK = 0x16181c, MID = 0x5c646f, STEEL = 0x8b95a2, POLY = 0x2b2f35, LENS = 0x7fd9ff;

    // ---------- Gehäuserohr ----------
    cyl(g, 0.040, 0.36, BODY, 0, 0.045, 0.02, 'z', { seg: 22 });
    cyl(g, 0.043, 0.020, MID, 0, 0.045, 0.207, 'z', { seg: 22 });          // Endkappe
    cyl(g, 0.036, 0.012, DARK, 0, 0.045, 0.221, 'z', { seg: 20 });
    box(g, 0.006, 0.006, 0.30, MID, 0, 0.083, 0.015, { edge: null });       // Längsnaht oben
    row(4, (i) => box(g, 0.052, 0.004, 0.013, MID, 0, 0.086, 0.155 - i * 0.048, { edge: null }));
    // eingepresste Seitenrippen am Gehäuse
    for (const sx of [1, -1]) {
        row(3, (i) => box(g, 0.003, 0.008, 0.15, MID, sx * 0.0405, 0.045, 0.05 - i * 0.035, { edge: null }));
        row(2, (i) => screw(g, sx * 0.041, 0.028, 0.16 - i * 0.12, 'x', { r: 0.0045, len: 0.005, color: STEEL, slot: DARK }));
    }

    // ---------- Trommelkimme hinten ----------
    box(g, 0.048, 0.012, 0.055, DARK, 0, 0.090, 0.105);
    cyl(g, 0.015, 0.052, MID, 0, 0.104, 0.105, 'x', { seg: 16 });
    row(3, (i) => box(g, 0.006, 0.008, 0.006, DARK, 0, 0.117, 0.122 - i * 0.017, { edge: null }));
    box(g, 0.008, 0.006, 0.016, STEEL, 0, 0.120, 0.105, { edge: null });   // Kimmenblatt

    // ---------- Ladehebelrohr oben ----------
    cyl(g, 0.014, 0.30, MID, 0, 0.096, -0.095, 'z', { seg: 16 });
    cyl(g, 0.017, 0.014, DARK, 0, 0.096, -0.248, 'z', { seg: 16 });
    box(g, 0.026, 0.014, 0.020, DARK, -0.032, 0.096, -0.165, { edge: null });
    cyl(g, 0.011, 0.026, STEEL, -0.048, 0.096, -0.165, 'x', { seg: 12 });
    box(g, 0.006, 0.008, 0.012, DARK, -0.061, 0.096, -0.165, { edge: null });
    row(3, (i) => box(g, 0.012, 0.004, 0.010, MID, 0, 0.108, -0.20 + i * 0.035, { edge: null }));

    // ---------- Handschutz mit Lüftungsschlitzen ----------
    box(g, 0.058, 0.056, 0.16, POLY, 0, 0.041, -0.215);
    box(g, 0.046, 0.014, 0.16, BODY, 0, 0.072, -0.215);
    for (const sx of [1, -1]) {
        row(4, (i) => box(g, 0.003, 0.012, 0.026, DARK, sx * 0.0295, 0.052, -0.275 + i * 0.038, { edge: null }));
        box(g, 0.004, 0.006, 0.14, DARK, sx * 0.0295, 0.020, -0.215, { edge: null });
    }
    row(3, (i) => box(g, 0.036, 0.006, 0.024, DARK, 0, 0.010, -0.265 + i * 0.042, { edge: null }));
    box(g, 0.038, 0.020, 0.018, MID, 0, 0.038, -0.138);                    // Retainer zum Gehäuse
    cyl(g, 0.018, 0.055, STEEL, 0, 0.050, -0.300, 'z', { seg: 16 });         // sichtbarer Lauf

    // ---------- Schalldämpfer ----------
    cyl(g, 0.034, 0.25, DARK, 0, 0.050, -0.425, 'z', { seg: 22 });
    row(4, (i) => torus(g, 0.0345, 0.003, MID, 0, 0.050, -0.345 - i * 0.060, { seg: 22 }));
    cyl(g, 0.036, 0.020, BODY, 0, 0.050, -0.559, 'z', { seg: 22 });
    cyl(g, 0.030, 0.014, STEEL, 0, 0.050, -0.571, 'z', { seg: 20 });
    row(6, (i) => box(g, 0.006, 0.006, 0.012, MID, 0, 0.081, -0.38 - i * 0.030, { edge: null }));

    // Korntunnel auf dem Dämpfer
    box(g, 0.030, 0.040, 0.036, MID, 0, 0.086, -0.455);
    torus(g, 0.028, 0.005, DARK, 0, 0.116, -0.455, { seg: 22 });
    box(g, 0.006, 0.032, 0.008, STEEL, 0, 0.113, -0.455, { edge: null });
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.132, -0.455);

    // ---------- Auswurffenster rechts ----------
    box(g, 0.005, 0.042, 0.090, DARK, 0.0405, 0.058, 0.070);
    box(g, 0.004, 0.030, 0.060, STEEL, 0.0425, 0.055, 0.058, { edge: null });
    box(g, 0.010, 0.008, 0.045, MID, 0.0445, 0.078, 0.070);                // Staubschutzlippe

    // ---------- Abzugsgruppe ----------
    box(g, 0.058, 0.055, 0.19, BODY, 0, -0.005, 0.020);
    box(g, 0.050, 0.016, 0.15, MID, 0, -0.030, 0.020, { edge: null });
    box(g, 0.012, 0.036, 0.018, DARK, 0, -0.048, -0.048);
    box(g, 0.050, 0.009, 0.095, DARK, 0, -0.063, -0.005);
    box(g, 0.012, 0.030, 0.014, DARK, 0, -0.048, 0.038);
    box(g, 0.012, 0.030, 0.010, MID, 0, -0.047, -0.018, { edge: null });     // Abzug
    box(g, 0.018, 0.010, 0.030, MID, 0, -0.033, -0.018, { edge: null });
    // Wahlhebel links + Beschriftungspunkte
    cyl(g, 0.014, 0.010, MID, -0.032, 0.004, 0.100, 'x', { seg: 18 });
    box(g, 0.006, 0.012, 0.050, STEEL, -0.039, 0.006, 0.078, { edge: null });
    box(g, 0.014, 0.010, 0.016, MID, -0.039, 0.006, 0.108, { edge: null });
    row(3, (i) => neon(g, 0.003, 0.004, 0.004, 0xffffff, -0.043, 0.022 - i * 0.009, 0.092));
    // Magazinauslöser vorn
    box(g, 0.022, 0.020, 0.032, MID, 0.032, -0.020, -0.072);
    box(g, 0.008, 0.014, 0.024, DARK, 0.034, -0.024, -0.072, { edge: null });

    // ---------- Gebogenes Magazin ----------
    for (let i = 0; i < 4; i++) {
        const y = -0.050 - i * 0.048, z = -0.006 - i * 0.024, rx = -0.10 - i * 0.10;
        box(g, 0.048, 0.076, 0.070, DARK, 0, y, z, { rx });
        box(g, 0.050, 0.006, 0.060, MID, 0, y + 0.020, z - 0.004, { rx, edge: null });
        for (const sx of [1, -1]) box(g, 0.002, 0.060, 0.058, MID, sx * 0.0245, y, z, { rx, edge: null });
    }
    box(g, 0.054, 0.014, 0.076, MID, 0, -0.232, -0.090, { rx: -0.42 });
    box(g, 0.046, 0.010, 0.070, DARK, 0, -0.242, -0.092, { rx: -0.42 });

    // ---------- Pistolengriff ----------
    box(g, 0.050, 0.145, 0.070, POLY, 0, -0.082, 0.100, { rx: 0.22 });
    box(g, 0.054, 0.030, 0.020, MID, 0, -0.020, 0.075, { rx: 0.22 });        // Griffrücken oben
    row(4, (i) => box(g, 0.052, 0.005, 0.062, DARK, 0, -0.040 - i * 0.026, 0.078 + i * 0.007, { rx: 0.22, edge: null }));
    for (const sx of [1, -1]) row(4, (i) => box(g, 0.003, 0.010, 0.010, DARK, sx * 0.0255, -0.055 - i * 0.022, 0.105 + i * 0.005, { rx: 0.22, edge: null }));
    box(g, 0.052, 0.012, 0.030, DARK, 0, -0.150, 0.132, { rx: 0.22 });

    // ---------- Ausziehbare Schulterstütze ----------
    for (const sx of [1, -1]) {
        box(g, 0.010, 0.010, 0.17, MID, sx * 0.026, 0.040, 0.285, { edge: null });
        box(g, 0.014, 0.016, 0.025, DARK, sx * 0.026, 0.040, 0.200, { edge: null });
    }
    box(g, 0.050, 0.010, 0.012, MID, 0, 0.040, 0.315, { edge: null });
    box(g, 0.060, 0.110, 0.022, BODY, 0, 0.025, 0.372);
    box(g, 0.062, 0.116, 0.010, DARK, 0, 0.025, 0.386);
    box(g, 0.014, 0.020, 0.040, STEEL, 0.030, 0.070, 0.225, { edge: null }); // Verstellhebel
    cyl(g, 0.009, 0.018, MID, 0.036, 0.070, 0.225, 'x', { seg: 10 });

    // Riemenösen und Restdetails
    torus(g, 0.012, 0.003, MID, -0.045, 0.018, 0.196, { ry: Math.PI / 2, seg: 14 });
    torus(g, 0.010, 0.0025, MID, 0, 0.010, -0.300, { seg: 12 });
    box(g, 0.020, 0.012, 0.030, MID, -0.032, 0.010, 0.150, { edge: null });

    return [0, 0.050, -0.575];
}

export function buildMac10Model(g) {
    const BODY = 0x3a3f47, DARK = 0x1c1f24, MID = 0x5b626d, STEEL = 0x87919e, RUBBER = 0x22252a, ORANGE = 0xffa53a;

    // ---------- Stahlblech-Gehäuse ----------
    box(g, 0.078, 0.105, 0.25, BODY, 0, 0.015, 0.0);
    box(g, 0.080, 0.014, 0.22, MID, 0, 0.076, 0.0);                          // Deckel
    row(4, (i) => box(g, 0.060, 0.005, 0.018, DARK, 0, 0.085, -0.075 + i * 0.045, { edge: null }));
    for (const sx of [1, -1]) {
        box(g, 0.003, 0.060, 0.20, MID, sx * 0.0395, 0.012, -0.005, { edge: null });   // Sicken
        box(g, 0.004, 0.010, 0.22, DARK, sx * 0.0395, 0.058, 0.0, { edge: null });
        box(g, 0.006, 0.020, 0.030, MID, sx * 0.0395, 0.040, 0.095);
        row(2, (i) => screw(g, sx * 0.040, 0.020 - i * 0.045, 0.10 - i * 0.13, 'x', { r: 0.004, len: 0.005, color: STEEL, slot: DARK }));
    }
    box(g, 0.052, 0.008, 0.016, MID, 0, 0.085, 0.104);                        // Abschluss hinten
    box(g, 0.010, 0.020, 0.16, MID, 0.0, 0.082, 0.0, { edge: null });         // Naht unter dem Deckel

    // ---------- Lauf und Mündung ----------
    cyl(g, 0.016, 0.11, STEEL, 0, 0.045, -0.175, 'z', { seg: 18 });
    cyl(g, 0.021, 0.014, DARK, 0, 0.045, -0.238, 'z', { seg: 16 });
    row(3, (i) => torus(g, 0.018, 0.0025, MID, 0, 0.045, -0.245 - i * 0.012, { seg: 16 }));
    cyl(g, 0.019, 0.030, MID, 0, 0.045, -0.272, 'z', { seg: 16, r2: 0.021 });
    cyl(g, 0.015, 0.010, DARK, 0, 0.045, -0.285, 'z', { seg: 16 });
    box(g, 0.024, 0.012, 0.030, MID, 0, 0.060, -0.190, { edge: null });       // Laufmutter oben

    // ---------- Korn mit Schutzohren ----------
    box(g, 0.030, 0.018, 0.030, DARK, 0, 0.080, -0.200);
    for (const sx of [1, -1]) box(g, 0.007, 0.040, 0.024, DARK, sx * 0.014, 0.100, -0.200);
    box(g, 0.006, 0.026, 0.008, STEEL, 0, 0.098, -0.200, { edge: null });
    neon(g, 0.006, 0.006, 0.006, ORANGE, 0, 0.112, -0.200);
    box(g, 0.032, 0.010, 0.026, MID, 0, 0.074, -0.200, { edge: null });

    // ---------- Kimme hinten ----------
    box(g, 0.042, 0.012, 0.024, DARK, 0, 0.088, 0.088);
    for (const sx of [1, -1]) box(g, 0.008, 0.014, 0.016, DARK, sx * 0.014, 0.098, 0.088, { edge: null });
    box(g, 0.014, 0.006, 0.012, STEEL, 0, 0.097, 0.088, { edge: null });

    // ---------- Ladegriff oben ----------
    box(g, 0.014, 0.005, 0.10, DARK, 0, 0.084, 0.035, { edge: null });
    box(g, 0.024, 0.014, 0.024, MID, 0, 0.094, 0.070);
    row(3, (i) => box(g, 0.026, 0.004, 0.005, DARK, 0, 0.101, 0.063 + i * 0.008, { edge: null }));
    box(g, 0.010, 0.008, 0.020, MID, 0, 0.090, -0.062, { edge: null });

    // ---------- Auswurf rechts ----------
    box(g, 0.005, 0.038, 0.075, DARK, 0.040, 0.050, -0.015);
    box(g, 0.004, 0.026, 0.052, STEEL, 0.042, 0.048, -0.022, { edge: null });
    box(g, 0.012, 0.008, 0.060, MID, 0.044, 0.072, -0.015);                  // Auswurfkante

    // ---------- Abzug und Sicherung ----------
    box(g, 0.012, 0.038, 0.018, DARK, 0, -0.048, -0.035);
    box(g, 0.050, 0.009, 0.085, DARK, 0, -0.064, 0.005);
    box(g, 0.012, 0.030, 0.014, DARK, 0, -0.050, 0.048);
    box(g, 0.012, 0.030, 0.010, MID, 0, -0.048, -0.005, { edge: null });
    box(g, 0.020, 0.010, 0.026, MID, 0, -0.033, -0.005, { edge: null });
    // Sicherungshebel links mit drei Rasten
    cyl(g, 0.014, 0.010, MID, -0.041, 0.020, 0.060, 'x', { seg: 18 });
    box(g, 0.006, 0.028, 0.012, STEEL, -0.047, 0.030, 0.060, { edge: null });
    row(3, (i) => neon(g, 0.003, 0.004, 0.004, 0xffffff, -0.050, 0.030 - i * 0.010, 0.085));
    box(g, 0.026, 0.014, 0.020, MID, -0.041, -0.012, 0.000, { edge: null });

    // ---------- Griff mit Magazin ----------
    box(g, 0.050, 0.155, 0.070, RUBBER, 0, -0.086, 0.065, { rx: 0.10 });
    box(g, 0.054, 0.030, 0.018, MID, 0, -0.020, 0.040, { rx: 0.10 });
    row(4, (i) => box(g, 0.052, 0.005, 0.064, DARK, 0, -0.045 - i * 0.028, 0.048 + i * 0.004, { rx: 0.10, edge: null }));
    for (const sx of [1, -1]) row(5, (i) => box(g, 0.003, 0.008, 0.010, DARK, sx * 0.026, -0.055 - i * 0.020, 0.090 + i * 0.003, { rx: 0.10, edge: null }));
    // Magazin im Griff
    box(g, 0.046, 0.125, 0.060, MID, 0, -0.175, 0.078, { rx: 0.10 });
    row(4, (i) => box(g, 0.048, 0.006, 0.052, DARK, 0, -0.140 - i * 0.028, 0.074 + i * 0.003, { rx: 0.10, edge: null }));
    box(g, 0.054, 0.016, 0.072, DARK, 0, -0.242, 0.088, { rx: 0.10 });
    box(g, 0.050, 0.006, 0.064, MID, 0, -0.251, 0.090, { rx: 0.10, edge: null });

    // ---------- Draht-Schulterstütze ----------
    for (const sx of [1, -1]) {
        box(g, 0.009, 0.009, 0.25, MID, sx * 0.026, 0.045, 0.255, { edge: null });
        box(g, 0.012, 0.020, 0.026, DARK, sx * 0.026, 0.045, 0.135, { edge: null });
        sphere(g, 0.012, STEEL, sx * 0.026, 0.045, 0.382, { seg: 10 });
    }
    box(g, 0.058, 0.075, 0.020, BODY, 0, 0.030, 0.435);
    box(g, 0.062, 0.080, 0.008, DARK, 0, 0.030, 0.447);
    box(g, 0.016, 0.026, 0.030, MID, 0.036, 0.060, 0.150);
    cyl(g, 0.008, 0.018, STEEL, 0.044, 0.060, 0.150, 'x', { seg: 10 });

    // Riemenöse + Details
    torus(g, 0.011, 0.003, MID, -0.041, 0.005, 0.120, { ry: Math.PI / 2, seg: 14 });
    box(g, 0.014, 0.010, 0.020, MID, -0.045, 0.005, 0.120, { edge: null });
    box(g, 0.006, 0.006, 0.040, MID, 0.041, 0.030, 0.095, { edge: null });

    return [0, 0.045, -0.290];
}

export function buildMp9Model(g) {
    const BODY = 0x3b3f47, DARK = 0x1c1f24, MID = 0x5b626d, STEEL = 0x59616c, POLY = 0x2f333a, LENS = 0x8affb0;

    // ---------- Polymer-Korpus ----------
    box(g, 0.072, 0.095, 0.26, BODY, 0, 0.015, 0.0);
    box(g, 0.060, 0.022, 0.21, BODY, 0, 0.073, -0.015);                     // erhöhter Oberteil
    box(g, 0.066, 0.070, 0.050, POLY, 0, 0.020, -0.148);                    // Nasenstück
    box(g, 0.070, 0.085, 0.030, POLY, 0, 0.018, 0.145);                     // Abschluss hinten
    box(g, 0.048, 0.012, 0.030, MID, 0, 0.064, 0.148, { edge: null });
    for (const sx of [1, -1]) {
        box(g, 0.003, 0.008, 0.20, MID, sx * 0.0365, 0.042, -0.010, { edge: null });
        row(3, (i) => screw(g, sx * 0.0365, 0.030 - i * 0.018, 0.09 - i * 0.075, 'x', { r: 0.0038, len: 0.005, color: STEEL, slot: DARK }));
        row(2, (i) => box(g, 0.004, 0.016, 0.030, DARK, sx * 0.0365, 0.005, -0.075 + i * 0.060, { edge: null }));
    }
    // Tragegriff-/Daumenloch-Andeutung am Kolbenansatz
    torus(g, 0.020, 0.007, POLY, 0, 0.005, 0.160, { ry: Math.PI / 2, seg: 16 });

    // ---------- Top-Rail und Seitenrails ----------
    rail(g, 0.036, 0.22, MID, 0, 0.088, -0.035, { teeth: 7, h: 0.012, ridge: 0x24272c });
    for (const sx of [1, -1]) rail(g, 0.008, 0.115, MID, sx * 0.0395, 0.038, -0.045, { teeth: 4, h: 0.016, ridge: 0x24272c });

    // ---------- Lauf und Mündung ----------
    cyl(g, 0.013, 0.095, STEEL, 0, 0.040, -0.175, 'z', { seg: 18 });
    cyl(g, 0.017, 0.022, DARK, 0, 0.040, -0.235, 'z', { seg: 16 });
    row(2, (i) => torus(g, 0.014, 0.0025, MID, 0, 0.040, -0.246 - i * 0.011, { seg: 16 }));
    cyl(g, 0.015, 0.012, MID, 0, 0.040, -0.258, 'z', { seg: 16 });
    box(g, 0.020, 0.008, 0.024, MID, 0, 0.052, -0.175, { edge: null });

    // ---------- Visierung ----------
    box(g, 0.026, 0.014, 0.024, DARK, 0, 0.076, -0.140);
    box(g, 0.006, 0.018, 0.008, STEEL, 0, 0.090, -0.140, { edge: null });
    neon(g, 0.006, 0.005, 0.005, LENS, 0, 0.100, -0.140);
    box(g, 0.036, 0.012, 0.020, DARK, 0, 0.088, 0.085);
    for (const sx of [1, -1]) neon(g, 0.005, 0.005, 0.005, LENS, sx * 0.011, 0.099, 0.085);

    // ---------- Klappschaft ----------
    box(g, 0.024, 0.028, 0.026, DARK, 0, 0.040, 0.152);
    cyl(g, 0.010, 0.058, MID, 0, 0.028, 0.160, 'x', { seg: 12 });
    for (const sx of [1, -1]) {
        box(g, 0.008, 0.008, 0.20, MID, sx * 0.028, 0.036, 0.255, { edge: null });
        box(g, 0.012, 0.014, 0.024, DARK, sx * 0.028, 0.036, 0.170, { edge: null });
    }
    box(g, 0.056, 0.078, 0.020, BODY, 0, 0.025, 0.362);
    box(g, 0.060, 0.082, 0.008, DARK, 0, 0.025, 0.373);
    box(g, 0.014, 0.026, 0.030, MID, 0.035, 0.060, 0.190, { edge: null });
    cyl(g, 0.007, 0.016, STEEL, 0.042, 0.060, 0.190, 'x', { seg: 10 });

    // ---------- Abzug und Bügel ----------
    box(g, 0.012, 0.034, 0.016, DARK, 0, -0.048, -0.030);
    box(g, 0.048, 0.009, 0.082, DARK, 0, -0.063, 0.010);
    box(g, 0.012, 0.030, 0.014, DARK, 0, -0.050, 0.052);
    box(g, 0.012, 0.030, 0.010, MID, 0, -0.048, 0.000, { edge: null });
    box(g, 0.018, 0.010, 0.024, MID, 0, -0.033, 0.000, { edge: null });

    // ---------- Griff mit Magazin ----------
    box(g, 0.050, 0.160, 0.072, POLY, 0, -0.092, 0.055, { rx: 0.12 });
    box(g, 0.054, 0.028, 0.020, MID, 0, -0.022, 0.030, { rx: 0.12 });
    row(4, (i) => box(g, 0.052, 0.005, 0.064, DARK, 0, -0.050 - i * 0.028, 0.038 + i * 0.005, { rx: 0.12, edge: null }));
    for (const sx of [1, -1]) row(4, (i) => box(g, 0.003, 0.010, 0.012, DARK, sx * 0.026, -0.060 - i * 0.022, 0.082 + i * 0.004, { rx: 0.12, edge: null }));
    // Magazin im Griff + Sichtlöcher + Bodenplatte
    box(g, 0.046, 0.120, 0.060, MID, 0, -0.182, 0.068, { rx: 0.12 });
    for (const sx of [1, -1]) row(4, (i) => cyl(g, 0.004, 0.004, DARK, sx * 0.0245, -0.150 - i * 0.026, 0.068 + i * 0.003, 'x', { seg: 8 }));
    box(g, 0.054, 0.016, 0.074, DARK, 0, -0.246, 0.078, { rx: 0.12 });
    box(g, 0.050, 0.006, 0.066, MID, 0, -0.255, 0.080, { rx: 0.12, edge: null });
    box(g, 0.030, 0.014, 0.030, MID, 0, -0.258, 0.010, { edge: null });     // Magazinführung vorn

    // ---------- Ladehebel, Auswurf, Riemenöse ----------
    box(g, 0.030, 0.016, 0.024, MID, -0.038, 0.058, 0.140);
    box(g, 0.008, 0.010, 0.040, STEEL, -0.045, 0.058, 0.125, { edge: null });
    box(g, 0.005, 0.036, 0.070, DARK, 0.037, 0.050, -0.025);
    box(g, 0.004, 0.024, 0.048, STEEL, 0.039, 0.048, -0.032, { edge: null });
    box(g, 0.012, 0.008, 0.055, MID, 0.041, 0.070, -0.025);
    torus(g, 0.010, 0.0025, MID, -0.036, 0.010, 0.155, { ry: Math.PI / 2, seg: 12 });
    box(g, 0.012, 0.010, 0.020, MID, -0.040, 0.010, 0.155, { edge: null });

    return [0, 0.040, -0.265];
}

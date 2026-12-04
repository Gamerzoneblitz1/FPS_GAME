// rifles.js — detailreiche Viewmodels für AK-47, M4A4, M4A1-S und Galil AR.
// Koordinaten: -z = Laufrichtung, +y = oben, +x = rechte Waffenseite.
// Jeder Builder gibt die Mündungsposition zurück (Tracer-/Mündungsfeuer-Ursprung).
import { box, cyl, torus, sphere, row, neon, markAccent, rail, screw, prism } from '../gunparts.js';

// ---------- gemeinsame M4-Bausteine (M4A4 und M4A1-S teilen Lower, Magazin und Schaft) ----------
function m4Lower(g, BODY, DARK, MID, STEEL) {
    // Lower Receiver mit Magazinschacht
    box(g, 0.07, 0.062, 0.20, BODY, 0, 0.004, 0.02);
    box(g, 0.066, 0.02, 0.14, DARK, 0, -0.027, 0.0, { edge: null });
    box(g, 0.066, 0.032, 0.085, MID, 0, -0.02, -0.005, { edge: null });
    box(g, 0.062, 0.012, 0.09, DARK, 0, -0.039, -0.005, { edge: null });

    // Abzugsbügel (echter Rahmen aus drei Teilen) + Abzug
    box(g, 0.022, 0.008, 0.088, DARK, 0, -0.058, 0.008);
    box(g, 0.02, 0.04, 0.01, DARK, 0, -0.038, -0.036);
    box(g, 0.018, 0.032, 0.01, DARK, 0, -0.043, 0.055);
    box(g, 0.011, 0.03, 0.009, MID, 0, -0.034, 0.006, { edge: null });

    // Pistolengriff mit Fingerrillen und Bodenplatte
    box(g, 0.052, 0.125, 0.072, BODY, 0, -0.082, 0.107, { rx: 0.28 });
    row(4, (i) => box(g, 0.054, 0.006, 0.062, DARK, 0, -0.05 - i * 0.026, 0.09 + i * 0.007, { rx: 0.28, edge: null }));
    box(g, 0.054, 0.014, 0.076, DARK, 0, -0.147, 0.131, { rx: 0.28 });

    // Magazinauslöser (rechts) + Bolt Catch (links) + Sicherungshebel (links)
    box(g, 0.012, 0.018, 0.026, MID, 0.037, 0.002, 0.014);
    box(g, 0.008, 0.022, 0.048, MID, -0.037, 0.03, 0.045);
    box(g, 0.012, 0.012, 0.013, DARK, -0.042, 0.031, 0.064);
    cyl(g, 0.011, 0.006, DARK, -0.038, 0.052, 0.088, 'x', { seg: 10 });
    box(g, 0.006, 0.015, 0.058, MID, -0.041, 0.046, 0.06);
    // Takedown-Pins auf beiden Seiten
    for (const sx of [1, -1]) {
        screw(g, sx * 0.0365, 0.031, 0.09, 'x', { r: 0.006, len: 0.004, color: 0x9aa3ae, slot: 0x15171b });
        screw(g, sx * 0.0365, 0.026, -0.058, 'x', { r: 0.005, len: 0.004, color: 0x9aa3ae, slot: 0x15171b });
    }
    // QD-Riemenöse am Lower
    torus(g, 0.009, 0.0026, MID, 0.036, -0.004, 0.121, { ry: Math.PI / 2, seg: 12 });
    // Seriennummern-Plakette
    box(g, 0.02, 0.008, 0.04, STEEL, 0.036, -0.012, 0.05, { edge: null });
}

function m4Magazine(g, color, dark, mid, len, ribs, y, z, rx) {
    // STANAG-Magazin, leicht gekrümmt, mit Rippen, Sichtlöchern und Bodenplatte
    box(g, 0.05, len, 0.075, color, 0, y, z, { rx });
    for (let i = 0; i < ribs; i++) {
        const t = i / Math.max(1, ribs - 1);
        box(g, 0.052, 0.005, 0.077, dark, 0, y + len * 0.5 - 0.024 - t * (len - 0.048), z, { rx, edge: null });
    }
    box(g, 0.053, 0.012, 0.08, mid, 0, y - len * 0.5 - 0.004, z + 0.008, { rx });
    box(g, 0.008, len * 0.86, 0.012, mid, 0, y, z - 0.038, { rx, edge: null });
    row(4, (i) => box(g, 0.004, 0.008, 0.006, dark, 0.026, y + len * 0.32 - i * len * 0.2, z + 0.02, { rx, edge: null }));
    // Magazinboden-Sperre
    box(g, 0.02, 0.01, 0.02, dark, 0, y - len * 0.5 - 0.012, z + 0.028, { edge: null });
}

function m4Stock(g, BODY, DARK, MID) {
    // Receiver-Endplatte, Castle Nut und Pufferrohr (das Rohr bleibt zwischen Kragen
    // und Verschluss sichtbar, wie beim ausgefahrenen CAR-15-Schaft).
    box(g, 0.052, 0.055, 0.026, DARK, 0, 0.06, 0.133);
    cyl(g, 0.019, 0.022, MID, 0, 0.064, 0.152, 'z', { seg: 14 });
    torus(g, 0.0155, 0.004, DARK, 0, 0.064, 0.166, { seg: 14 });
    cyl(g, 0.0165, 0.20, MID, 0, 0.064, 0.245, 'z', { seg: 14 });
    // Schaft: der Körper ist ein echtes Seitenprofil (Keil mit fast waagerechtem Rücken und
    // nach hinten abfallender Unterseite), darüber Wangenauflage und Kragen, hinten die Kappe.
    prism(g, [
        [-0.298, 0.017], [-0.298, 0.079], [-0.420, 0.085], [-0.492, 0.086],
        [-0.492, -0.026], [-0.468, -0.030], [-0.414, -0.014], [-0.332, 0.004]
    ], 0.054, BODY, 0, 0, 0, { bevel: 0.0016 });
    box(g, 0.056, 0.070, 0.028, BODY, 0, 0.050, 0.300);
    box(g, 0.046, 0.012, 0.158, MID, 0, 0.089, 0.400, { edge: null });
    box(g, 0.058, 0.120, 0.016, DARK, 0, 0.030, 0.492, { rx: 0.02 });
    // Riemenschlitze beidseitig, QD-Öse, Verstellhebel unter dem Kragen
    for (const sx of [1, -1]) box(g, 0.004, 0.016, 0.050, DARK, sx * 0.0255, -0.004, 0.438, { edge: null });
    torus(g, 0.009, 0.0026, MID, -0.028, 0.040, 0.452, { ry: Math.PI / 2, seg: 12 });
    box(g, 0.026, 0.016, 0.052, MID, 0, 0.022, 0.322);
    box(g, 0.012, 0.022, 0.030, DARK, 0, 0.012, 0.312, { edge: null });
    row(4, (i) => box(g, 0.004, 0.004, 0.008, DARK, 0.018, 0.064, 0.205 + i * 0.033, { edge: null }));
}

function m4Controls(g, DARK, MID) {
    // Ladegriff, Auswurffenster, Forward Assist, Staubschutzdeckel-Pin
    box(g, 0.044, 0.016, 0.022, DARK, 0, 0.077, 0.13);
    box(g, 0.014, 0.008, 0.014, MID, 0, 0.084, 0.145);
    box(g, 0.003, 0.03, 0.075, 0x0b0c0e, 0.037, 0.06, -0.02, { edge: null });
    box(g, 0.006, 0.006, 0.082, MID, 0.0375, 0.078, -0.02, { edge: null });   // obere Fensterkante
    box(g, 0.006, 0.006, 0.082, MID, 0.0375, 0.042, -0.02, { edge: null });   // untere Fensterkante
    box(g, 0.004, 0.018, 0.07, MID, 0.037, 0.032, -0.02, { edge: null });     // geöffnete Klappe
    cyl(g, 0.008, 0.018, MID, 0.034, 0.075, 0.095, 'x', { seg: 10 });         // Forward Assist
    cyl(g, 0.01, 0.006, DARK, 0.044, 0.075, 0.095, 'x', { seg: 8 });
    row(5, (i) => box(g, 0.002, 0.006, 0.006, DARK, 0.0372, 0.077, -0.05 + i * 0.015, { edge: null }));
}

// ---------- AK-47 ----------
export function buildAK47Model(g) {
    const STEEL = 0x3a3d42, DARK = 0x16171b, MID = 0x4f545b, RIVET = 0x7d848e;
    const WOOD = 0x6b3d1f, WOOD_L = 0x8a5229, WOOD_D = 0x43230f, AMBER = 0xffa53a;

    // Gestempeltes Gehäuse, vorderer/hinterer Träger, Staubschutzdeckel
    box(g, 0.084, 0.105, 0.36, STEEL, 0, 0.025, -0.03);
    box(g, 0.078, 0.052, 0.30, DARK, 0, -0.02, -0.01, { edge: null });
    box(g, 0.086, 0.065, 0.052, MID, 0, 0.03, -0.215);
    box(g, 0.082, 0.075, 0.038, DARK, 0, 0.028, 0.158);
    box(g, 0.074, 0.03, 0.35, MID, 0, 0.09, -0.03);
    box(g, 0.076, 0.012, 0.02, DARK, 0, 0.104, -0.198);
    box(g, 0.052, 0.016, 0.024, DARK, 0, 0.104, 0.15);
    row(5, (i) => box(g, 0.076, 0.006, 0.026, DARK, 0, 0.108, -0.17 + i * 0.055, { edge: null }));
    // Deckel-Verriegelung hinten
    box(g, 0.018, 0.014, 0.03, MID, 0, 0.095, 0.168);

    // Nieten am gestempelten Gehäuse (beide Seiten)
    for (const sx of [1, -1]) {
        screw(g, sx * 0.0435, 0.066, 0.12, 'x', { r: 0.0045, len: 0.006, color: RIVET, slot: 0x1a1b1f });
        screw(g, sx * 0.0435, 0.045, -0.08, 'x', { r: 0.0045, len: 0.006, color: RIVET, slot: 0x1a1b1f });
        screw(g, sx * 0.0435, 0.005, -0.16, 'x', { r: 0.0045, len: 0.006, color: RIVET, slot: 0x1a1b1f });
        screw(g, sx * 0.0435, 0.0, 0.06, 'x', { r: 0.0045, len: 0.006, color: RIVET, slot: 0x1a1b1f });
    }

    // Sicherungshebel (rechts) mit Drehpunkt und Griffnase
    box(g, 0.007, 0.022, 0.17, MID, 0.046, 0.055, 0.015);
    box(g, 0.007, 0.05, 0.028, MID, 0.046, 0.024, 0.09);
    cyl(g, 0.012, 0.009, DARK, 0.05, 0.06, 0.102, 'x', { seg: 10 });
    box(g, 0.006, 0.008, 0.03, MID, 0.046, 0.074, -0.045);
    // Spannhebel (rechts) mit Kugelgriff
    box(g, 0.013, 0.012, 0.07, MID, 0.05, 0.072, 0.118);
    sphere(g, 0.0085, MID, 0.057, 0.072, 0.153, { seg: 10 });
    // Auswurffenster (rechts)
    box(g, 0.004, 0.03, 0.078, 0x0c0d0f, 0.0435, 0.058, -0.02, { edge: null });
    box(g, 0.006, 0.006, 0.084, STEEL, 0.0435, 0.076, -0.02, { edge: null });
    box(g, 0.012, 0.006, 0.088, MID, 0.04, 0.041, -0.02, { edge: null });

    // Kimme auf Kimmenblock (verstellbar, mit Gradmarken)
    box(g, 0.056, 0.018, 0.05, DARK, 0, 0.117, -0.196);
    box(g, 0.05, 0.008, 0.065, DARK, 0, 0.129, -0.181);
    box(g, 0.01, 0.016, 0.02, MID, 0.023, 0.136, -0.19);
    box(g, 0.01, 0.016, 0.02, MID, -0.023, 0.136, -0.19);
    row(4, (i) => box(g, 0.046, 0.003, 0.004, STEEL, 0, 0.133, -0.204 + i * 0.012, { edge: null }));
    box(g, 0.014, 0.006, 0.012, DARK, 0, 0.137, -0.152, { edge: null });
    screw(g, 0.03, 0.117, -0.196, 'x', { r: 0.005, len: 0.005, color: RIVET, slot: 0x15171b });

    // Kornträger mit Schutzohren, Korn und Leuchtpunkt
    box(g, 0.03, 0.04, 0.036, MID, 0, 0.058, -0.6);
    box(g, 0.026, 0.062, 0.032, DARK, 0, 0.104, -0.6);
    box(g, 0.007, 0.05, 0.03, DARK, 0.015, 0.144, -0.6, { edge: null });
    box(g, 0.007, 0.05, 0.03, DARK, -0.015, 0.144, -0.6, { edge: null });
    box(g, 0.006, 0.03, 0.007, MID, 0, 0.142, -0.6, { edge: null });
    neon(g, 0.008, 0.008, 0.006, AMBER, 0, 0.148, -0.606);
    box(g, 0.036, 0.02, 0.02, MID, 0, 0.04, -0.6);
    box(g, 0.012, 0.018, 0.026, DARK, 0, 0.03, -0.632);            // Bajonettwarze

    // Gasblock, Gasrohr, Gasrohrkappe
    box(g, 0.032, 0.062, 0.056, MID, 0, 0.085, -0.468);
    box(g, 0.024, 0.018, 0.08, DARK, 0, 0.114, -0.44, { edge: null });
    cyl(g, 0.008, 0.2, MID, 0, 0.107, -0.39, 'z', { seg: 12 });
    box(g, 0.022, 0.022, 0.022, DARK, 0, 0.107, -0.292);
    box(g, 0.036, 0.012, 0.016, MID, 0, 0.083, -0.5, { edge: null });
    torus(g, 0.012, 0.003, MID, -0.031, 0.068, -0.468, { ry: Math.PI / 2, seg: 12 }); // vordere Riemenöse

    // Handschutz unten (Holz) + obere Abdeckung + Retainer
    box(g, 0.072, 0.07, 0.21, WOOD, 0, 0.025, -0.34);
    box(g, 0.06, 0.02, 0.15, WOOD_L, 0, -0.008, -0.345);
    box(g, 0.074, 0.078, 0.026, MID, 0, 0.025, -0.235);
    box(g, 0.072, 0.06, 0.022, MID, 0, 0.02, -0.452);
    box(g, 0.05, 0.038, 0.16, WOOD_L, 0, 0.086, -0.345);
    row(3, (i) => box(g, 0.004, 0.006, 0.15, WOOD_D, 0.0365, 0.012 + i * 0.017, -0.34, { edge: null }));
    row(3, (i) => box(g, 0.004, 0.006, 0.15, WOOD_D, -0.0365, 0.012 + i * 0.017, -0.34, { edge: null }));
    box(g, 0.048, 0.004, 0.13, WOOD_D, 0, 0.092, -0.34, { edge: null });
    // Handschutz-Retainer-Hebel
    box(g, 0.012, 0.026, 0.012, MID, 0.04, 0.012, -0.238);

    // Lauf, Laufringe, Mündungsmutter mit Schrägschlitz
    cyl(g, 0.014, 0.3, DARK, 0, 0.052, -0.53, 'z', { seg: 16 });
    cyl(g, 0.019, 0.026, MID, 0, 0.052, -0.462, 'z', { seg: 16 });
    cyl(g, 0.02, 0.05, MID, 0, 0.052, -0.68, 'z', { r2: 0.018, seg: 16 });
    box(g, 0.02, 0.028, 0.03, DARK, 0.011, 0.052, -0.673, { ry: 0.22, edge: null });
    box(g, 0.026, 0.032, 0.006, DARK, 0, 0.052, -0.704, { edge: null });
    // Putzstock unter dem Lauf
    cyl(g, 0.0045, 0.24, RIVET, 0, 0.027, -0.585, 'z', { seg: 8 });
    box(g, 0.01, 0.01, 0.01, DARK, 0, 0.027, -0.7, { edge: null });

    // Magazin (vier Segmente für die starke Krümmung), Rippen, Bodenplatte
    for (let i = 0; i < 4; i++) {
        const rx = -0.08 - i * 0.1;
        const y = -0.045 - i * 0.044;
        const z = -0.055 - i * 0.031;
        box(g, 0.05, 0.066, 0.08, DARK, 0, y, z, { rx });
        box(g, 0.052, 0.005, 0.076, MID, 0, y + 0.022, z, { rx, edge: null });
        box(g, 0.012, 0.05, 0.01, MID, 0, y, z - 0.041, { rx, edge: null });
    }
    box(g, 0.054, 0.012, 0.082, MID, 0, -0.213, -0.174, { rx: -0.42 });
    box(g, 0.024, 0.012, 0.03, DARK, 0, -0.205, -0.128, { rx: -0.42, edge: null });
    // Magazinhalter hinter dem Schacht
    box(g, 0.022, 0.032, 0.012, MID, 0, -0.012, 0.022);
    box(g, 0.014, 0.01, 0.026, DARK, 0, -0.03, 0.03, { edge: null });

    // Abzugsbügel, Abzug, Magazinauslöser
    box(g, 0.022, 0.01, 0.095, DARK, 0, -0.058, 0.006);
    box(g, 0.02, 0.042, 0.012, DARK, 0, -0.036, -0.052);
    box(g, 0.018, 0.034, 0.012, DARK, 0, -0.042, 0.056);
    markAccent(box(g, 0.011, 0.032, 0.01, AMBER, 0, -0.034, -0.006, { edge: null }), AMBER);

    // Holz-Pistolengriff mit Rillen und Kappe
    box(g, 0.052, 0.155, 0.072, WOOD, 0, -0.08, 0.102, { rx: 0.28 });
    row(4, (i) => box(g, 0.054, 0.005, 0.068, WOOD_D, 0, -0.048 - i * 0.027, 0.078 + i * 0.008, { rx: 0.28, edge: null }));
    box(g, 0.056, 0.018, 0.078, DARK, 0, -0.157, 0.13, { rx: 0.28 });
    box(g, 0.046, 0.012, 0.05, WOOD_L, 0, -0.14, 0.126, { rx: 0.28, edge: null });

    // Holzschaft mit Wangenauflage, Schaftkappe und Maserung
    box(g, 0.056, 0.062, 0.09, WOOD, 0, 0.028, 0.148, { rx: -0.16 });
    box(g, 0.058, 0.105, 0.27, WOOD, 0, 0.005, 0.247, { rx: -0.06 });
    box(g, 0.046, 0.035, 0.18, WOOD_L, 0, 0.075, 0.223, { rx: -0.03 });
    box(g, 0.062, 0.14, 0.035, DARK, 0, 0.005, 0.392);
    box(g, 0.05, 0.11, 0.01, WOOD_D, 0, 0.005, 0.374, { edge: null });
    row(4, (i) => box(g, 0.004, 0.005, 0.2, WOOD_D, 0.0315, 0.035 + i * 0.018, 0.247, { rx: -0.06, edge: null }));
    row(4, (i) => box(g, 0.004, 0.005, 0.2, WOOD_D, -0.0315, 0.035 + i * 0.018, 0.247, { rx: -0.06, edge: null }));
    box(g, 0.05, 0.004, 0.15, WOOD_D, 0, 0.083, 0.223, { rx: -0.03, edge: null });
    screw(g, 0.026, 0.005, 0.414, 'z', { r: 0.007, len: 0.006, color: RIVET, slot: 0x15171b });
    screw(g, -0.026, 0.005, 0.414, 'z', { r: 0.007, len: 0.006, color: RIVET, slot: 0x15171b });
    torus(g, 0.012, 0.003, MID, -0.03, -0.035, 0.36, { ry: Math.PI / 2, seg: 12 }); // hintere Riemenöse

    return [0, 0.052, -0.705];
}

// ---------- M4A4 ----------
export function buildM4A4Model(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e, RAIL = 0x565f6b;

    // Upper/Lower Receiver mit Rail und Tragebügel
    box(g, 0.072, 0.06, 0.27, BODY, 0, 0.06, -0.02);
    box(g, 0.074, 0.014, 0.28, MID, 0, 0.092, -0.02);
    rail(g, 0.05, 0.2, MID, 0, 0.1, -0.045, { teeth: 7, ridge: DARK, h: 0.008 });
    // Tragebügel: zwei hohe Pfosten + Holm ergeben ein echtes, hohes Loch über der Rail.
    box(g, 0.018, 0.062, 0.022, DARK, 0, 0.118, 0.095);
    box(g, 0.018, 0.062, 0.022, DARK, 0, 0.118, -0.115);
    box(g, 0.018, 0.018, 0.235, DARK, 0, 0.140, -0.01);
    box(g, 0.026, 0.020, 0.030, DARK, 0, 0.145, 0.083);
    torus(g, 0.008, 0.002, 0x0d0e10, 0, 0.147, 0.083, { seg: 12 });
    row(4, (i) => box(g, 0.02, 0.004, 0.012, MID, 0, 0.151, -0.06 + i * 0.018, { edge: null }));
    box(g, 0.02, 0.012, 0.02, MID, 0, 0.098, -0.115);
    // Kimme hinten am Tragebügel
    box(g, 0.04, 0.012, 0.018, DARK, 0, 0.152, 0.105);
    box(g, 0.012, 0.008, 0.01, MID, 0.014, 0.160, 0.105, { edge: null });
    box(g, 0.012, 0.008, 0.01, MID, -0.014, 0.160, 0.105, { edge: null });

    // Quad-Rail-Handschutz mit Schienenabdeckungen
    box(g, 0.082, 0.082, 0.26, RAIL, 0, 0.05, -0.31);
    rail(g, 0.062, 0.25, RAIL, 0, 0.096, -0.31, { teeth: 10, ridge: DARK, h: 0.01 });
    box(g, 0.056, 0.01, 0.25, DARK, 0, 0.006, -0.31, { edge: null });
    row(9, (i) => box(g, 0.05, 0.007, 0.014, DARK, 0, 0.001, -0.42 + i * 0.027, { edge: null }));
    for (const sx of [1, -1]) {
        box(g, 0.006, 0.05, 0.24, RAIL, sx * 0.045, 0.05, -0.31, { edge: null });
        row(8, (i) => box(g, 0.008, 0.05, 0.012, DARK, sx * 0.047, 0.05, -0.42 + i * 0.031, { edge: null }));
        box(g, 0.012, 0.03, 0.06, DARK, sx * 0.047, 0.028, -0.36, { edge: null }); // Rail Cover
    }
    box(g, 0.07, 0.02, 0.04, MID, 0, 0.05, -0.18);                    // Delta-Ring-Aufnahme
    torus(g, 0.042, 0.007, MID, 0, 0.05, -0.178, { seg: 20 });
    cyl(g, 0.03, 0.045, STEEL, 0, 0.05, -0.202, 'z', { seg: 16 });    // Barrel Nut

    // Lauf, Gasblock, Gasrohr, Kornturm
    cyl(g, 0.013, 0.3, STEEL, 0, 0.05, -0.54, 'z', { seg: 16 });
    box(g, 0.034, 0.045, 0.04, BODY, 0, 0.05, -0.435);
    box(g, 0.022, 0.015, 0.045, DARK, 0, 0.022, -0.435, { edge: null });
    cyl(g, 0.006, 0.16, MID, 0, 0.078, -0.355, 'z', { seg: 8 });
    box(g, 0.03, 0.05, 0.035, DARK, 0, 0.076, -0.435);
    box(g, 0.007, 0.045, 0.03, DARK, 0.016, 0.108, -0.435, { edge: null });
    box(g, 0.007, 0.045, 0.03, DARK, -0.016, 0.108, -0.435, { edge: null });
    box(g, 0.006, 0.026, 0.006, MID, 0, 0.108, -0.435, { edge: null });
    neon(g, 0.006, 0.006, 0.006, 0x9bdcff, 0, 0.113, -0.438);
    box(g, 0.012, 0.016, 0.028, DARK, 0, 0.026, -0.465);              // Bajonettlug
    // Birdcage-Mündungsfeuerdämpfer mit Längsschlitzen
    cyl(g, 0.019, 0.075, DARK, 0, 0.05, -0.7275, 'z', { seg: 16 });
    cyl(g, 0.021, 0.01, MID, 0, 0.05, -0.76, 'z', { seg: 16 });
    box(g, 0.012, 0.007, 0.05, MID, 0, 0.062, -0.73, { edge: null });
    box(g, 0.012, 0.007, 0.05, MID, 0, 0.038, -0.73, { edge: null });
    box(g, 0.007, 0.012, 0.05, MID, 0.014, 0.05, -0.73, { edge: null });
    box(g, 0.007, 0.012, 0.05, MID, -0.014, 0.05, -0.73, { edge: null });
    row(3, (i) => torus(g, 0.019, 0.002, MID, 0, 0.05, -0.705 - i * 0.014, { seg: 14 }));

    m4Lower(g, BODY, DARK, MID, STEEL);
    m4Magazine(g, MID, DARK, STEEL, 0.15, 5, -0.095, 0.0, 0.06);
    m4Stock(g, BODY, DARK, MID);
    m4Controls(g, DARK, MID);
    // Ladegriff-Arretierung + Pufferrohr-Endkappe
    box(g, 0.01, 0.012, 0.018, MID, 0.023, 0.071, 0.135);
    cyl(g, 0.02, 0.012, DARK, 0, 0.064, 0.347, 'z', { seg: 14 });

    return [0, 0.05, -0.765];
}

// ---------- M4A1-S ----------
export function buildM4A1SModel(g) {
    const BODY = 0x3f454e, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x8a94a1, SUPP = 0x1b1e23, LENS = 0x9bdcff;

    // Flaches Upper mit durchgehender Top-Rail (kein Tragebügel)
    box(g, 0.072, 0.062, 0.28, BODY, 0, 0.06, -0.015);
    box(g, 0.076, 0.012, 0.3, MID, 0, 0.094, -0.015);
    rail(g, 0.05, 0.37, MID, 0, 0.104, -0.03, { teeth: 14, ridge: DARK, h: 0.008 });
    // Klappbares Heckvisier
    box(g, 0.026, 0.012, 0.04, DARK, 0, 0.116, 0.085);
    box(g, 0.008, 0.045, 0.024, DARK, 0.014, 0.138, 0.085, { edge: null });
    box(g, 0.008, 0.045, 0.024, DARK, -0.014, 0.138, 0.085, { edge: null });
    box(g, 0.04, 0.008, 0.024, DARK, 0, 0.16, 0.085);
    torus(g, 0.007, 0.0018, 0x0d0e10, 0, 0.145, 0.085, { seg: 12 });
    box(g, 0.018, 0.008, 0.012, MID, 0, 0.128, 0.065, { edge: null });

    // Runder Handschutz mit Lüftungslöchern und kurzem Top-Rail
    cyl(g, 0.036, 0.27, BODY, 0, 0.055, -0.31, 'z', { seg: 20 });
    box(g, 0.05, 0.01, 0.16, MID, 0, 0.094, -0.33, { edge: null });
    rail(g, 0.04, 0.14, MID, 0, 0.101, -0.33, { teeth: 5, ridge: DARK, h: 0.007 });
    for (let i = 0; i < 5; i++) {
        for (const sx of [1, -1]) {
            box(g, 0.004, 0.014, 0.026, DARK, sx * 0.034, 0.063, -0.26 - i * 0.04, { edge: null });
            box(g, 0.004, 0.014, 0.026, DARK, sx * 0.03, 0.032, -0.26 - i * 0.04, { edge: null });
        }
    }
    row(4, (i) => box(g, 0.04, 0.006, 0.012, DARK, 0, 0.093, -0.27 - i * 0.035, { edge: null }));
    torus(g, 0.042, 0.007, MID, 0, 0.055, -0.177, { seg: 20 });
    cyl(g, 0.03, 0.04, STEEL, 0, 0.055, -0.2, 'z', { seg: 16 });

    // Vorderes Klappvisier auf kurzem Rail
    box(g, 0.026, 0.012, 0.035, DARK, 0, 0.113, -0.405);
    box(g, 0.007, 0.04, 0.022, DARK, 0.013, 0.14, -0.405, { edge: null });
    box(g, 0.007, 0.04, 0.022, DARK, -0.013, 0.14, -0.405, { edge: null });
    box(g, 0.006, 0.024, 0.006, MID, 0, 0.142, -0.405, { edge: null });
    neon(g, 0.006, 0.006, 0.006, LENS, 0, 0.151, -0.408);

    // Lauf + langer Schalldämpfer mit Riffelringen und Endkappe
    cyl(g, 0.014, 0.18, STEEL, 0, 0.055, -0.53, 'z', { seg: 16 });
    cyl(g, 0.027, 0.28, SUPP, 0, 0.055, -0.665, 'z', { seg: 20 });
    row(5, (i) => torus(g, 0.027, 0.0026, MID, 0, 0.055, -0.555 - i * 0.048, { seg: 20 }));
    cyl(g, 0.028, 0.03, DARK, 0, 0.055, -0.812, 'z', { seg: 20 });
    cyl(g, 0.021, 0.008, 0x101216, 0, 0.055, -0.826, 'z', { seg: 18 });
    box(g, 0.012, 0.008, 0.03, MID, 0, 0.085, -0.71, { edge: null });

    m4Lower(g, BODY, DARK, MID, STEEL);
    m4Magazine(g, MID, DARK, STEEL, 0.112, 4, -0.078, 0.0, 0.04);
    m4Stock(g, BODY, DARK, MID);
    m4Controls(g, DARK, MID);
    // Staubschutzdeckel geschlossen (typisch M4A1-S) + Forward-Assist-Kappe
    box(g, 0.003, 0.034, 0.08, MID, 0.0375, 0.06, -0.02, { edge: null });
    row(4, (i) => box(g, 0.002, 0.004, 0.07, DARK, 0.039, 0.046 + i * 0.009, -0.02, { edge: null }));

    return [0, 0.055, -0.83];
}

// ---------- Galil AR ----------
export function buildGalilModel(g) {
    const BODY = 0x23262a, DARK = 0x1c1f24, MID = 0x616a76, STEEL = 0x87919e, POLY = 0x3b3f47, AMBER = 0xffa53a;

    // Gefrästes Gehäuse + Staubdeckel + vorderer/hinterer Träger
    box(g, 0.078, 0.1, 0.34, BODY, 0, 0.02, -0.01);
    box(g, 0.074, 0.052, 0.3, DARK, 0, -0.025, 0.0, { edge: null });
    box(g, 0.08, 0.06, 0.05, MID, 0, 0.025, -0.2);
    box(g, 0.076, 0.07, 0.036, DARK, 0, 0.024, 0.158);
    box(g, 0.07, 0.028, 0.3, MID, 0, 0.086, -0.01);
    row(5, (i) => box(g, 0.072, 0.006, 0.022, DARK, 0, 0.104, -0.14 + i * 0.055, { edge: null }));
    for (const sx of [1, -1]) {
        screw(g, sx * 0.041, 0.06, 0.11, 'x', { r: 0.0045, len: 0.006, color: 0x7d848e, slot: 0x15171b });
        screw(g, sx * 0.041, 0.0, 0.06, 'x', { r: 0.0045, len: 0.006, color: 0x7d848e, slot: 0x15171b });
        screw(g, sx * 0.041, 0.045, -0.12, 'x', { r: 0.0045, len: 0.006, color: 0x7d848e, slot: 0x15171b });
    }

    // Ladehebel rechts, Sicherungen beidseitig
    box(g, 0.014, 0.014, 0.05, MID, 0.046, 0.07, 0.11);
    sphere(g, 0.009, MID, 0.053, 0.07, 0.142, { seg: 10 });
    box(g, 0.006, 0.02, 0.11, MID, 0.043, 0.055, 0.05);
    box(g, 0.006, 0.04, 0.024, MID, 0.043, 0.028, 0.1);
    cyl(g, 0.012, 0.008, DARK, 0.047, 0.058, 0.108, 'x', { seg: 10 });
    box(g, 0.006, 0.018, 0.04, MID, -0.043, 0.05, 0.065);
    // Auswurffenster
    box(g, 0.004, 0.032, 0.08, 0x0b0c0e, 0.0395, 0.052, -0.02, { edge: null });
    box(g, 0.006, 0.006, 0.086, STEEL, 0.0395, 0.07, -0.02, { edge: null });

    // Kimme mit Schutzbügeln + Kornträger mit Ohren
    box(g, 0.05, 0.016, 0.04, DARK, 0, 0.112, -0.15);
    box(g, 0.04, 0.02, 0.012, MID, 0, 0.122, -0.15);
    box(g, 0.008, 0.03, 0.02, DARK, 0.02, 0.132, -0.15, { edge: null });
    box(g, 0.008, 0.03, 0.02, DARK, -0.02, 0.132, -0.15, { edge: null });
    box(g, 0.03, 0.04, 0.032, MID, 0, 0.055, -0.585);
    box(g, 0.026, 0.058, 0.03, DARK, 0, 0.098, -0.585);
    box(g, 0.007, 0.045, 0.028, DARK, 0.015, 0.135, -0.585, { edge: null });
    box(g, 0.007, 0.045, 0.028, DARK, -0.015, 0.135, -0.585, { edge: null });
    box(g, 0.006, 0.026, 0.006, MID, 0, 0.135, -0.585, { edge: null });
    neon(g, 0.008, 0.008, 0.006, AMBER, 0, 0.141, -0.59);
    box(g, 0.014, 0.016, 0.024, DARK, 0, 0.028, -0.61);

    // Gasblock + Gasrohr + Handschutz mit Lüftungsschlitzen und Klapp-Zweibein
    box(g, 0.032, 0.06, 0.05, MID, 0, 0.082, -0.46);
    cyl(g, 0.008, 0.18, MID, 0, 0.103, -0.38, 'z', { seg: 10 });
    box(g, 0.072, 0.076, 0.22, POLY, 0, 0.018, -0.305);
    box(g, 0.078, 0.078, 0.024, MID, 0, 0.018, -0.2);
    box(g, 0.07, 0.058, 0.022, MID, 0, 0.018, -0.413);
    for (let i = 0; i < 4; i++) {
        for (const sx of [1, -1]) {
            box(g, 0.004, 0.012, 0.03, DARK, sx * 0.037, 0.038, -0.24 - i * 0.042, { edge: null });
            box(g, 0.004, 0.012, 0.03, DARK, sx * 0.037, 0.008, -0.24 - i * 0.042, { edge: null });
        }
    }
    box(g, 0.06, 0.01, 0.17, MID, 0, 0.06, -0.31, { edge: null });
    // eingeklapptes Zweibein unter dem Handschutz
    for (const sx of [1, -1]) {
        box(g, 0.008, 0.008, 0.17, DARK, sx * 0.024, -0.028, -0.33, { rx: 0.12, edge: null });
        box(g, 0.012, 0.012, 0.02, MID, sx * 0.024, -0.04, -0.415, { edge: null });
    }
    box(g, 0.04, 0.012, 0.03, DARK, 0, -0.03, -0.245, { edge: null });

    // Tragebügel über dem Gehäuse
    box(g, 0.012, 0.035, 0.02, MID, 0.026, 0.13, -0.06, { edge: null });
    box(g, 0.012, 0.035, 0.02, MID, -0.026, 0.13, -0.06, { edge: null });
    box(g, 0.014, 0.014, 0.18, MID, 0, 0.15, -0.06);
    row(5, (i) => box(g, 0.016, 0.016, 0.012, DARK, 0, 0.152, -0.12 + i * 0.03, { edge: null }));

    // Lauf + Mündungsfeuerdämpfer mit Schlitzen
    cyl(g, 0.014, 0.26, STEEL, 0, 0.052, -0.56, 'z', { seg: 16 });
    cyl(g, 0.02, 0.06, DARK, 0, 0.052, -0.695, 'z', { seg: 16 });
    row(3, (i) => box(g, 0.028, 0.006, 0.028, MID, 0, 0.062, -0.682 - i * 0.01, { edge: null }));
    box(g, 0.026, 0.03, 0.006, DARK, 0, 0.052, -0.722, { edge: null });

    // Gebogenes 35-Schuss-Magazin (vier Segmente) mit Rippen
    for (let i = 0; i < 4; i++) {
        const rx = 0.02 + i * 0.09;
        const y = -0.05 - i * 0.042;
        const z = -0.045 - i * 0.024;
        box(g, 0.05, 0.066, 0.08, DARK, 0, y, z, { rx });
        box(g, 0.052, 0.005, 0.076, MID, 0, y + 0.02, z, { rx, edge: null });
    }
    box(g, 0.054, 0.012, 0.082, MID, 0, -0.207, -0.135, { rx: 0.3 });
    box(g, 0.014, 0.04, 0.01, MID, 0, -0.16, -0.088, { edge: null });

    // Abzugsbügel, Abzug, Griff
    box(g, 0.022, 0.01, 0.09, DARK, 0, -0.055, 0.01);
    box(g, 0.02, 0.038, 0.012, DARK, 0, -0.034, -0.045);
    box(g, 0.018, 0.03, 0.012, DARK, 0, -0.04, 0.058);
    box(g, 0.011, 0.03, 0.01, MID, 0, -0.032, 0.004, { edge: null });
    box(g, 0.052, 0.135, 0.07, POLY, 0, -0.08, 0.095, { rx: 0.3 });
    row(3, (i) => box(g, 0.054, 0.006, 0.062, DARK, 0, -0.045 - i * 0.028, 0.077 + i * 0.008, { rx: 0.3, edge: null }));
    box(g, 0.054, 0.014, 0.076, DARK, 0, -0.15, 0.118, { rx: 0.3 });

    // Seitliche Klappschulterstütze (Rohrrahmen) mit Gelenk und Schaftplatte
    box(g, 0.03, 0.06, 0.04, MID, 0, 0.03, 0.16);
    cyl(g, 0.012, 0.03, DARK, 0.03, 0.03, 0.16, 'x', { seg: 10 });
    box(g, 0.012, 0.012, 0.25, MID, 0.03, 0.062, 0.29, { edge: null });
    box(g, 0.012, 0.012, 0.25, MID, -0.03, 0.062, 0.29, { edge: null });
    box(g, 0.012, 0.012, 0.18, MID, 0.03, -0.015, 0.26, { edge: null });
    box(g, 0.012, 0.012, 0.18, MID, -0.03, -0.015, 0.26, { edge: null });
    box(g, 0.062, 0.12, 0.022, DARK, 0, 0.025, 0.405);
    box(g, 0.05, 0.02, 0.06, MID, 0, 0.075, 0.36);
    box(g, 0.02, 0.03, 0.03, MID, 0.045, 0.045, 0.16);
    torus(g, 0.012, 0.003, MID, -0.03, -0.035, 0.36, { ry: Math.PI / 2, seg: 12 });

    return [0, 0.055, -0.725];
}

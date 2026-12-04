// knife.js — die sechs Messer-Viewmodels (Kampfmesser, Bajonett, Karambit, Butterfly, Dolch, Machete).
// Koordinaten wie bei den Schusswaffen: -z zeigt nach vorn (Klingenspitze), +y ist oben, +x die rechte Seite.
// Der Griff liegt um z = 0, die Klinge beginnt am Handschutz bei z ≈ -0.09.
// Jeder Builder gibt die Treffer-/Mündungsposition zurück, die WEAPON_CONFIGS für das Messer nutzt.
import { box, cyl, torus, sphere, row, neon, markAccent, screw, prism, mat, shadeGeometry } from '../gunparts.js';

// Klingen sind echte Profile (THREE.Shape -> ExtrudeGeometry) statt Boxen: so gibt es Krümmung,
// Bauch, Spitzen und Aussparungen. Profil-Koordinaten: x = Länge nach vorn, y = oben. Mit
// ry = +PI/2 wird x zu -z (nach vorn), die Dicke läuft entlang x.
function extrudeShape(g, shape, depth, color, x, y, z, { ry = Math.PI / 2, rx = 0, rz = 0, bevel = 0.0012, edge = 0xdde3ee, accent = false } = {}) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 1, curveSegments: 20 });
    geo.translate(0, 0, -depth / 2);
    shadeGeometry(geo); // mat() nutzt vertexColors — ohne color-Attribut wären die Klingen schwarz
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), new THREE.LineBasicMaterial({ color: edge })));
    g.add(m);
    return accent ? markAccent(m, color) : m;
}
// Punkt und Tangente auf einer kubischen Bézierkurve (für Zähne/Kerben entlang einer Klingenkante).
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

// Schleiffase entlang einer gekrümmten Schneide: ein schmales Band, das der Klingenkontur folgt und
// minimal dicker als die Klinge ist. So entsteht auf beiden Flächen eine helle Schneidenlinie.
// curve = [P0, P1, P2, P3] der Bézierkurve, ref = Punkt innerhalb der Klinge (Richtung des Versatzes).
function edgeBand(g, curve, width, depth, color, z, { ref = [0, 0], steps = 18, bevel = 0, taper = true } = {}) {
    const [p0, p1, p2, p3] = curve;
    const outer = [], inner = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps, p = bez(p0, p1, p2, p3, t), tg = bezTan(p0, p1, p2, p3, t);
        const len = Math.hypot(tg[0], tg[1]) || 1;
        let nx = -tg[1] / len, ny = tg[0] / len;
        if ((ref[0] - p[0]) * nx + (ref[1] - p[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const k = taper ? Math.pow(Math.sin(Math.PI * (i / steps)), 0.35) : 1;
        outer.push(p);
        inner.push([p[0] + nx * width * k, p[1] + ny * width * k]);
    }
    const shape = new THREE.Shape();
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) shape.lineTo(inner[i][0], inner[i][1]);
    shape.closePath();
    return extrudeShape(g, shape, depth, color, 0, 0, z, { edge: null, bevel });
}

// Gerade Schneidenstücke (vom Handschutz bis zum Beginn der Krümmung) als dünne helle Leiste.
function edgeStraight(g, depth, color, y, zCenter, len) {
    box(g, depth * 1.07, 0.007, len, color, 0, y, zCenter, { edge: null });
}

// Breites Band entlang einer Bézierkurve (Hohlschliff/Fuller): zwischen zwei Versätzen
// in Richtung Klingeninneres. w0 = Abstand der Außenkante, w1 = Abstand der Innenkante.
function curveRibbon(g, curve, depth, color, z, { t0 = 0, t1 = 1, w0 = 0.004, w1 = 0.016, ref = [0, 0], steps = 20, bevel = 0, taper = false } = {}) {
    const [p0, p1, p2, p3] = curve;
    const outer = [], inner = [];
    for (let i = 0; i <= steps; i++) {
        const t = t0 + (t1 - t0) * i / steps;
        const p = bez(p0, p1, p2, p3, t), tg = bezTan(p0, p1, p2, p3, t);
        const len = Math.hypot(tg[0], tg[1]) || 1;
        let nx = -tg[1] / len, ny = tg[0] / len;
        if ((ref[0] - p[0]) * nx + (ref[1] - p[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const k = taper ? Math.pow(Math.sin(Math.PI * (i / steps)), 0.35) : 1;
        const w1t = w0 + (w1 - w0) * k;
        outer.push([p[0] + nx * w0, p[1] + ny * w0]);
        inner.push([p[0] + nx * w1t, p[1] + ny * w1t]);
    }
    const shape = new THREE.Shape();
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let i = 1; i < outer.length; i++) shape.lineTo(outer[i][0], outer[i][1]);
    for (let i = inner.length - 1; i >= 0; i--) shape.lineTo(inner[i][0], inner[i][1]);
    shape.closePath();
    return extrudeShape(g, shape, depth, color, 0, 0, z, { edge: null, bevel });
}

// Griff-Textur: kleine erhabene Noppen auf einer Griffschale (eine Seite pro Aufruf).
function stipple(g, sx, x, y0, z0, rowsN, colsN, dy, dz, color, rx = 0, size = 0.0032, stagger = 0) {
    row(rowsN, (r) => row(colsN, (c) =>
        box(g, size, size, size, color, sx * x, y0 - r * dy, z0 + c * dz + (r % 2) * stagger, { rx, edge: null })));
}

// ---------- Kampfmesser: Drop-Point, Cyan-Einlage ----------
function knifeCombat(g) {
    const STEEL = 0xb9c0cc, EDGE = 0xd9e0ea, DARK = 0x15151b, MID = 0x2e2e3b, CYAN = 0x00f0ff;
    const Z = -0.095;

    const s = new THREE.Shape();                                              // gerader Rücken, runder Bauch
    s.moveTo(0, 0.032); s.lineTo(0.27, 0.032);
    s.bezierCurveTo(0.34, 0.032, 0.39, 0.016, 0.415, -0.006);
    s.bezierCurveTo(0.37, -0.034, 0.30, -0.036, 0.2, -0.032);
    s.lineTo(0, -0.03); s.closePath();
    extrudeShape(g, s, 0.011, STEEL, 0, 0, Z);
    edgeBand(g, [[0.415, -0.006], [0.37, -0.034], [0.30, -0.036], [0.2, -0.032]], 0.0065, 0.0118, EDGE, Z, { ref: [0.2, 0.014] });
    edgeStraight(g, 0.011, EDGE, -0.0286, Z - 0.1, 0.196);                    // gerade Schneide bis zum Handschutz

    const f = new THREE.Shape();                                              // Hohlschliff (Neon-Einlage)
    f.moveTo(0.03, 0.012); f.bezierCurveTo(0.14, 0.014, 0.26, 0.012, 0.34, 0.0); f.bezierCurveTo(0.24, -0.012, 0.12, -0.014, 0.03, -0.012); f.closePath();
    extrudeShape(g, f, 0.0142, CYAN, 0, 0, Z, { edge: null, bevel: 0, accent: true });
    box(g, 0.0136, 0.003, 0.24, DARK, 0, 0.0205, Z - 0.16, { edge: null });   // dunkle Nut über dem Hohlschliff

    box(g, 0.016, 0.012, 0.25, MID, 0, 0.036, -0.225, { edge: null });        // Rücken
    row(9, (i) => box(g, 0.018, 0.008, 0.012, DARK, 0, 0.0405, -0.13 - i * 0.024, { edge: null })); // Rückenzähne
    box(g, 0.02, 0.01, 0.026, MID, 0, 0.04, -0.088, { rz: -0.16 });           // Daumenrampe
    row(3, (i) => box(g, 0.021, 0.004, 0.005, DARK, 0, 0.046, -0.082 - i * 0.008, { edge: null }));
    box(g, 0.012, 0.05, 0.05, DARK, 0, 0.004, -0.073, { edge: null });        // Ricasso-Blende
    box(g, 0.011, 0.016, 0.012, STEEL, 0, -0.012, -0.076, { edge: null });    // Schleifkerbe (Choil)

    box(g, 0.052, 0.032, 0.016, DARK, 0, 0.0, Z);                             // Handschutz
    box(g, 0.04, 0.012, 0.02, MID, 0, -0.024, Z, { edge: 0x4a4a5e });
    box(g, 0.04, 0.01, 0.018, MID, 0, 0.022, Z, { edge: 0x4a4a5e });
    cyl(g, 0.0045, 0.056, 0x8b939e, 0, 0.004, Z, 'x', { seg: 10 });          // Handschutz-Bolzen
    for (const sx of [1, -1]) screw(g, sx * 0.028, 0.004, Z, 'x', { r: 0.005, len: 0.004, color: 0x9aa3ae, slot: 0x15151b });

    box(g, 0.03, 0.044, 0.15, DARK, 0, -0.003, -0.005);                       // Erl
    for (const sx of [1, -1]) {
        box(g, 0.008, 0.04, 0.145, MID, sx * 0.0195, -0.003, -0.005);         // Griffschale
        box(g, 0.004, 0.03, 0.115, 0x24242e, sx * 0.0235, -0.003, -0.012, { edge: null }); // eingelegte Platte
        neon(g, 0.002, 0.006, 0.118, CYAN, sx * 0.0237, -0.016, -0.005);      // Leuchtkante an der Schale
        stipple(g, sx, 0.0255, 0.006, -0.055, 3, 4, 0.011, 0.026, 0x4a4a5e, 0, 0.003, 0.004);
        row(3, (i) => screw(g, sx * 0.0265, -0.003, -0.06 + i * 0.055, 'x', { r: 0.0042, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f }));
        box(g, 0.004, 0.008, 0.05, 0x4a4a5e, sx * 0.0245, -0.02, -0.05, { edge: null }); // Daumenkerbe am Griff
    }
    row(4, (i) => box(g, 0.048, 0.05, 0.008, 0x3f3f4d, 0, -0.003, -0.058 + i * 0.03, { edge: null })); // Fingerrillen
    box(g, 0.036, 0.05, 0.018, MID, 0, -0.003, 0.079);                        // Griffkappe
    box(g, 0.02, 0.012, 0.006, 0x4a4a5e, 0, 0.006, 0.089, { edge: null });
    torus(g, 0.011, 0.0028, MID, 0, -0.012, 0.096, { ry: Math.PI / 2, seg: 14 }); // Fangriemenöse
    return [0, 0, -0.5];
}

// ---------- Bajonett: Clip-Point mit Sägezähnen, Mündungsring ----------
function knifeBayonet(g) {
    const STEEL = 0xc4cbd6, EDGE = 0xe0e6ef, DARK = 0x15151b, MID = 0x2e2e3b, ORG = 0xff7a00;
    const Z = -0.095;

    const s = new THREE.Shape();                                              // abfallende Spitze
    s.moveTo(0, 0.036); s.lineTo(0.27, 0.036);
    s.bezierCurveTo(0.35, 0.036, 0.41, 0.02, 0.45, -0.012);
    s.bezierCurveTo(0.39, -0.034, 0.30, -0.038, 0.2, -0.036);
    s.lineTo(0, -0.034); s.closePath();
    extrudeShape(g, s, 0.012, STEEL, 0, 0, Z);
    edgeBand(g, [[0.45, -0.012], [0.39, -0.034], [0.30, -0.038], [0.2, -0.036]], 0.0065, 0.0128, EDGE, Z, { ref: [0.22, 0.012] });
    edgeStraight(g, 0.012, EDGE, -0.033, Z - 0.1, 0.196);

    const f = new THREE.Shape();
    f.moveTo(0.03, 0.006); f.bezierCurveTo(0.14, 0.01, 0.26, 0.008, 0.36, -0.01); f.bezierCurveTo(0.26, -0.016, 0.14, -0.014, 0.03, -0.01); f.closePath();
    extrudeShape(g, f, 0.0152, ORG, 0, 0, Z, { edge: null, bevel: 0, accent: true });

    box(g, 0.014, 0.022, 0.26, MID, 0, 0.044, -0.24, { edge: null });         // verstärkter Rücken (trägt Zähne und Riffel)
    row(10, (i) => box(g, 0.016, 0.014, 0.012, DARK, 0, 0.05, -0.12 - i * 0.022, { rz: -0.38, edge: null })); // Sägezähne
    row(3, (i) => box(g, 0.017, 0.005, 0.01, MID, 0, 0.056, -0.1 - i * 0.016, { edge: null }));
    box(g, 0.012, 0.05, 0.05, DARK, 0, 0.004, -0.072, { edge: null });       // Ricasso
    box(g, 0.01, 0.018, 0.014, STEEL, 0, -0.014, -0.074, { edge: null });    // Choil

    box(g, 0.056, 0.03, 0.018, DARK, 0, 0.0, Z);                              // Handschutz
    cyl(g, 0.009, 0.11, MID, 0, 0.0, Z, 'x', { seg: 12 });                    // Querstange
    for (const sx of [1, -1]) sphere(g, 0.011, MID, sx * 0.056, 0.0, Z, { seg: 10 });
    for (const sx of [1, -1]) box(g, 0.006, 0.022, 0.016, STEEL, sx * 0.028, 0.0, Z, { edge: null });
    // Mündungsring am Bajonett: Ring über dem Rücken, über einen Hals mit dem Handschutz verbunden.
    box(g, 0.016, 0.03, 0.014, MID, 0, 0.036, -0.132);
    torus(g, 0.024, 0.0055, MID, 0, 0.052, -0.16, { ry: Math.PI / 2, seg: 20 });
    torus(g, 0.024, 0.0025, STEEL, 0, 0.052, -0.16, { ry: Math.PI / 2, seg: 20 });
    box(g, 0.02, 0.008, 0.03, STEEL, 0, 0.03, -0.155, { edge: null });

    box(g, 0.032, 0.046, 0.15, DARK, 0, -0.004, -0.005);                      // Erl
    for (const sx of [1, -1]) {
        box(g, 0.007, 0.04, 0.14, 0x26262f, sx * 0.0195, -0.004, -0.005);
        stipple(g, sx, 0.0235, 0.012, -0.06, 4, 3, 0.012, 0.03, 0x4a4a5e, 0, 0.0032);
        row(2, (i) => screw(g, sx * 0.0255, -0.004, -0.05 + i * 0.085, 'x', { r: 0.0044, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f }));
        neon(g, 0.0018, 0.008, 0.095, ORG, sx * 0.0233, 0.012, -0.005);
    }
    row(8, (i) => box(g, 0.034, 0.048, 0.007, MID, 0, -0.004, -0.062 + i * 0.019, { edge: null })); // Rippen
    cyl(g, 0.026, 0.03, MID, 0, -0.004, 0.09, 'z', { seg: 18 });              // Pommel
    cyl(g, 0.021, 0.006, STEEL, 0, -0.004, 0.105, 'z', { seg: 18 });
    torus(g, 0.013, 0.0032, MID, 0, -0.014, 0.112, { ry: Math.PI / 2, seg: 14 });
    cyl(g, 0.009, 0.022, STEEL, 0.019, -0.004, 0.055, 'x', { seg: 12 });      // Druckknopf für das Bajonett-Schloss
    screw(g, 0.031, -0.004, 0.055, 'x', { r: 0.0065, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
    return [0, 0, -0.545];
}

// ---------- Karambit: Sichelklinge, Fingerring, Inspect-Drehpunkt ----------
function knifeKarambit(g) {
    const STEEL = 0xbfc6d2, EDGE = 0xdde4ee, DARK = 0x15151b, MID = 0x2e2e3b, MAG = 0xff2bd6;
    const RING = [0, -0.014, 0.12];
    const spin = new THREE.Group(); spin.position.set(RING[0], RING[1], RING[2]); spin.userData.spin = true;
    const h = new THREE.Group(); h.position.set(-RING[0], -RING[1], -RING[2]); spin.add(h); g.add(spin);

    // Klinge: P0 -> Spitze entlang des Rückens, zurück entlang der Schneide
    const S0 = [0, 0.03], S1 = [0.10, 0.034], S2 = [0.22, -0.02], S3 = [0.22, -0.17];
    const s = new THREE.Shape();
    s.moveTo(S0[0], S0[1]);
    s.bezierCurveTo(S1[0], S1[1], S2[0], S2[1], S3[0], S3[1]);
    s.bezierCurveTo(0.228, -0.205, 0.205, -0.238, 0.175, -0.245);                     // geschwungene, nadelige Spitze
    s.bezierCurveTo(0.17, -0.13, 0.11, -0.01, 0.0, -0.014);
    s.closePath();
    extrudeShape(h, s, 0.011, STEEL, 0, 0, -0.065, { bevel: 0.0013 });
    edgeBand(h, [[0.175, -0.245], [0.17, -0.13], [0.11, -0.01], [0.0, -0.014]], 0.006, 0.0118, EDGE, -0.065, { ref: [0.09, -0.06] });

    // Breiter Hohlschliff entlang des Rückens (folgt der Klingenkrümmung)
    curveRibbon(h, [S0, S1, S2, S3], 0.0155, MAG, -0.065, { t0: 0.08, t1: 0.86, w0: 0.006, w1: 0.025, ref: [0.07, -0.09], taper: true });

    // Kerben auf dem Rücken (entlang der Kurve gedreht)
    row(9, (i) => {
        const t = 0.1 + i * 0.105, p = bez(S0, S1, S2, S3, t), tg = bezTan(S0, S1, S2, S3, t);
        box(h, 0.014, 0.01, 0.012, DARK, 0, p[1] + 0.003, -0.065 - p[0], { rz: Math.atan2(tg[1], tg[0]) + Math.PI / 2, edge: null });
    });
    // Griff: echtes Seitenprofil (Palmschwung, verjüngt zum Fingerring)
    prism(h, [[0, 0.026], [0.02, 0.03], [0.055, 0.028], [0.09, 0.022], [0.115, 0.014], [0.13, 0.009], [0.14, 0.006],
              [0.14, -0.006], [0.13, -0.011], [0.11, -0.017], [0.08, -0.022], [0.045, -0.026], [0.015, -0.026], [0, -0.02]],
          0.028, DARK, 0, -0.002, -0.065, { ry: -Math.PI / 2, bevel: 0.0012, edge: 0x4a4a5e });
    box(h, 0.019, 0.03, 0.022, MID, 0, -0.004, 0.079);                              // Hals zum Fingerring
    for (const sx of [1, -1]) {
        box(h, 0.006, 0.044, 0.115, MID, sx * 0.0145, -0.002, -0.02);
        stipple(h, sx, 0.0168, 0.008, -0.05, 3, 3, 0.011, 0.026, 0x4a4a5e, 0, 0.003, 0.005);
        box(h, 0.004, 0.006, 0.1, 0x4a4a5e, sx * 0.0172, 0.024, -0.02, { edge: null });
        row(2, (i) => screw(h, sx * 0.0172, -0.002, -0.032 + i * 0.05, 'x', { r: 0.004, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f }));
        neon(h, 0.0022, 0.005, 0.072, MAG, sx * 0.0178, -0.017, -0.02);
    }
    row(5, (i) => box(h, 0.03, 0.048, 0.006, MID, 0, -0.002, -0.045 + i * 0.016, { edge: null }));
    box(h, 0.026, 0.042, 0.006, MID, 0, -0.002, 0.035, { edge: null });
    box(h, 0.022, 0.034, 0.006, MID, 0, -0.002, 0.051, { edge: null });
    screw(h, 0, -0.004, 0.079, 'x', { r: 0.0045, len: 0.026, color: 0x9aa3ae });
    for (const sx of [1, -1]) screw(h, sx * 0.016, 0.0, -0.061, 'x', { r: 0.0038, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
    box(h, 0.032, 0.054, 0.014, MID, 0, 0.0, -0.062);                                // Zwinge
    torus(h, 0.036, 0.0075, MID, 0, -0.014, 0.12, { ry: Math.PI / 2, seg: 24 });      // Fingerring
    torus(h, 0.0295, 0.0028, 0xbfc6d2, 0, -0.014, 0.12, { ry: Math.PI / 2, seg: 24 });   // Stahlfutter innen im Ring
    row(3, (i) => screw(h, 0, 0.026, -0.05 + i * 0.03, 'y', { r: 0.0032, len: 0.008, color: 0x9aa3ae })); // Griffstifte
    for (const sx of [1, -1]) torus(h, 0.0435, 0.0012, 0xbfc6d2, sx * 0.0074, -0.014, 0.12, { ry: Math.PI / 2, seg: 32 }); // Zierring auf der Ringaußenkante
    row(9, (i) => {
        const a2 = -Math.PI / 2 + i * (2 * Math.PI / 9);
        screw(h, 0.0, -0.014 + 0.036 * Math.sin(a2), 0.12 + 0.036 * Math.cos(a2), 'x', { r: 0.0042, len: 0.022, color: 0x9aa3ae });
    });
    return [0, -0.245, -0.24];
}

// ---------- Butterfly (Balisong): Klinge + zwei klappbare Griffhälften ----------
function knifeButterfly(g) {
    const STEEL = 0xc4cbd6, EDGE = 0xe0e6ef, DARK = 0x15151b, MID = 0x2e2e3b, YEL = 0xffcc00;
    const PZ = -0.05;                                                                // Drehpunkt (z)

    // Klinge (steht fest): Clip-Point mit Bauch, Daumenloch und Einlage
    const b = new THREE.Shape();
    b.moveTo(0, 0.02); b.lineTo(0.07, 0.027);
    b.bezierCurveTo(0.2, 0.036, 0.3, 0.022, 0.345, -0.014);
    b.bezierCurveTo(0.29, -0.034, 0.2, -0.032, 0.07, -0.027);
    b.lineTo(0, -0.02); b.closePath();
    const hole = new THREE.Path(); hole.absarc(0.085, 0.0, 0.0075, 0, Math.PI * 2, true); b.holes.push(hole);
    extrudeShape(g, b, 0.0095, STEEL, 0, 0, PZ, { bevel: 0.0011 });
    edgeBand(g, [[0.345, -0.014], [0.29, -0.034], [0.2, -0.032], [0.07, -0.027]], 0.0055, 0.0103, EDGE, PZ, { ref: [0.18, 0.006] });
    edgeStraight(g, 0.0095, EDGE, -0.0238, PZ - 0.035, 0.066);
    const f = new THREE.Shape();
    f.moveTo(0.12, 0.005); f.bezierCurveTo(0.2, 0.012, 0.28, 0.004, 0.32, -0.012); f.bezierCurveTo(0.26, -0.014, 0.19, -0.012, 0.12, -0.004); f.closePath();
    extrudeShape(g, f, 0.0125, YEL, 0, 0, PZ, { edge: null, bevel: 0, accent: true });
    box(g, 0.012, 0.003, 0.12, MID, 0, 0.014, PZ - 0.15, { edge: null });           // Fuller-Nut über der Einlage
    box(g, 0.012, 0.014, 0.1, MID, 0, 0.03, PZ - 0.12, { edge: null });              // Rücken-Verstärkung
    row(3, (i) => box(g, 0.013, 0.004, 0.008, DARK, 0, 0.037, PZ - 0.085 - i * 0.02, { edge: null }));
    box(g, 0.004, 0.016, 0.02, DARK, 0, 0.032, PZ - 0.035, { edge: null });           // Daumenauflage
    row(3, (i) => box(g, 0.012, 0.004, 0.008, DARK, 0, 0.033 - i * 0.001, PZ - 0.07 - i * 0.02, { edge: null })); // Rückenkerben
    cyl(g, 0.0065, 0.075, MID, 0, 0.0, PZ, 'x');                                     // Drehpunkt-Bolzen
    cyl(g, 0.0045, 0.082, 0xd8dee8, 0, 0.0, PZ, 'x');
    for (const sx of [1, -1]) {
        screw(g, sx * 0.042, 0.0, PZ, 'x', { r: 0.0055, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
        cyl(g, 0.0095, 0.0025, 0xa8b0bd, sx * 0.009, 0.0, PZ, 'x', { seg: 16 });
        torus(g, 0.0085, 0.0014, 0xd8dee8, sx * 0.0218, 0.0, PZ, { ry: Math.PI / 2, seg: 20 }); // Drehpunkt-Scheibe
    }

    // Griffhälften (eigene Gruppen für die Inspect-Animation)
    for (const side of [1, -1]) {
        const grp = new THREE.Group(); grp.position.set(0, 0, PZ); grp.userData.flip = side > 0 ? 'A' : 'B'; g.add(grp);
        const p = new THREE.Shape();                                                 // abgerundete, leicht taillierte Form
        p.moveTo(0.0, 0.016); p.lineTo(0.01, 0.0215);
        p.bezierCurveTo(0.08, 0.026, 0.15, 0.022, 0.2, 0.02);
        p.quadraticCurveTo(0.222, 0.018, 0.222, 0.0); p.quadraticCurveTo(0.222, -0.018, 0.2, -0.02);
        p.bezierCurveTo(0.15, -0.022, 0.08, -0.026, 0.01, -0.0215); p.lineTo(0.0, -0.016); p.closePath();
        for (const cx of [0.05, 0.1, 0.15]) {                                        // Lochung (Skeletonized)
            const o = new THREE.Path();
            o.absellipse(cx, 0, 0.0185, 0.0085, 0, Math.PI * 2, true); p.holes.push(o);
        }
        extrudeShape(grp, p, 0.0105, 0x20202a, side * 0.0165, 0, 0, { ry: -Math.PI / 2, bevel: 0.001, edge: 0x4a4a5e });
        box(grp, 0.004, 0.008, 0.18, MID, side * 0.0225, 0.0185, 0.11, { edge: null }); // Steg über den Löchern
        neon(grp, 0.004, 0.005, 0.2, YEL, side * 0.0225, 0.0215, 0.11);
        row(4, (i) => box(grp, 0.014, 0.034, 0.006, MID, side * 0.0165, 0.0, 0.17 + i * 0.012, { edge: null }));
        for (const zz of [0.02, 0.19]) screw(grp, side * 0.0235, 0.0, zz, 'x', { r: 0.0038, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
        stipple(grp, side, 0.0232, 0.0155, 0.04, 2, 5, 0.031, 0.03, 0x4a4a5e, 0, 0.003);
        box(grp, 0.012, 0.03, 0.016, MID, side * 0.0165, 0.0, 0.01);                // Verschluss am Drehpunkt
        cyl(grp, 0.004, 0.014, 0xd8dee8, side * 0.0165, 0.0, 0.075, 'x', { seg: 10 }); // Haltestift
        cyl(grp, 0.0055, 0.014, 0xd8dee8, side * 0.0165, 0.0, 0.215, 'x');          // Endbolzen
        if (side > 0) {                                                             // Fanghaken (Latch)
            cyl(grp, 0.004, 0.012, 0xd8dee8, 0.0, 0.0, 0.226, 'x');
            box(grp, 0.008, 0.016, 0.03, MID, 0.0, 0.0, 0.236, { edge: 0x4a4a5e });
            box(grp, 0.02, 0.012, 0.012, MID, 0.0, 0.0, 0.256, { edge: 0x4a4a5e });
            screw(grp, 0.0, 0.0, 0.256, 'x', { r: 0.003, len: 0.026, color: 0x9aa3ae }); // Latch-Stift
        }
    }
    return [0, 0, PZ - 0.345];
}

// ---------- Dolch: symmetrische Klinge, goldene Parierstange ----------
function knifeDagger(g) {
    const STEEL = 0xd0d6e0, EDGE = 0xe8edf5, DARK = 0x15151b, MID = 0x2e2e3b, GOLD = 0xd9a521, RED = 0xff3355;
    const Z = -0.105;

    const s = new THREE.Shape();                                              // beidseitig geschliffen, schlanke Spitze
    s.moveTo(0, 0.027);
    s.bezierCurveTo(0.12, 0.027, 0.27, 0.017, 0.41, 0.0);
    s.bezierCurveTo(0.27, -0.017, 0.12, -0.027, 0, -0.027); s.closePath();
    extrudeShape(g, s, 0.011, STEEL, 0, 0, Z);
    edgeBand(g, [[0.41, 0.0], [0.27, 0.017], [0.12, 0.027], [0.0, 0.027]], 0.005, 0.0117, EDGE, Z, { ref: [0.15, 0.0] });
    edgeBand(g, [[0.41, 0.0], [0.27, -0.017], [0.12, -0.027], [0.0, -0.027]], 0.005, 0.0117, EDGE, Z, { ref: [0.15, 0.0] });
    box(g, 0.0145, 0.008, 0.34, 0xa8b0bd, 0, 0.0, -0.275, { edge: null });     // Mittelgrat
    row(6, (i) => box(g, 0.0145, 0.004, 0.008, 0x8f97a4, 0, 0.0, -0.16 - i * 0.045, { edge: null }));
    row(4, (i) => box(g, 0.016, 0.007, 0.006, MID, 0, 0.0, -0.1 - i * 0.011, { edge: null })); // Filework am Ricasso
    for (const sx of [1, -1]) for (const sy of [1, -1])
        markAccent(box(g, 0.004, 0.006, 0.2, RED, sx * 0.007, sy * 0.011, -0.25, { edge: null }), RED);
    box(g, 0.012, 0.05, 0.05, DARK, 0, 0.0, -0.082, { edge: null });           // Ricasso
    box(g, 0.1, 0.022, 0.016, GOLD, 0, 0.0, Z);                                // Parierstange
    box(g, 0.014, 0.034, 0.02, GOLD, 0.056, 0.0, Z);
    box(g, 0.014, 0.034, 0.02, GOLD, -0.056, 0.0, Z);
    for (const sx of [1, -1]) {
        sphere(g, 0.009, GOLD, sx * 0.064, 0.0, Z, { seg: 10 });
        box(g, 0.005, 0.024, 0.018, 0xb8891a, sx * 0.032, 0.0, Z, { edge: null });
        cyl(g, 0.0135, 0.01, 0xb8891a, sx * 0.03, 0.0, Z, 'x', { seg: 12 });
        screw(g, sx * 0.03, 0.0, Z, 'y', { r: 0.0042, len: 0.03, color: 0xe8c25a });
    }
    box(g, 0.03, 0.016, 0.02, GOLD, 0, 0.0, -0.084);                           // Zwinge
    row(3, (i) => box(g, 0.031, 0.003, 0.006, 0xb8891a, 0, 0.0, -0.088 - i * 0.006, { edge: null }));

    box(g, 0.026, 0.034, 0.16, DARK, 0, 0.0, -0.015);                          // Griff
    row(15, (i) => box(g, 0.028, 0.036, 0.007, i % 2 ? MID : 0x3c3c4c, 0, 0.0, -0.082 + i * 0.0095, { edge: null })); // Wicklung bis zum Knauf
    for (const sx of [1, -1]) {
        stipple(g, sx, 0.0135, 0.008, -0.06, 2, 2, 0.01, 0.05, 0x4a4a5e, 0, 0.003);
        row(2, (i) => screw(g, sx * 0.0155, 0.0, -0.035 + i * 0.06, 'x', { r: 0.0038, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f }));
    }
    cyl(g, 0.019, 0.012, GOLD, 0, 0.0, 0.072, 'z', { seg: 18 });               // Abschlussring
    row(2, (i) => torus(g, 0.0195, 0.0016, 0xe8c25a, 0, 0, 0.069 + i * 0.005, { seg: 28 })); // Knaufbänder auf dem Kragen
    row(3, (i) => screw(g, 0, 0.017, -0.045 + i * 0.04, 'y', { r: 0.003, len: 0.008, color: 0xe8c25a })); // goldene Griffnieten
    sphere(g, 0.025, GOLD, 0, 0, 0.09, { seg: 14 });
    sphere(g, 0.009, RED, 0, 0, 0.108, { seg: 10 });
    markAccent(sphere(g, 0.005, RED, 0, 0, 0.116, { seg: 8 }), RED);
    return [0, 0, -0.515];
}

// ---------- Machete: breite Klinge, genieteter Griff ----------
function knifeMachete(g) {
    const STEEL = 0xaab2bf, EDGE = 0xd3dae4, DARK = 0x15151b, MID = 0x2e2e3b, GRN = 0x39ff14;
    const Z = -0.115;

    const s = new THREE.Shape();                                              // breite Klinge mit Bauch und abfallender Spitze
    s.moveTo(0, 0.045); s.lineTo(0.4, 0.045);
    s.bezierCurveTo(0.54, 0.05, 0.645, 0.024, 0.695, -0.038);
    s.bezierCurveTo(0.6, -0.086, 0.5, -0.07, 0.4, -0.06);
    s.lineTo(0, -0.055); s.closePath();
    extrudeShape(g, s, 0.012, STEEL, 0, 0, Z);
    edgeBand(g, [[0.695, -0.038], [0.6, -0.086], [0.5, -0.07], [0.4, -0.06]], 0.007, 0.0128, EDGE, Z, { ref: [0.5, -0.02] });
    edgeStraight(g, 0.012, EDGE, -0.0525, Z - 0.2, 0.396);

    const f = new THREE.Shape();
    f.moveTo(0.04, 0.012); f.lineTo(0.42, 0.012); f.bezierCurveTo(0.52, 0.012, 0.58, -0.004, 0.62, -0.03); f.bezierCurveTo(0.5, -0.03, 0.42, -0.026, 0.04, -0.024); f.closePath();
    extrudeShape(g, f, 0.0152, GRN, 0, 0, Z, { edge: null, bevel: 0, accent: true });
    box(g, 0.02, 0.016, 0.45, MID, 0, 0.05, -0.34, { edge: null });           // dicker Rücken
    row(4, (i) => box(g, 0.021, 0.004, 0.012, DARK, 0, 0.059, -0.22 - i * 0.07, { edge: null }));
    box(g, 0.014, 0.004, 0.34, 0x6f7783, 0, 0.032, Z - 0.2, { edge: null });  // Ziernut
    box(g, 0.012, 0.06, 0.06, DARK, 0, -0.005, -0.085, { edge: null });       // Klingenwurzel
    box(g, 0.06, 0.05, 0.016, DARK, 0, -0.01, Z);                             // Handschutz
    box(g, 0.014, 0.026, 0.02, MID, 0.028, -0.01, Z);
    box(g, 0.014, 0.026, 0.02, MID, -0.028, -0.01, Z);

    box(g, 0.03, 0.048, 0.19, DARK, 0, -0.005, -0.01);                        // Erl
    row(4, (i) => cyl(g, 0.007, 0.048, 0x8b939e, 0, -0.005, -0.075 + i * 0.045, 'x', { seg: 12 })); // durchgehende Nieten
    for (const sx of [1, -1]) {
        box(g, 0.008, 0.046, 0.18, MID, sx * 0.019, -0.005, -0.01);           // Griffschale
        box(g, 0.004, 0.034, 0.15, 0x23232c, sx * 0.023, -0.005, -0.012, { edge: null });
        stipple(g, sx, 0.025, 0.012, -0.07, 5, 2, 0.009, 0.06, 0x4a4a5e, 0, 0.0032);
        for (let i = 0; i < 4; i++) markAccent(cyl(g, 0.0055, 0.006, GRN, sx * 0.0255, -0.005, -0.075 + i * 0.045, 'x', { seg: 8 }), GRN);
        neon(g, 0.0018, 0.006, 0.15, GRN, sx * 0.0235, -0.027, -0.01);
    }
    row(3, (i) => box(g, 0.042, 0.006, 0.012, 0x24242e, 0, -0.028, -0.02 + i * 0.03, { edge: null })); // Fingerrillen
    row(3, (i) => box(g, 0.022, 0.006, 0.008, MID, 0, 0.055, -0.16 - i * 0.018, { edge: null }));       // Daumenriffel
    box(g, 0.012, 0.018, 0.014, STEEL, 0, -0.05, -0.135, { edge: null });                             // Choil an der Klingenwurzel
    for (const sx of [1, -1]) screw(g, sx * 0.03, -0.01, Z, 'x', { r: 0.0042, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
    row(3, (i) => box(g, 0.024, 0.005, 0.008, MID, 0, 0.058, -0.24 - i * 0.022, { edge: null }));      // Rückenriffel
    box(g, 0.038, 0.056, 0.02, MID, 0, -0.005, 0.1);                          // Griffkappe
    for (const sx of [1, -1]) screw(g, sx * 0.0195, -0.005, 0.108, 'x', { r: 0.0035, len: 0.004, color: 0x9aa3ae, slot: 0x0b0b0f });
    box(g, 0.02, 0.014, 0.008, 0x4a4a5e, 0, -0.005, 0.112, { edge: null });
    torus(g, 0.013, 0.003, MID, 0, -0.005, 0.118, { ry: Math.PI / 2, seg: 14 });
    return [0, -0.03, -0.81];
}

// Reihenfolge, ids und Namen der Messer. Spielstände/Skins hängen an den ids, nicht am Index;
// die Reihenfolge darf sich deshalb nicht ändern. weapon.js re-exportiert nur diese Liste.
export const KNIFE_TYPES = [
    { id: 'combat',    name: 'Kampfmesser', build: knifeCombat },
    { id: 'bayonet',   name: 'Bajonett',    build: knifeBayonet },
    { id: 'karambit',  name: 'Karambit',    build: knifeKarambit },
    { id: 'butterfly', name: 'Butterfly',   build: knifeButterfly },
    { id: 'dagger',    name: 'Dolch',       build: knifeDagger },
    { id: 'machete',   name: 'Machete',     build: knifeMachete }
];

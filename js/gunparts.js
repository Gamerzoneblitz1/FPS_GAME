// gunparts.js — gemeinsame Bausteine für die Waffen-Viewmodels.
// Die Waffen werden ohne Szenenlicht mit MeshBasicMaterial gezeichnet. Damit trotzdem jede Fläche
// plastisch wirkt (und nicht als flache Silhouette), bekommt jede Geometrie eine gebackene
// Graustufen-Vertexfarbe: oben hell, seitlich/unten dunkler. Das Material bleibt pro Farbe
// gecacht; Skins tauschen später nur das Material, nie die Form.

const matCache = new Map();
const LIGHT = new THREE.Vector3(0.42, 0.82, 0.52).normalize();

// Schreibt eine Helligkeit pro Vertex (0.72 .. 1.0) anhand der Normalenrichtung.
// Jede Geometrie, die mit mat() gezeichnet wird, MUSS hier durch (sonst fehlt das color-Attribut).
export function shadeGeometry(geo, boost = 1) {
    const nor = geo.attributes && geo.attributes.normal;
    if (!nor) return geo;
    const colors = new Float32Array(nor.count * 3);
    for (let i = 0; i < nor.count; i++) {
        const d = Math.max(0, nor.getX(i) * LIGHT.x + nor.getY(i) * LIGHT.y + nor.getZ(i) * LIGHT.z);
        const s = Math.min(1, (0.72 + 0.30 * d) * boost);
        colors[i * 3] = s; colors[i * 3 + 1] = s; colors[i * 3 + 2] = s;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
}

export function mat(color) {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshBasicMaterial({ color, vertexColors: true }));
    return matCache.get(color);
}
const edgeMatCache = new Map();
export function edgeMat(color) {
    if (!edgeMatCache.has(color)) edgeMatCache.set(color, new THREE.LineBasicMaterial({ color }));
    return edgeMatCache.get(color);
}

// Box mit optionaler Rotation und hellerer Kantenlinie. edge:null für winzige Details,
// die sonst als Linienrauschen untergehen.
export function box(g, w, h, d, color, x, y, z, { rx = 0, ry = 0, rz = 0, edge = 0x4a4a5e } = {}) {
    const geo = shadeGeometry(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat(edge)));
    g.add(m);
    return m;
}

// Zylinder; axis 'z' = entlang des Laufs, 'x' = quer, 'y' = senkrecht.
// edge nur bei bewusst kantigen Teilen (Trommel, Mündungsmutter) setzen.
export function cyl(g, r, len, color, x, y, z, axis = 'z', { r2 = r, seg = 16, edge = null, edgeColor = 0x4a4a5e } = {}) {
    const geo = shadeGeometry(new THREE.CylinderGeometry(r2, r, len, seg));
    const m = new THREE.Mesh(geo, mat(color));
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    else if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), edgeMat(edgeColor)));
    g.add(m);
    return m;
}

// Seitenprofil als echtes Prisma (ExtrudeGeometry): points sind [sx, sy]-Paare in Metern,
// sx läuft nach -z. Damit lassen sich konvexe/gekrümmte Teile (Schaft, Kimmschutz) bauen,
// die sich mit Boxen nicht überzeugend zusammensetzen lassen.
export function prism(g, points, thickness, color, x, y, z, { rx = 0, ry = Math.PI / 2, rz = 0, bevel = 0.0012, edge = 0x4a4a5e } = {}) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
    const geo = shadeGeometry(new THREE.ExtrudeGeometry(shape, {
        depth: thickness, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 1, curveSegments: 8
    }));
    geo.translate(0, 0, -thickness / 2);
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 32), edgeMat(edge)));
    g.add(m);
    return m;
}

// Ring (Torus), z. B. Fingerloch am Messer, Riffelringe am Dämpfer.
export function torus(g, R, r, color, x, y, z, { rx = 0, ry = 0, rz = 0, seg = 18 } = {}) {
    const geo = shadeGeometry(new THREE.TorusGeometry(R, r, 8, seg));
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.userData.body = true;
    m.userData.baseColor = color;
    g.add(m);
    return m;
}

// Kugel (Rundungen, Kugelknäufe, Bolzenköpfe).
export function sphere(g, r, color, x, y, z, { seg = 12, edge = null } = {}) {
    const geo = shadeGeometry(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)));
    const m = new THREE.Mesh(geo, mat(color));
    m.position.set(x, y, z);
    m.userData.body = true;
    m.userData.baseColor = color;
    if (edge !== null) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), edgeMat(edge)));
    g.add(m);
    return m;
}

// n gleiche Teile in einer Reihe (Rillen, Schlitze, Zähne): fn(i) platziert Teil i.
export function row(n, fn) { for (let i = 0; i < n; i++) fn(i); }

// Leuchtstreifen (Neon-Akzent, ungelittet). Eigenes Material + Markierung, damit Skins
// die Akzentfarbe später umfärben können.
export function markAccent(mesh, color) {
    mesh.material = new THREE.MeshBasicMaterial({ color });
    mesh.userData.accent = color;
    mesh.userData.body = false; // Leuchtteile bleiben Leuchtteile, kein Skin-Muster
    return mesh;
}
export function neon(g, w, h, d, color, x, y, z) {
    return markAccent(box(g, w, h, d, color, x, y, z, { edge: null }), color);
}

// Picatinny-/Weaver-Schiene: Grundkörper + quer laufende Zähne.
// along 'z': Schiene läuft nach vorn; along 'x': quer.
export function rail(g, w, len, color, x, y, z, { teeth = 8, h = 0.012, ridge = 0x22252a, along = 'z' } = {}) {
    if (along === 'x') {
        box(g, len, h, w, color, x, y, z, { edge: null });
        const step = len / teeth;
        row(teeth, (i) => box(g, step * 0.42, h * 0.7, w * 1.06, ridge, x - len / 2 + step * (i + 0.5), y + h * 0.55, z, { edge: null }));
        return;
    }
    box(g, w, h, len, color, x, y, z, { edge: null });
    const step = len / teeth;
    row(teeth, (i) => box(g, w * 1.06, h * 0.7, step * 0.42, ridge, x, y + h * 0.55, z - len / 2 + step * (i + 0.5), { edge: null }));
}

// Schraube / Bolzen / Niete: flacher Achtkant-Zylinder, optional mit dunklem Kopfschlitz.
export function screw(g, x, y, z, axis = 'x', { r = 0.005, len = 0.006, color = 0x8b939e, slot = null } = {}) {
    const m = cyl(g, r, len, color, x, y, z, axis, { seg: 8 });
    if (slot !== null) {
        // Kopfschlitz liegt in der Fläche senkrecht zur Achse.
        if (axis === 'x') box(g, len * 1.2, r * 1.1, r * 0.28, slot, x, y, z, { edge: null });
        else if (axis === 'y') box(g, r * 0.28, len * 1.2, r * 1.1, slot, x, y, z, { edge: null });
        else box(g, r * 1.1, r * 0.28, len * 1.2, slot, x, y, z, { edge: null });
    }
    return m;
}


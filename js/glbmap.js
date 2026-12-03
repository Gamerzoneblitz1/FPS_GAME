// glbmap.js — lädt eine 3D-Karte aus einer .glb/.gltf-Datei und macht sie spielbar:
//   1. Skalierung (entry.scale) und Ausrichtung (Mitte auf 0/0, tiefster Punkt auf y=0)
//   2. Kollision: Wand-artige Dreiecke werden in 0.5-m-Würfel (Voxel) umgerechnet und zu Kollisionsboxen verschmolzen.
//      Das Spiel nutzt dieselben Boxen wie bei den Raster-Karten (Gleiten an Wänden, auf Kanten landen, Stufen bis 0.5 m).
//   3. Boden: alle Meshes sind "Boden" für den Raycast nach unten (Treppen, Rampen, Dächer, Gelände).
//   4. Spawns: Objekte im Modell, deren Name mit "spawn" beginnt (z.B. spawn_1, spawn_ct_2) - sonst entry.spawns - sonst automatisch.
//   5. Große Meshes werden in Kacheln zerlegt, damit Schüsse und Bodenerkennung schnell bleiben.
// Benötigt THREE, THREE.GLTFLoader (und optional THREE.DRACOLoader) global (r128).

const EYE = 2.0; // Augenhöhe im Spiel (Spawn-Höhe = Boden + EYE)

function loadScript(src) {
    return new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src; el.onload = resolve; el.onerror = () => reject(new Error('Script nicht ladbar: ' + src));
        document.head.appendChild(el);
    });
}

async function loadGltf(url, onProgress) {
    // Falls index.html den Loader nicht einbindet, hier nachladen (gleiche Version wie three.js r128)
    if (typeof THREE.GLTFLoader !== 'function') {
        const bases = ['https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/', 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/js/loaders/'];
        let lastErr;
        for (const b of bases) {
            try { await loadScript(b + 'GLTFLoader.js'); if (typeof THREE.GLTFLoader === 'function') { try { await loadScript(b + 'DRACOLoader.js'); } catch (e) { /* optional */ } break; } }
            catch (e) { lastErr = e; }
        }
        if (typeof THREE.GLTFLoader !== 'function') throw new Error('GLTFLoader konnte nicht geladen werden' + (lastErr ? ' (' + lastErr.message + ')' : ''));
    }
    const loader = new THREE.GLTFLoader();
    if (typeof THREE.DRACOLoader === 'function') {
        const d = new THREE.DRACOLoader();
        d.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.4.1/');
        loader.setDRACOLoader(d);
    }
    return new Promise((resolve, reject) => {
        loader.load(url, resolve, (e) => { if (e && e.lengthComputable) onProgress(Math.min(0.9, e.loaded / e.total * 0.9)); }, reject);
    });
}

// ---------- große Meshes in Kacheln zerlegen (Weltkoordinaten) ----------
function chunkMesh(mesh, cell, targetGroup) {
    const g = mesh.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, col = g.attributes.color;
    if (!pos) return false;
    const index = g.index;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const groups = (Array.isArray(mesh.material) && g.groups.length) ? g.groups
        : [{ start: 0, count: index ? index.count : pos.count, materialIndex: 0 }];
    mesh.updateWorldMatrix(true, false);
    const m = mesh.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    const buckets = new Map();
    const idx = [0, 0, 0], wp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

    for (const grp of groups) {
        const end = Math.min(grp.start + grp.count, index ? index.count : pos.count);
        for (let i = grp.start; i + 2 < end + 0; i += 3) {
            for (let k = 0; k < 3; k++) {
                idx[k] = index ? index.getX(i + k) : i + k;
                wp[k].fromBufferAttribute(pos, idx[k]).applyMatrix4(m);
            }
            const cx = (wp[0].x + wp[1].x + wp[2].x) / 3, cz = (wp[0].z + wp[1].z + wp[2].z) / 3;
            const key = Math.floor(cx / cell) + '|' + Math.floor(cz / cell) + '|' + grp.materialIndex;
            let b = buckets.get(key);
            if (!b) { b = { mat: mats[grp.materialIndex] || mats[0], p: [], n: [], u: [], c: [] }; buckets.set(key, b); }
            for (let k = 0; k < 3; k++) {
                b.p.push(wp[k].x, wp[k].y, wp[k].z);
                if (nor) { n.fromBufferAttribute(nor, idx[k]).applyMatrix3(nm).normalize(); b.n.push(n.x, n.y, n.z); }
                if (uv) b.u.push(uv.getX(idx[k]), uv.getY(idx[k]));
                if (col) { b.c.push(col.getX(idx[k]), col.getY(idx[k]), col.getZ(idx[k])); }
            }
        }
    }
    for (const b of buckets.values()) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3));
        if (b.n.length) geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.n), 3));
        else geo.computeVertexNormals();
        if (b.u.length) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.u), 2));
        if (b.c.length) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.c), 3));
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        targetGroup.add(new THREE.Mesh(geo, b.mat));
    }
    if (mesh.parent) mesh.parent.remove(mesh);
    g.dispose();
    return true;
}

function triCount(mesh) {
    const g = mesh.geometry;
    return g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
}

// ---------- Kollision: Wand-Dreiecke -> Voxel -> verschmolzene Boxen ----------
function buildColliders(meshes, bbox, size, wallNy, stepH = 0) {
    const ox = bbox.min.x - 1, oy = bbox.min.y - 1, oz = bbox.min.z - 1;
    const DX = Math.ceil((bbox.max.x - bbox.min.x + 2) / size) + 2;
    const DY = Math.ceil((bbox.max.y - bbox.min.y + 2) / size) + 2;
    const voxels = new Set();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const step = size * 0.5;

    for (const mesh of meshes) {
        const g = mesh.geometry, pos = g.attributes.position;
        if (!pos) continue;
        const index = g.index;
        const n = index ? index.count : pos.count;
        const m = mesh.matrixWorld;
        for (let i = 0; i + 2 < n; i += 3) {
            a.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
            b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1).applyMatrix4(m);
            c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2).applyMatrix4(m);
            e1.subVectors(b, a); e2.subVectors(c, a);
            const nx = e1.y * e2.z - e1.z * e2.y, ny = e1.z * e2.x - e1.x * e2.z, nz = e1.x * e2.y - e1.y * e2.x;
            const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1e-9) continue;
            if (Math.abs(ny) / len > wallNy) continue;           // fast waagerecht: Boden/Dach -> das macht der Boden-Raycast
            // Niedrige senkrechte Flächen (Bordsteine, Kanten, Stufen) sind keine Wände: darüber läuft der Boden-Raycast (Stufenhöhe)
            if (stepH > 0 && Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) <= stepH) continue;
            const longest = Math.max(e1.length(), e2.length(), b.distanceTo(c));
            const steps = Math.min(400, Math.max(1, Math.ceil(longest / step)));
            for (let s = 0; s <= steps; s++) {
                for (let t = 0; t <= steps - s; t++) {
                    const fs = s / steps, ft = t / steps;
                    const x = a.x + e1.x * fs + e2.x * ft, y = a.y + e1.y * fs + e2.y * ft, z = a.z + e1.z * fs + e2.z * ft;
                    const ix = Math.floor((x - ox) / size), iy = Math.floor((y - oy) / size), iz = Math.floor((z - oz) / size);
                    voxels.add(ix + iy * DX + iz * DX * DY);
                }
            }
        }
    }
    if (voxels.size > 2500000 && size < 2) return buildColliders(meshes, bbox, size * 1.5, wallNy, stepH); // zu fein -> gröber

    // 1) Läufe entlang X, 2) Läufe entlang Z zu Platten, 3) Platten entlang Y zu Boxen
    const rows = new Map(); // "iy,iz" -> [ix...]
    for (const k of voxels) {
        const ix = k % DX, rest = (k - ix) / DX, iy = rest % DY, iz = (rest - iy) / DY;
        const rk = iy + ',' + iz;
        let r = rows.get(rk);
        if (!r) { r = []; rows.set(rk, r); }
        r.push(ix);
    }
    const slabsByY = new Map(); // iy -> Map("x0,x1" -> [{z0,z1}])
    for (const [rk, xs] of rows) {
        const [iy, iz] = rk.split(',').map(Number);
        xs.sort((p, q) => p - q);
        let x0 = xs[0], prev = xs[0];
        const flush = (x1) => {
            let ym = slabsByY.get(iy);
            if (!ym) { ym = new Map(); slabsByY.set(iy, ym); }
            const key = x0 + ',' + x1;
            let list = ym.get(key);
            if (!list) { list = []; ym.set(key, list); }
            list.push(iz);
        };
        for (let i = 1; i < xs.length; i++) {
            if (xs[i] !== prev + 1) { flush(prev); x0 = xs[i]; }
            prev = xs[i];
        }
        flush(prev);
    }
    const rectsByY = new Map(); // iy -> [{x0,x1,z0,z1}]
    for (const [iy, ym] of slabsByY) {
        const rects = [];
        for (const [key, zs] of ym) {
            const [x0, x1] = key.split(',').map(Number);
            zs.sort((p, q) => p - q);
            let z0 = zs[0], prev = zs[0];
            for (let i = 1; i <= zs.length; i++) {
                if (i === zs.length || zs[i] !== prev + 1) { rects.push({ x0, x1, z0, z1: prev }); if (i < zs.length) z0 = zs[i]; }
                if (i < zs.length) prev = zs[i];
            }
        }
        rectsByY.set(iy, rects);
    }
    const boxes = [];
    const open = new Map(); // "x0,x1,z0,z1" -> {y0, y1}
    const ys = [...rectsByY.keys()].sort((p, q) => p - q);
    const pad = 0.03;
    const emit = (key, o) => {
        const [x0, x1, z0, z1] = key.split(',').map(Number);
        const box = new THREE.Box3(
            new THREE.Vector3(ox + x0 * size - pad, oy + o.y0 * size, oz + z0 * size - pad),
            new THREE.Vector3(ox + (x1 + 1) * size + pad, oy + (o.y1 + 1) * size, oz + (z1 + 1) * size + pad));
        boxes.push(box);
    };
    let prevY = null;
    for (const iy of ys) {
        const keysNow = new Set();
        for (const r of rectsByY.get(iy)) {
            const key = r.x0 + ',' + r.x1 + ',' + r.z0 + ',' + r.z1;
            keysNow.add(key);
            const o = open.get(key);
            if (o && prevY === iy - 1) o.y1 = iy; else { if (o) emit(key, o); open.set(key, { y0: iy, y1: iy }); }
        }
        for (const [key, o] of open) if (!keysNow.has(key)) { emit(key, o); open.delete(key); }
        prevY = iy;
    }
    for (const [key, o] of open) emit(key, o);
    boxes.voxelSize = size;
    boxes.voxelCount = voxels.size;
    return boxes;
}

// ---------- Spawns automatisch finden ----------
// Wichtig: NICHT "alles unter bbox.min + 10 % Höhe" und auch nicht einfach die niedrigste Fläche. Karten wie
// Mirage haben einen Geländesockel unter dem Spielfeld; die niedrigste Fläche liegt dann AUSSERHALB der Karte,
// und der Spieler stand auf dem grossen Hilfsboden neben der Map. Genauso falsch: ein festes Höhenband, denn
// grosse Flachdächer liegen im selben Band wie die Strassen.
// Jetzt wird ein Raster über die Karte gelegt, begehbare Flächen werden nach Schritt-Höhe verbunden (wie das
// Bot-Wegenetz) und die Spawns kommen nur aus der GRÖSSTEN zusammenhängenden Fläche. Das ist die Spielebene
// (Strassen, Plätze, Gänge); Dächer und der Sockel sind von dort aus nicht erreichbar und fliegen raus.
const SPAWN_CELL = 3;        // Meter: Raster für die Spawn-Suche (grob, damit das Laden schnell bleibt)
const SPAWN_STEP = 0.8;      // Meter: so hoch darf eine Stufe zwischen zwei Rasterpunkten sein
const SPAWN_COUNT = 16;
function autoSpawns(meshes, bbox, colliders) {
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0), up = new THREE.Vector3(0, 1, 0);
    const height = Math.max(1, bbox.max.y - bbox.min.y);
    const player = new THREE.Box3();
    const nrm = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const fallback = () => [{ x: (bbox.min.x + bbox.max.x) / 2, y: bbox.min.y + EYE, z: (bbox.min.z + bbox.max.z) / 2 }];
    const blocked = (x, y, z) => {
        player.min.set(x - 0.45, y + 0.35, z - 0.45);
        player.max.set(x + 0.45, y + 2.2, z + 0.45);
        return colliders.some(bx => bx.intersectsBox(player));
    };

    const pad = 2;
    const x0 = bbox.min.x + pad, x1 = bbox.max.x - pad, z0 = bbox.min.z + pad, z1 = bbox.max.z - pad;
    if (!(x1 > x0 && z1 > z0)) return fallback();
    const nx = Math.max(2, Math.ceil((x1 - x0) / SPAWN_CELL)), nz = Math.max(2, Math.ceil((z1 - z0) / SPAWN_CELL));
    const cells = new Array(nx * nz).fill(null);
    for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
            const x = x0 + (ix + 0.5) * SPAWN_CELL + (Math.random() - 0.5) * 1.4;
            const z = z0 + (iz + 0.5) * SPAWN_CELL + (Math.random() - 0.5) * 1.4;
            ray.set(tmp.set(x, bbox.max.y + 5, z), down);
            ray.far = height + 20;
            const hit = ray.intersectObjects(meshes, false)[0];
            if (!hit || !hit.face) continue;
            nrm.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
            if (nrm.y < 0.9) continue;                              // Wand/Schräge
            if (blocked(x, hit.point.y, z)) continue;                // Wand/Fahrzeug direkt am Punkt
            cells[ix * nz + iz] = { x, y: hit.point.y, z, ix, iz, c: -1 };
        }
    }

    // Zusammenhängende Flächen: 8 Nachbarn, nur bei kleiner Stufe (Treppen/Rampen). Dächer liegen mehrere Meter
    // über der Strasse und werden dadurch nicht mit der Spielebene verbunden.
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let best = [], comp = 0;
    for (let i = 0; i < cells.length; i++) {
        const start = cells[i];
        if (!start || start.c >= 0) continue;
        const stack = [start], list = [];
        start.c = comp;
        while (stack.length) {
            const a = stack.pop();
            list.push(a);
            for (const [dx, dz] of near) {
                const jx = a.ix + dx, jz = a.iz + dz;
                if (jx < 0 || jx >= nx || jz < 0 || jz >= nz) continue;
                const b = cells[jx * nz + jz];
                if (!b || b.c >= 0) continue;
                if (Math.abs(b.y - a.y) > SPAWN_STEP) continue;
                b.c = comp;
                stack.push(b);
            }
        }
        if (list.length > best.length) best = list;
        comp++;
    }
    if (!best.length) return fallback();

    // Punkte mit grossem Abstand zueinander wählen (Farthest-Point): die Spawns verteilen sich über die
    // ganze Spielebene statt in einer Ecke zu hängen.
    const pool = best.slice();
    const chosen = [pool.reduce((a, b) => (b.y < a.y ? b : a), pool[0])];
    while (chosen.length < SPAWN_COUNT) {
        let far = null, fd = -1;
        for (const p of pool) {
            let d = Infinity;
            for (const q of chosen) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z));
            if (d > fd) { fd = d; far = p; }
        }
        if (!far) break;
        chosen.push(far);
    }
    const out = [];
    for (const s of chosen) {
        ray.set(tmp.set(s.x, s.y + 0.15, s.z), up);
        ray.far = 3.4;
        if (ray.intersectObjects(meshes, false).length) continue;      // Decke/Dach direkt darüber
        out.push({ x: s.x, y: s.y + EYE, z: s.z });
    }
    if (out.length < 4) {                                               // enge Karte: notfalls ohne Decken-Test
        for (const s of chosen) if (out.length < 8 && !out.some(o => Math.hypot(o.x - s.x, o.z - s.z) < 1)) out.push({ x: s.x, y: s.y + EYE, z: s.z });
    }
    return out.length ? out : fallback();
}


// ---------------------------------------------------------------------------
// CS2-Umgebung ---------------------------------------------------------------
// Himmel als Farbverlaufs-Kuppel mit Sonnenschein, weiches Sonnen-/Himmelslicht
// und ein sichtbarer Boden (GLB-Karten haben oft keine Bodenflaeche -> man sah
// vorher direkt den Hintergrund unter der Karte).
// ---------------------------------------------------------------------------

function makeSkyDome(entry, radius, sunDir) {
    const top = new THREE.Color(entry.skyTop || '#3f6bab');
    const horizon = new THREE.Color(entry.skyHorizon || '#c3d4e2');
    const bottom = new THREE.Color(entry.skyBottom || '#8d8a80');
    const mat = new THREE.ShaderMaterial({
        uniforms: {
            topColor: { value: top },
            horizonColor: { value: horizon },
            bottomColor: { value: bottom },
            sunColor: { value: new THREE.Color(entry.sunColor || '#fff2dc') },
            sunDir: { value: sunDir.clone().normalize() }
        },
        vertexShader: 'varying vec3 vWorld; void main(){ vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
            'uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 bottomColor;',
            'uniform vec3 sunColor; uniform vec3 sunDir; varying vec3 vWorld;',
            'void main(){',
            '  vec3 dir = normalize(vWorld);',
            '  float h = dir.y;',
            '  vec3 sky = mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55));',
            '  sky = mix(sky, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));',
            '  float sd = max(dot(dir, normalize(sunDir)), 0.0);',
            '  sky += sunColor * (pow(sd, 1200.0) * 2.2 + pow(sd, 26.0) * 0.16 + pow(sd, 4.0) * 0.05);',
            '  gl_FragColor = vec4(sky, 1.0);',
            '}'
        ].join('\n'),
        side: THREE.BackSide,
        depthWrite: false,
        fog: false
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat);
    mesh.name = 'cs2-sky';
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    return mesh;
}

function makeGroundTexture(entry) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = entry.groundColor || '#b3a68c';
    g.fillRect(0, 0, 512, 512);
    const img = g.getImageData(0, 0, 512, 512), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        const n = (Math.random() - 0.5) * 30;
        d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(0,0,0,0.14)';
    g.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
    for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(0,0,0,' + (0.015 + Math.random() * 0.05).toFixed(3) + ')';
        g.beginPath();
        g.arc(Math.random() * 512, Math.random() * 512, 8 + Math.random() * 46, 0, Math.PI * 2);
        g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
}


// Prozedurale Wanddetail-Textur: viele GLB-Karten sind "Whitebox" (weisse Flaechen
// ohne Textur) und wirken mit Licht wie ein leerer Raum. Feine Putz-/Steinstruktur
// plus warme Sandstein-Toenung macht daraus eine glaubwuerdige CS-Karte.
let _wallTexCache = null;
function getWallTexture() {
    if (_wallTexCache) return _wallTexCache;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 256, 256);
    const img = g.getImageData(0, 0, 256, 256), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 26; d[i] += n; d[i+1] += n; d[i+2] += n * 0.9; }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 46; i++) {
        g.fillStyle = 'rgba(120,108,88,' + (0.02 + Math.random() * 0.055).toFixed(3) + ')';
        g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 5 + Math.random() * 34, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = 'rgba(96,86,70,0.10)'; g.lineWidth = 1;
    for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(Math.random() * 256, -4); g.lineTo(Math.random() * 256, 260); g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    _wallTexCache = t;
    return t;
}

function cs2Environment(adapter, entry, bbox) {
    const size = bbox.getSize(new THREE.Vector3());
    const center = bbox.getCenter(new THREE.Vector3());
    const sunDir = new THREE.Vector3(
        entry.sunDir ? entry.sunDir[0] : 0.45,
        entry.sunDir ? entry.sunDir[1] : 0.82,
        entry.sunDir ? entry.sunDir[2] : 0.35
    ).normalize();
    const sunColor = entry.sunColor || '#fff1da';

    if (entry.lighting !== 'none') {
        adapter.add(new THREE.AmbientLight(new THREE.Color(entry.ambientColor || '#b8c8dc'), entry.ambient ?? 0.5));
        adapter.add(new THREE.HemisphereLight(
            new THREE.Color(entry.skyHorizon || '#cfe0f0'),
            new THREE.Color(entry.groundColor || '#8a7a63'),
            entry.hemisphere ?? 0.8
        ));
        const sun = new THREE.DirectionalLight(new THREE.Color(sunColor), entry.sun ?? 2.0);
        sun.position.copy(sunDir).multiplyScalar(Math.max(size.x, size.z) * 1.2 + 120).add(center);
        sun.target.position.copy(center);
        adapter.add(sun);
        adapter.add(sun.target);
        // Kein zusaetzliches Fill-Licht: jede Lichtquelle kostet pro Pixel Shader-Zeit.
        // Der Himmel (Hemisphere) uebernimmt die Aufhellung der Schattenseite. Wer es
        // weicher will, dreht in maps/index.json "hemisphere" hoch.
    }

    const radius = Math.max(size.x, size.z, size.y) * 2.2 + 900;
    const sky = makeSkyDome(entry, radius, sunDir);
    sky.position.copy(center);
    adapter.add(sky);

    let ground = null;
    if (entry.ground !== false) {
        const gsize = Math.max(size.x, size.z) * 1.4 + 80;
        const tex = makeGroundTexture(entry);
        const tile = entry.groundTile || 12;
        tex.repeat.set(gsize / tile, gsize / tile);
        const gmat = new THREE.MeshLambertMaterial({ map: tex, color: 0xffffff });
        ground = new THREE.Mesh(new THREE.PlaneGeometry(gsize, gsize), gmat);
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(center.x, bbox.min.y - 0.015, center.z);
        ground.name = 'cs2-ground';
        ground.userData.noCollide = true;
        ground.userData.noNav = true;         // kein Spawn-/Wegenetz auf dem Hilfsboden neben der Karte
        ground.receiveShadow = false;
        adapter.add(ground);
    }

    const bg = new THREE.Color(entry.background || entry.skyHorizon || '#9fc9ff');
    adapter.background = bg;
    adapter.fog = entry.fog === false ? null : new THREE.FogExp2(bg.getHex(), entry.fogDensity ?? 0.0016);
    return ground;
}

export async function loadGlbMap(target, entry, adapter, onProgress = () => {}) {
    const url = new URL(entry.file, document.baseURI).href;
    const gltf = await loadGltf(url, onProgress);
    onProgress(0.9);
    await new Promise(r => setTimeout(r, 0)); // UI darf die Fortschrittsanzeige zeichnen

    const root = gltf.scene;
    const params = new URLSearchParams(location.search);
    const scale = parseFloat(params.get('mapscale')) || entry.scale || 1;
    root.scale.setScalar(scale);
    if (entry.rotationY) root.rotation.y = entry.rotationY * Math.PI / 180;
    target.add(root);
    root.updateMatrixWorld(true);

    // Ausrichten: Mitte auf x=0/z=0, tiefster Punkt auf y=0 (abschaltbar mit autoCenter:false)
    let bbox = new THREE.Box3().setFromObject(root);
    if (entry.autoCenter !== false) {
        const c = bbox.getCenter(new THREE.Vector3());
        root.position.set(-c.x, -bbox.min.y, -c.z);
    }
    if (Array.isArray(entry.offset)) root.position.add(new THREE.Vector3(entry.offset[0] || 0, entry.offset[1] || 0, entry.offset[2] || 0));
    root.updateMatrixWorld(true);

    // Spawn-Objekte einsammeln (Namen "spawn…") und aus der Szene nehmen
    const spawnFromNodes = [];
    const spawnNodes = [];
    root.traverse((o) => { if (/^spawn/i.test(o.name || '')) spawnNodes.push(o); });
    const wp = new THREE.Vector3();
    for (const o of spawnNodes) { o.getWorldPosition(wp); spawnFromNodes.push({ x: wp.x, y: wp.y + (o.isMesh ? 0 : 0), z: wp.z }); o.visible = false; }

    // ---- CS2-Look: unbeleuchtete MeshBasicMaterial -> beleuchtetes Lambert-Material ----
    // Die GLB-Karten kommen mit KHR_materials_unlit (MeshBasicMaterial) und reagieren deshalb auf
    // kein Licht. Mit Standardmaterialien formen Sonne/Himmel die Karte: Schattierung, Kontrast,
    // Materialien. Texturen bleiben sRGB, damit die Ausgabe (ACES + sRGB im Composer) stimmt.
    const matCache = new Map();
    const wallTex = entry.wallDetail !== false ? getWallTexture() : null;
    const wallTint = new THREE.Color(entry.wallColor || '#dccdb0');
    root.traverse((o) => {
        if (!o.isMesh) return;
        const src = Array.isArray(o.material) ? o.material : [o.material];
        const out = src.map((m) => {
            if (!m) return m;
            if (entry.doubleSide !== false) m.side = THREE.DoubleSide;
            if (m.isMeshBasicMaterial && entry.pbr !== false) {
                const hasMap = !!m.map;
                const lum = m.color ? m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114 : 1;
                const useWall = !hasMap && wallTex && m.transparent !== true && lum > 0.5;
                // Materialien teilen: die Karten bestehen aus hunderten Meshes mit identischen
                // Materialien. Ohne Cache entstehen 800 eigene PBR-Materialien (Shader-Kompilierung,
                // State-Wechsel) und die Framerate bricht ein.
                const key = [
                    hasMap ? m.map.uuid : '-',
                    m.color ? m.color.getHexString() : 'ffffff',
                    m.transparent ? 1 : 0,
                    m.opacity,
                    m.alphaTest,
                    m.side,
                    m.vertexColors ? 1 : 0,
                    m.depthWrite ? 1 : 0,
                    m.alphaMap ? m.alphaMap.uuid : '-',
                    m.emissiveMap ? m.emissiveMap.uuid : '-',
                    useWall ? 'wall' : '-'
                ].join('|');
                const cached = matCache.get(key);
                if (cached) return cached;
                // Lambert statt Standard: matte Waende sehen identisch aus, der Shader ist aber
                // deutlich guenstiger (wichtig fuer integrierte GPUs und Software-Rendering).
                const std = new THREE.MeshLambertMaterial({
                    color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                    map: m.map || null,
                    transparent: m.transparent,
                    opacity: m.opacity,
                    alphaTest: m.alphaTest,
                    vertexColors: m.vertexColors,
                    side: m.side,
                    depthWrite: m.depthWrite,
                    emissive: new THREE.Color(0x000000)
                });
                if (m.map) { m.map.encoding = THREE.sRGBEncoding; m.map.anisotropy = 4; m.map.needsUpdate = true; }
                else if (useWall) {
                    std.map = wallTex;
                    std.color.multiply(wallTint);
                }
                if (m.alphaMap) std.alphaMap = m.alphaMap;
                if (m.emissiveMap) { std.emissiveMap = m.emissiveMap; std.emissive = new THREE.Color(0xffffff); }
                std.name = m.name || '';
                matCache.set(key, std);
                return std;
            }
            if (m.color && entry.brightness && entry.brightness !== 1) m.color.multiplyScalar(entry.brightness);
            m.needsUpdate = true;
            return m;
        });
        o.material = Array.isArray(o.material) ? out : out[0];
    });

    // Große Meshes in Kacheln teilen
    const CELL = entry.chunk || 16;
    const big = [];
    root.traverse((o) => { if (o.isMesh && o.visible && triCount(o) > 1500) big.push(o); });
    if (big.length) {
        const chunks = new THREE.Group();
        chunks.name = 'map-chunks';
        target.add(chunks);
        for (const mesh of big) chunkMesh(mesh, CELL, chunks);
    }
    target.updateMatrixWorld(true);

    const meshes = [];
    target.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });
    bbox = new THREE.Box3();
    meshes.forEach(m => { m.geometry.computeBoundingBox(); bbox.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld)); });
    onProgress(0.93);
    await new Promise(r => setTimeout(r, 0));

    // Kollision
    const t0 = performance.now();
    const colliders = buildColliders(meshes, bbox, entry.voxel || 0.5, entry.wallSlope || 0.7, entry.stepHeight ?? 0.5);
    const size3 = bbox.getSize(new THREE.Vector3());
    // Unsichtbare Außengrenze (hoch und dick), damit man nicht aus der Karte läuft
    const T = 3, H = 150, y0 = bbox.min.y - 20;
    const B = (x0, z0, x1, z1) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y0 + H, z1));
    colliders.push(
        B(bbox.min.x - T - 1, bbox.min.z - T - 1, bbox.max.x + T + 1, bbox.min.z - 1),
        B(bbox.min.x - T - 1, bbox.max.z + 1, bbox.max.x + T + 1, bbox.max.z + T + 1),
        B(bbox.min.x - T - 1, bbox.min.z - 1, bbox.min.x - 1, bbox.max.z + 1),
        B(bbox.max.x + 1, bbox.min.z - 1, bbox.max.x + T + 1, bbox.max.z + 1));
    onProgress(0.97);
    await new Promise(r => setTimeout(r, 0));

    // Spawns: Objekte im Modell > entry.spawns > automatisch
    let spawns = spawnFromNodes.map(s => ({ x: s.x, y: s.y + EYE, z: s.z }));
    if (!spawns.length && Array.isArray(entry.spawns) && entry.spawns.length) spawns = entry.spawns.map(a => ({ x: a[0], y: a[1], z: a[2] }));
    let spawnSource = spawns.length ? 'Modell/Manifest' : 'automatisch';
    if (!spawns.length) spawns = autoSpawns(meshes, bbox, colliders);

    // ---- CS2-Umgebung: Sonne, Himmel, Boden, Nebel ----
    const groundPlane = cs2Environment(adapter, entry, bbox);

    colliders.spawnPoints = spawns;
    colliders.groundMeshes = groundPlane ? meshes.concat([groundPlane]) : meshes;
    colliders.shootBlockers = groundPlane ? meshes.concat([groundPlane]) : meshes;
    colliders.skyboxGroup = null;
    colliders.portalRings = [];
    colliders.groundStepUp = Math.max(0.6, (entry.stepHeight ?? 0.5) + 0.2);               // Boden-Raycast startet nur knapp über den Füßen (sonst steht man in Gebäuden auf dem Dach)
    colliders.killY = bbox.min.y - 40;
    colliders.info = {
        name: entry.name, scale, size: [size3.x, size3.y, size3.z],
        meshes: meshes.length, colliders: colliders.length, voxel: colliders.voxelSize, spawns: spawns.length, spawnSource,
        ms: Math.round(performance.now() - t0)
    };
    console.info('[Karte]', entry.name, colliders.info);
    onProgress(1);
    return colliders;
}

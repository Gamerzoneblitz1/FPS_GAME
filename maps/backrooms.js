// Backrooms — gelbe Büroflure, feuchter Teppich, flackernde Neonröhren.
// Deathmatch-Labyrinth: 31 × 31 Zellen à 3 m (93 × 93 m), 4,5 m hohe Wände und Decke.
// Alles wird hier prozedural gebaut; es gibt keine externen Texturen.

const CELL = 3;
const GRID = 31;
const WALL_H = 4.5;
const HALF = (GRID * CELL) / 2;

let seed = 0x1a2b3c4d;
function rnd() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
}

const worldX = (cx) => cx * CELL - HALF + CELL / 2;
const worldZ = (cz) => cz * CELL - HALF + CELL / 2;

function buildMaze() {
    const g = Array.from({ length: GRID }, () => new Uint8Array(GRID).fill(1));
    const carve = (x, z) => { if (x > 0 && z > 0 && x < GRID - 1 && z < GRID - 1) g[x][z] = 0; };

    const stack = [[1, 1]];
    carve(1, 1);
    while (stack.length) {
        const [x, z] = stack[stack.length - 1];
        const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
        for (let i = dirs.length - 1; i > 0; i--) {
            const j = Math.floor(rnd() * (i + 1));
            const t = dirs[i]; dirs[i] = dirs[j]; dirs[j] = t;
        }
        let moved = false;
        for (const [dx, dz] of dirs) {
            const nx = x + dx, nz = z + dz;
            if (nx <= 0 || nz <= 0 || nx >= GRID - 1 || nz >= GRID - 1) continue;
            if (g[nx][nz] === 0) continue;
            carve(x + dx / 2, z + dz / 2);
            carve(nx, nz);
            stack.push([nx, nz]);
            moved = true;
            break;
        }
        if (!moved) stack.pop();
    }

    // Offene Hallen auflockern: vier Ecken und die Mitte.
    const rooms = [
        [2, 2], [GRID - 6, 2], [2, GRID - 6], [GRID - 6, GRID - 6],
        [Math.floor(GRID / 2) - 2, Math.floor(GRID / 2) - 2]
    ];
    for (const [rx, rz] of rooms) {
        // 6 x 6 offen: die 4 x 4-Halle plus ein Rand, damit der Spawn in der Zellmitte freie Sicht hat.
        for (let x = rx - 1; x <= rx + 4; x++) for (let z = rz - 1; z <= rz + 4; z++) carve(x, z);
    }
    // Zentrale Spawn-Halle: garantiert offen und groß genug für den ersten Blick.
    const mid = Math.floor(GRID / 2);
    for (let x = mid - 4; x <= mid + 4; x++) for (let z = mid - 4; z <= mid + 4; z++) carve(x, z);
    return { g, rooms, mid };
}

function canvasTexture(draw, repeatX, repeatY) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    draw(ctx, 256);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 4;
    return t;
}

function makeWallpaper() {
    return canvasTexture((ctx, S) => {
        ctx.fillStyle = '#c2ae5c';
        ctx.fillRect(0, 0, S, S);
        // Vertikale Bahnen der klassischen Backrooms-Tapete.
        for (let x = 0; x < S; x += 8) {
            ctx.fillStyle = x % 16 === 0 ? 'rgba(150,132,58,0.35)' : 'rgba(230,214,132,0.28)';
            ctx.fillRect(x, 0, 4, S);
        }
        // Feuchtigkeitsflecken und Vergilbung.
        for (let i = 0; i < 26; i++) {
            const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 34;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(96,78,30,0.22)');
            g.addColorStop(1, 'rgba(96,78,30,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        // Abgeplatzte Farbe am unteren Rand.
        ctx.fillStyle = 'rgba(84,70,30,0.35)';
        ctx.fillRect(0, S - 18, S, 18);
    }, 4, 1.5);
}

function makeCarpet() {
    return canvasTexture((ctx, S) => {
        ctx.fillStyle = '#5d4c28';
        ctx.fillRect(0, 0, S, S);
        for (let i = 0; i < 9000; i++) {
            const v = 28 + Math.floor(rnd() * 34);
            ctx.fillStyle = `rgba(${v + 34},${v + 20},${v},0.35)`;
            ctx.fillRect(rnd() * S, rnd() * S, 1.5, 1.5);
        }
        for (let i = 0; i < 14; i++) {
            const x = rnd() * S, y = rnd() * S, r = 12 + rnd() * 40;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(24,18,6,0.35)');
            g.addColorStop(1, 'rgba(24,18,6,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }, 22, 22);
}

function makeCeiling() {
    return canvasTexture((ctx, S) => {
        ctx.fillStyle = '#b9ac72';
        ctx.fillRect(0, 0, S, S);
        ctx.strokeStyle = 'rgba(80,70,34,0.5)';
        ctx.lineWidth = 3;
        for (let p = 0; p <= S; p += 64) {
            ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
        }
        for (let i = 0; i < 18; i++) {
            const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 26;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(86,72,30,0.24)');
            g.addColorStop(1, 'rgba(86,72,30,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }, 12, 12);
}

export function setupMap(scene, adapter = scene) {
    seed = 0x1a2b3c4d; // gleicher Aufbau bei jedem Laden (Kartenwechsel, Reconnect)
    const colliders = [];
    const spawnPoints = [];
    const groundMeshes = [];
    const shootBlockers = [];

    // --- Atmosphäre ---
    scene.background = new THREE.Color(0x1a170c);
    scene.fog = new THREE.FogExp2(0x2a2412, 0.022);
    scene.add(new THREE.AmbientLight(0xb09850, 0.5));
    scene.add(new THREE.HemisphereLight(0xd8c27a, 0x3a3218, 0.28));
    const fill = new THREE.DirectionalLight(0xffe9b8, 0.18);
    fill.position.set(20, 30, 10);
    scene.add(fill);

    // --- Materialien ---
    const wallMat = new THREE.MeshStandardMaterial({ map: makeWallpaper(), roughness: 0.94, metalness: 0.0 });
    const floorMat = new THREE.MeshStandardMaterial({ map: makeCarpet(), roughness: 1.0, metalness: 0.0 });
    const ceilMat = new THREE.MeshStandardMaterial({ map: makeCeiling(), roughness: 0.92, metalness: 0.0 });
    const panelMat = new THREE.MeshStandardMaterial({
        color: 0xfff4c8, emissive: 0xffe9a0, emissiveIntensity: 1.0, roughness: 0.4
    });

    // --- Boden und Decke ---
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GRID * CELL, GRID * CELL), floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    groundMeshes.push(floor);
    shootBlockers.push(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(GRID * CELL, GRID * CELL), ceilMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = WALL_H;
    scene.add(ceiling);
    shootBlockers.push(ceiling);

    // --- Labyrinth ---
    const { g, rooms, mid } = buildMaze();
    const wallCells = [];
    for (let x = 0; x < GRID; x++) {
        for (let z = 0; z < GRID; z++) {
            if (g[x][z] === 1) {
                wallCells.push({ x: worldX(x), z: worldZ(z), cx: x, cz: z });
            }
        }
    }
    const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, WALL_H, CELL), wallMat, wallCells.length);
    const dummy = new THREE.Object3D();
    wallCells.forEach((c, i) => {
        dummy.position.set(c.x, WALL_H / 2, c.z);
        dummy.updateMatrix();
        wallMesh.setMatrixAt(i, dummy.matrix);
        const box = new THREE.Box3();
        box.setFromCenterAndSize(new THREE.Vector3(c.x, WALL_H / 2, c.z), new THREE.Vector3(CELL, WALL_H, CELL));
        colliders.push(box);
    });
    wallMesh.instanceMatrix.needsUpdate = true;
    wallMesh.frustumCulled = false;
    scene.add(wallMesh);
    shootBlockers.push(wallMesh);

    // --- Deckenlampen und Licht ---
    const panels = [];
    for (let x = 1; x < GRID - 1; x++) {
        for (let z = 1; z < GRID - 1; z++) {
            if (g[x][z] !== 0) continue;
            if (x % 5 !== 3 || z % 5 !== 3) continue;
            panels.push({ x: worldX(x), z: worldZ(z) });
        }
    }
    if (panels.length) {
        const panelGeo = new THREE.BoxGeometry(2.4, 0.06, 0.9);
        const panelMesh = new THREE.InstancedMesh(panelGeo, panelMat, panels.length);
        panels.forEach((p, i) => {
            dummy.position.set(p.x, WALL_H - 0.05, p.z);
            dummy.updateMatrix();
            panelMesh.setMatrixAt(i, dummy.matrix);
        });
        panelMesh.instanceMatrix.needsUpdate = true;
        panelMesh.frustumCulled = false;
        scene.add(panelMesh);
    }
    // Nur wenige echte Punktlichter: der Bloom trägt den Rest.
    for (const room of rooms) {
        const lx = worldX(room[0] + 2), lz = worldZ(room[1] + 2);
        const light = new THREE.PointLight(0xffe9b0, 1.8, 22, 2);
        light.position.set(lx, WALL_H - 0.4, lz);
        scene.add(light);
    }
    for (let i = 0; i < panels.length; i += 4) {
        const p = panels[i];
        const light = new THREE.PointLight(0xffdf9a, 0.9, 18, 2);
        light.position.set(p.x, WALL_H - 0.5, p.z);
        scene.add(light);
    }

    // --- Spawnpunkte: eine Quelle für Client und Server (maps/index.json) ---
    // Die Engine setzt die Kamera direkt auf diese Punkte; EYE_HEIGHT_STAND im Spiel ist 2 m.
    const EYE = 2;
    const declared = Array.isArray(adapter.entry && adapter.entry.spawns) ? adapter.entry.spawns : null;
    if (declared) {
        for (const [x, y, z] of declared) spawnPoints.push({ x: Number(x), y: Number(y), z: Number(z) });
    } else {
        spawnPoints.push({ x: worldX(mid), y: EYE, z: worldZ(mid) });
        spawnPoints.push({ x: worldX(mid - 2), y: EYE, z: worldZ(mid + 2) });
        spawnPoints.push({ x: worldX(mid + 2), y: EYE, z: worldZ(mid - 2) });
        for (const [rx, rz] of rooms) {
            // Zellmitte, nicht die Kante zwischen zwei Zellen: sonst steht der Spieler in der Wand.
            const x = worldX(rx + 1), z = worldZ(rz + 1);
            spawnPoints.push({ x, y: EYE, z });
        }
    }

    colliders.spawnPoints = spawnPoints;
    colliders.groundMeshes = groundMeshes;
    colliders.shootBlockers = shootBlockers;
    colliders.skyboxGroup = null;
    colliders.portalRings = [];
    colliders.killY = -8;
    colliders.info = {
        size: [GRID * CELL, WALL_H, GRID * CELL],
        colliders: colliders.length,
        scale: 1,
        spawns: spawnPoints.length,
        spawnSource: 'labyrinth'
    };
    return colliders;
}

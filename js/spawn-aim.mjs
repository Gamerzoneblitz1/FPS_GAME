// Pure spawn-aim helper.
// The caller passes collision boxes as [minX, minY, minZ, maxX, maxY, maxZ].
// The eye ray uses the same axis convention as the camera: yaw 0 looks to -Z,
// yaw 90 looks to -X, yaw 180 looks to +Z.
// The result is a yaw in degrees that looks along the most open line into the map.

const DEG = Math.PI / 180;

function rayBox2D(px, pz, dx, dz, minX, minZ, maxX, maxZ) {
    let tmin = -Infinity;
    let tmax = Infinity;
    if (Math.abs(dx) < 1e-9) {
        if (px < minX || px > maxX) return null;
    } else {
        const a = (minX - px) / dx;
        const b = (maxX - px) / dx;
        tmin = Math.max(tmin, Math.min(a, b));
        tmax = Math.min(tmax, Math.max(a, b));
    }
    if (Math.abs(dz) < 1e-9) {
        if (pz < minZ || pz > maxZ) return null;
    } else {
        const a = (minZ - pz) / dz;
        const b = (maxZ - pz) / dz;
        tmin = Math.max(tmin, Math.min(a, b));
        tmax = Math.min(tmax, Math.max(a, b));
    }
    if (tmax < 0 || tmin > tmax) return null;
    return tmin > 0.02 ? tmin : 0;
}

// Distance in metres from (x, z, eyeY) to the first wall along yawDeg.
// A wall that is below or above the eye does not block the view.
export function clearAtYaw(x, z, eyeY, yawDeg, boxes, maxRange = 80) {
    const rad = yawDeg * DEG;
    const dx = -Math.sin(rad);
    const dz = -Math.cos(rad);
    let best = maxRange;
    for (const b of boxes) {
        if (!Array.isArray(b) || b.length < 6) continue;
        if (eyeY < b[1] - 0.02 || eyeY > b[4] + 0.02) continue;
        const t = rayBox2D(x, z, dx, dz, b[0], b[2], b[3], b[5]);
        if (t !== null && t > 0.02 && t < best) best = t;
    }
    return best;
}

function boxCenter(boxes) {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const b of boxes) {
        if (!Array.isArray(b) || b.length < 6) continue;
        if (b[0] < minX) minX = b[0];
        if (b[2] < minZ) minZ = b[2];
        if (b[3] > maxX) maxX = b[3];
        if (b[5] > maxZ) maxZ = b[5];
    }
    if (!Number.isFinite(minX)) return { x: 0, z: 0 };
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

// 3D segment against an axis-aligned box. Used to verify that the look-at
// point is visible and not hidden behind a wall.
function segmentHitsBox3D(x0, y0, z0, x1, y1, z1, b) {
    const p = [x0, y0, z0];
    const d = [x1 - x0, y1 - y0, z1 - z0];
    const lo = [b[0], b[1], b[2]];
    const hi = [b[3], b[4], b[5]];
    let tmin = 0, tmax = 1;
    for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) {
            if (p[a] < lo[a] || p[a] > hi[a]) return false;
        } else {
            const t1 = (lo[a] - p[a]) / d[a];
            const t2 = (hi[a] - p[a]) / d[a];
            tmin = Math.max(tmin, Math.min(t1, t2));
            tmax = Math.min(tmax, Math.max(t1, t2));
            if (tmin > tmax) return false;
        }
    }
    return tmin < 0.999;
}

// Choose a yaw for a spawn point. The score favours a clear centre ray, a
// readable side corridor (±cone) and looking towards the map centre.
export function aimYawForSpawn(x, z, eyeY, boxes, options = {}) {
    if (!Array.isArray(boxes) || boxes.length === 0) return 0;
    const step = Number(options.step) || 5;
    const cone = Number(options.cone) || 10;
    const maxRange = Number(options.maxRange) || 80;
    const centreBonus = options.centreBonus ?? 2.0;
    const sideBonus = options.sideBonus ?? 0.2;
    const centre = boxCenter(boxes);
    const toCentre = Math.atan2(-(centre.x - x), -(centre.z - z)) / DEG;

    let bestYaw = 0;
    let bestScore = -Infinity;
    for (let deg = 0; deg < 360; deg += step) {
        const clear = clearAtYaw(x, z, eyeY, deg, boxes, maxRange);
        const left = clearAtYaw(x, z, eyeY, deg - cone, boxes, maxRange);
        const right = clearAtYaw(x, z, eyeY, deg + cone, boxes, maxRange);
        const side = Math.min(left, right);
        const align = 0.5 + 0.5 * Math.cos((deg - toCentre) * DEG);
        const score = clear + sideBonus * Math.min(side, 12) + centreBonus * align;
        if (score > bestScore + 1e-9) {
            bestScore = score;
            bestYaw = deg;
        }
    }
    return bestYaw;
}

// Full spawn aim: a yaw into the open part of the map plus a downward pitch
// towards a map-floor point. The 3D segment is checked so the crosshair lands
// on visible map geometry, not on sky or a wall right in front of the camera.
export function aimForSpawn(x, z, eyeY, boxes, options = {}) {
    const yaw = aimYawForSpawn(x, z, eyeY, boxes, options);
    if (!Array.isArray(boxes) || boxes.length === 0) {
        return { yaw, pitch: 0, targetX: x, targetY: eyeY, targetZ: z, clear: 0 };
    }
    const eyeHeight = options.eyeHeight ?? 2;
    const maxDistance = options.targetDistance ?? 20;
    const centre = boxCenter(boxes);
    const centreDistance = Math.hypot(centre.x - x, centre.z - z);
    const targetDistance = Math.max(3, Math.min(maxDistance, centreDistance || maxDistance));
    const feetY = eyeY - eyeHeight;
    const rad = yaw * DEG;
    const dx = -Math.sin(rad);
    const dz = -Math.cos(rad);
    let dist = targetDistance;
    for (; dist >= 3; dist -= 0.5) {
        const tx = x + dx * dist;
        const tz = z + dz * dist;
        let blocked = false;
        for (const b of boxes) {
            if (!Array.isArray(b) || b.length < 6) continue;
            if (segmentHitsBox3D(x, eyeY, z, tx, feetY, tz, b)) { blocked = true; break; }
        }
        if (!blocked) break;
    }
    if (dist < 3) dist = 3;
    const targetX = x + dx * dist;
    const targetZ = z + dz * dist;
    const pitch = Math.atan2(feetY - eyeY, dist) / DEG;
    return { yaw, pitch, targetX, targetY: feetY, targetZ, clear: clearAtYaw(x, z, eyeY, yaw, boxes, options.maxRange) };
}

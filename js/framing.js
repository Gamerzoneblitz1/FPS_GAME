// framing.js — Kamera-Fit und Zentrierung für die 3D-Vorschau.
// Der Fit benutzt die Modell-Box und die tatsächliche Drehung (Euler XYZ, wie Object3D.rotation):
// Für jede Box-Ecke gilt |x| <= (d - z) * tanH und |y| <= (d - z) * tanV. Daraus folgt der nötige
// Kameraabstand direkt; die Perspektive (nahe Spitze) ist enthalten. Die Hände zählen mit, damit
// die Faust nicht angeschnitten wird; die Waffe bleibt aber das Zentrum der Komposition.
export const WEAPON_PITCH = 0.12;   // Waffen kippen in der Vorschau leicht nach vorn

export function modelFit(obj) {
    const body = new THREE.Box3();
    obj.traverse((o) => {
        if (!o.isMesh) return;
        for (let p = o; p; p = p.parent) if (p.userData && p.userData.hands) return;
        body.expandByObject(o);
    });
    const all = new THREE.Box3().setFromObject(obj);
    if (body.isEmpty()) body.copy(all);
    const center = body.getCenter(new THREE.Vector3());
    const half = new THREE.Vector3(
        Math.max(all.max.x - center.x, center.x - all.min.x),
        Math.max(all.max.y - center.y, center.y - all.min.y),
        Math.max(all.max.z - center.z, center.z - all.min.z)
    );
    return { center, half };
}

// Zentriert das Objekt über einen Wrap (obj.position bleibt 0, damit die Figuren-Animation den
// Versatz nicht als Laufbewegung deutet) und gibt die halbe Fit-Box inklusive Händen zurück.
export function centerObject(obj, wrap) {
    if (obj.parent) obj.parent.remove(obj);
    obj.position.set(0, 0, 0);
    obj.updateMatrixWorld(true);
    const { center, half } = modelFit(obj);
    wrap.position.copy(center).negate();
    wrap.add(obj);
    return half;
}

export function fitDistance(half, yaw, pitch, fov, aspect, margin = 1.1) {
    const tanV = Math.tan(fov * Math.PI / 360), tanH = tanV * aspect;
    const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, 0));
    const p = new THREE.Vector3();
    let d = 0.3;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        p.set(sx * half.x, sy * half.y, sz * half.z).applyMatrix4(rot);
        d = Math.max(d, p.z + Math.max(Math.abs(p.x) * margin / tanH, Math.abs(p.y) * margin / tanV));
    }
    return d;
}

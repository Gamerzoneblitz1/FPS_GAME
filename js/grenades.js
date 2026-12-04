// grenades.js — Werte und reine Helfer für die Granaten (HE, Blitz, Rauch).
//
// WICHTIG: server.js liest die Tabelle GRENADES (genau wie WEAPON_CONFIGS) für die
// Anti-Cheat-Prüfung. Deshalb bleibt GRENADES ein reines Datenobjekt (nur Zahlen/Text,
// keine Funktionen) und die Werte müssen zu FALLBACK_GRENADES in server.js passen.

export const GRENADES = {
    he:    { name: 'HE-Granate',   price: 300, fuse: 1.6, radius: 9, damage: 98, max: 1 },
    flash: { name: 'Blendgranate', price: 200, fuse: 1.5, radius: 8, damage: 0,  max: 2 },
    smoke: { name: 'Rauchgranate', price: 300, fuse: 2.0, radius: 4, damage: 0,  max: 1 }
};

export const NADE_KEYS = ['he', 'flash', 'smoke'];
export const NADE_ICONS = { he: '💥', flash: '⚡', smoke: '💨' };
export const MAX_THROW_DIST = 45;   // weiter als 45 m wirft niemand (der Server prüft dasselbe)

export const emptyNades = () => ({ he: 0, flash: 0, smoke: 0 });

export const nadeMax = (type) => (GRENADES[type] ? GRENADES[type].max : 0);

export function nadeCanBuy(nades, type) {
    const g = GRENADES[type];
    return !!g && ((nades && nades[type]) || 0) < g.max;
}

// Wurfende in Blickrichtung, wenn der Strahl nichts trifft; nie weiter als MAX_THROW_DIST.
export function nadeThrowEnd(start, dir, maxDist = 25) {
    const len = Math.hypot(dir.x, dir.y, dir.z);
    const reach = Math.max(0, Math.min(MAX_THROW_DIST, maxDist));
    if (!(len > 0) || !(reach > 0)) return { x: start.x, y: start.y, z: start.z };
    return {
        x: start.x + (dir.x / len) * reach,
        y: start.y + (dir.y / len) * reach,
        z: start.z + (dir.z / len) * reach
    };
}

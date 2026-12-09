// spray.js — feste Rückstoßmuster für Dauerfeuer. Kein Zufall: Jede Waffe zieht
// beim Halten der Feuertaste dieselbe Bahn. Schuss 0 ist immer exakt auf dem Visier.
// x = rechts, y = hoch (Grad). Die Muster steigen schnell an und pendeln danach
// sanft nach links/rechts; wer die Maus mitzieht, bleibt im Ziel.
const DEG = Math.PI / 180;

// Ein eigener Satz Werte pro Waffe. climb = maximale Höhe, sway = seitliche Weite,
// period = Länge einer Links-rechts-Runde, wobble = kleine schnelle Korrektur.
const PATTERNS = {
    ak47:   { climb: 4.40, sway: 1.55, period: 10.5, phase: 0.20, wobble: 0.55, wobbleRate: 1.70 },
    deagle: { climb: 2.75, sway: 0.55, period: 7.0,  phase: 0.10, wobble: 0.16, wobbleRate: 1.50 },
    mp5:    { climb: 2.40, sway: 0.80, period: 8.5,  phase: 2.00, wobble: 0.24, wobbleRate: 1.15 },
    r8:     { climb: 2.90, sway: 0.50, period: 6.5,  phase: 1.40, wobble: 0.18, wobbleRate: 1.60 },
    glock:  { climb: 1.65, sway: 0.38, period: 6.2,  phase: 0.80, wobble: 0.12, wobbleRate: 1.90 },
    usp:    { climb: 1.50, sway: 0.30, period: 7.2,  phase: 1.60, wobble: 0.08, wobbleRate: 2.10 },
    p250:   { climb: 1.80, sway: 0.40, period: 5.8,  phase: 0.40, wobble: 0.13, wobbleRate: 1.75 },
    m4a4:   { climb: 3.25, sway: 0.95, period: 12.5, phase: 1.00, wobble: 0.30, wobbleRate: 1.30 },
    m4a1s:  { climb: 3.00, sway: 0.85, period: 14.0, phase: 0.60, wobble: 0.24, wobbleRate: 1.45 },
    galil:  { climb: 4.00, sway: 1.30, period: 9.5,  phase: 2.40, wobble: 0.48, wobbleRate: 1.55 },
    aug:    { climb: 3.10, sway: 0.75, period: 13.5, phase: 1.90, wobble: 0.20, wobbleRate: 1.20 },
    sg553:  { climb: 3.40, sway: 0.90, period: 12.0, phase: 0.30, wobble: 0.30, wobbleRate: 1.50 },
    mac10:  { climb: 2.70, sway: 0.90, period: 7.5,  phase: 2.60, wobble: 0.30, wobbleRate: 1.05 },
    mp9:    { climb: 2.30, sway: 0.70, period: 8.8,  phase: 1.20, wobble: 0.20, wobbleRate: 1.25 },
    p90:    { climb: 2.20, sway: 0.65, period: 9.2,  phase: 0.50, wobble: 0.18, wobbleRate: 1.35 }
};

export const SPRAY_PATTERNS = Object.keys(PATTERNS);
export const SPRAY_RESET_SECONDS = 0.35;

// Eine Pause muss länger als der Feuerabstand sein, sonst würde z.B. der R8
// (0,5 s Cooldown) sein Muster vor jedem Schuss zurücksetzen.
export function sprayResetFor(fireCooldown) {
    const cd = Number.isFinite(fireCooldown) && fireCooldown > 0 ? fireCooldown : 0;
    return Math.max(SPRAY_RESET_SECONDS, cd + 0.02);
}

// Offset in Radiant für Schuss Nummer `shot` (0 = erster Schuss).
export function sprayOffset(pattern, shot) {
    const p = PATTERNS[pattern];
    if (!p || !Number.isFinite(shot) || shot <= 0) return { x: 0, y: 0 };
    const i = Math.floor(shot);
    const rise = 1 - Math.exp(-i / 3.2);
    const settle = Math.min(1, i / 4);
    const sway = p.sway * Math.sin((i / p.period) * Math.PI * 2 + p.phase) * settle;
    const wobble = p.wobble * Math.sin(i * p.wobbleRate + p.phase * 2) * Math.min(1, i / 6);
    return { x: (sway + wobble) * DEG, y: p.climb * rise * DEG };
}

// Hält Schusszähler und aktuellen Offset. fire() wird nur nach einem echten Schuss
// aufgerufen; reset() bei Nachladen, Waffenwechsel, Respawn und leerem Magazin.
export class SprayState {
    constructor(pattern, resetSeconds = SPRAY_RESET_SECONDS) {
        this.pattern = pattern;
        this.resetSeconds = Number.isFinite(resetSeconds) ? Math.max(0.05, resetSeconds) : SPRAY_RESET_SECONDS;
        this.shot = 0;
        this.x = 0;
        this.y = 0;
        this.lastShotTime = -Infinity;
    }

    reset() {
        this.shot = 0;
        this.x = 0;
        this.y = 0;
    }

    fire(now = performance.now() / 1000) {
        if (now - this.lastShotTime > this.resetSeconds) this.shot = 0;
        this.lastShotTime = now;
        const off = sprayOffset(this.pattern, this.shot);
        this.x = off.x;
        this.y = off.y;
        this.shot += 1; // kein Deckel: auch das 50-Schuss-Magazin der P90 läuft weiter
    }
}

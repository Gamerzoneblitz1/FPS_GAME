// audio.js — alle Sounds werden live per Web Audio API synthetisiert (keine Audiodateien nötig,
// nichts zum Hochladen/Laden). Browser erlauben Audio erst nach einer Nutzeraktion: der Kontext
// wird deshalb beim ersten Klick/Tastendruck erzeugt bzw. fortgesetzt (initAudio()).
//
// Lautstärke + Stumm werden in localStorage gespeichert ('nv_audio').

const STORE_KEY = 'nv_audio';

let ctx = null;
let master = null;
let noiseBuf = null;
let reverb = null;
let volume = 0.7;
let muted = false;

try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) {
        if (Number.isFinite(saved.volume)) volume = Math.min(1, Math.max(0, saved.volume));
        muted = !!saved.muted;
    }
} catch (e) { /* kein localStorage -> Standardwerte */ }

function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ volume, muted })); } catch (e) { /* ignorieren */ }
}

export function getVolume() { return volume; }
export function isMuted() { return muted; }
export function setVolume(v) {
    volume = Math.min(1, Math.max(0, v));
    if (master) master.gain.value = muted ? 0 : volume;
    save();
}
export function setMuted(m) {
    muted = !!m;
    if (master) master.gain.value = muted ? 0 : volume;
    save();
}

// Audio-Kontext beim ersten Nutzer-Input erzeugen/fortsetzen (Autoplay-Regeln von Chrome/Safari/Firefox)
export function initAudio() {
    const unlock = () => {
        if (!ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = muted ? 0 : volume;
            // Kompressor verhindert Übersteuern, wenn viele Sounds gleichzeitig laufen (Dauerfeuer + Treffer ...)
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.ratio.value = 6;
            master.connect(comp);
            comp.connect(ctx.destination);

            // 1 Sekunde weißes Rauschen, wird für alle Rausch-Sounds wiederverwendet
            noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

            // Kurzer Raumhall (prozedural, keine Audiodatei): gibt Schüssen einen Hallfahne.
            const irLen = Math.floor(ctx.sampleRate * 1.1);
            const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
            for (let ch = 0; ch < 2; ch++) {
                const data = ir.getChannelData(ch);
                for (let i = 0; i < irLen; i++) {
                    const p = i / irLen;
                    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - p, 2.6);
                }
            }
            reverb = ctx.createConvolver();
            reverb.buffer = ir;
            const wetGain = ctx.createGain();
            wetGain.gain.value = 0.55;
            reverb.connect(wetGain);
            wetGain.connect(master);
        }
        if (ctx.state === 'suspended') ctx.resume();
    };
    ['pointerdown', 'mousedown', 'keydown', 'touchstart'].forEach(ev =>
        document.addEventListener(ev, unlock, { passive: true }));
}

function ready() { return ctx && ctx.state === 'running'; }
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- Bausteine ----------

// Hüllkurve: schneller Anstieg, dann exponentieller Abfall auf Stille
function envelope(g, t, attack, dur, peak) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

// Ton mit Frequenzverlauf f0 -> f1
function tone(out, t0, { type = 'sine', f0, f1 = f0, dur = 0.1, gain = 0.3, attack = 0.002 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    envelope(g, t0, attack, dur, gain);
    o.connect(g); g.connect(out);
    o.start(t0); o.stop(t0 + dur + 0.02);
}

// Rauschstoß durch Filter (bandpass/lowpass/highpass), optional mit Frequenzverlauf
function noise(out, t0, { filter = 'bandpass', f0 = 1500, f1 = f0, q = 1, dur = 0.1, gain = 0.4, attack = 0.001 }) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    envelope(g, t0, attack, dur, gain);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.02);
}

// Ziel für entfernte Geräusche: Lautstärke, Stereo-Position und Dumpfheit nach Entfernung
function spatialOut(gain, pan, lowpassHz) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lowpassHz;
    const g = ctx.createGain();
    g.gain.value = gain;
    lp.connect(g);
    if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        g.connect(p); p.connect(master);
    } else {
        g.connect(master);
    }
    return lp;
}

// ---------- Waffen ----------

// Schuss-Profile in der Reihenfolge von WEAPON_CONFIGS (js/weapon.js).
// crack = Überschallknall [Hz, Gain, Dauer]; blast = Mündungsdruck [f0, f1, Dauer, Gain, Q];
// body = Druckwelle im Körper [f0, f1, Gain, Dauer]; mech = Mechanik [Hz, Gain, Verzögerung];
// tail = Umgebungs-Echo [Gain, Dauer]; wet = Hallanteil; loud = Lautstärke für ferne Schüsse.
const SHOT_PROFILES = [
    { crack: [4700, 0.5, 0.028], blast: [1250, 240, 0.26, 0.9, 0.7], body: [142, 40, 1.0, 0.24], mech: [2300, 0.4, 0.016], tail: [0.42, 0.5], wet: 0.9, loud: 1.2 },   // AK-47
    { crack: [3900, 0.7, 0.035], blast: [900, 190, 0.34, 1.0, 0.8], body: [120, 33, 1.2, 0.3], mech: [1900, 0.5, 0.02], tail: [0.55, 0.62], wet: 1, loud: 1.25 },     // Desert Eagle
    { crack: [3300, 0.75, 0.05], blast: [700, 150, 0.55, 1.0, 0.7], body: [95, 26, 1.35, 0.5], bolt: 0.34, tail: [0.7, 0.85], wet: 1.2, loud: 1.5 },                    // AWP
    { suppressed: true, blast: [1500, 400, 0.1, 0.5, 1.1], body: [190, 60, 0.5, 0.11], mech: [1800, 0.25, 0.03], tail: [0.12, 0.16], wet: 0.35, loud: 0.8 },           // MP5-SD
    { crack: [2800, 0.4, 0.03], blast: [950, 170, 0.4, 1.1, 0.7], body: [105, 30, 1.2, 0.34], pump: [[0.34, 0.38], [0.52, 0.42]], tail: [0.5, 0.55], wet: 0.9, loud: 1.35 }, // Nova
    { crack: [3500, 0.75, 0.04], blast: [850, 180, 0.32, 1.0, 0.8], body: [110, 30, 1.15, 0.3], mech: [2000, 0.45, 0.02], tail: [0.55, 0.62], wet: 1.1, loud: 1.25 },  // R8 Revolver
    null, // Knife hat einen eigenen Luftzug
    { crack: [5200, 0.35, 0.022], blast: [1700, 360, 0.13, 0.55, 0.9], body: [230, 70, 0.5, 0.1], mech: [3000, 0.28, 0.02], tail: [0.22, 0.28], wet: 0.55, loud: 0.9 },   // Glock-18
    { suppressed: true, blast: [1800, 500, 0.09, 0.45, 1.2], body: [230, 80, 0.42, 0.09], mech: [2400, 0.22, 0.026], tail: [0.1, 0.14], wet: 0.3, loud: 0.75 },          // USP-S
    { crack: [4600, 0.42, 0.026], blast: [1350, 280, 0.2, 0.7, 0.85], body: [175, 48, 0.75, 0.16], mech: [2500, 0.34, 0.02], tail: [0.32, 0.4], wet: 0.75, loud: 1.05 }, // P250
    { crack: [5400, 0.55, 0.026], blast: [1450, 280, 0.22, 0.8, 0.75], body: [160, 45, 0.85, 0.19], mech: [2600, 0.4, 0.015], tail: [0.38, 0.45], wet: 0.85, loud: 1.1 }, // M4A4
    { suppressed: true, blast: [1600, 380, 0.13, 0.55, 1.0], body: [165, 50, 0.65, 0.15], mech: [2200, 0.26, 0.024], tail: [0.16, 0.22], wet: 0.4, loud: 0.85 },         // M4A1-S
    { crack: [4800, 0.44, 0.026], blast: [1300, 250, 0.2, 0.75, 0.8], body: [150, 42, 0.8, 0.18], mech: [2350, 0.38, 0.018], tail: [0.3, 0.38], wet: 0.75, loud: 1.05 }, // Galil AR
    { crack: [5600, 0.55, 0.025], blast: [1500, 300, 0.22, 0.8, 0.75], body: [165, 48, 0.85, 0.18], mech: [2700, 0.36, 0.016], tail: [0.36, 0.44], wet: 0.85, loud: 1.1 }, // AUG
    { crack: [4300, 0.52, 0.03], blast: [1150, 230, 0.25, 0.85, 0.75], body: [130, 38, 0.95, 0.21], mech: [2150, 0.4, 0.018], tail: [0.4, 0.48], wet: 0.9, loud: 1.15 },  // SG 553
    { crack: [5800, 0.35, 0.02], blast: [1850, 420, 0.11, 0.6, 0.9], body: [220, 65, 0.5, 0.1], mech: [3200, 0.3, 0.014], tail: [0.2, 0.26], wet: 0.5, loud: 0.95 },      // MAC-10
    { crack: [6200, 0.34, 0.018], blast: [2000, 480, 0.1, 0.58, 1.0], body: [245, 75, 0.46, 0.09], mech: [3400, 0.3, 0.012], tail: [0.18, 0.24], wet: 0.5, loud: 0.95 }, // MP9
    { crack: [5400, 0.38, 0.022], blast: [1650, 360, 0.13, 0.65, 0.85], body: [200, 58, 0.58, 0.12], mech: [2900, 0.32, 0.015], tail: [0.24, 0.3], wet: 0.6, loud: 1.0 },  // P90
    { crack: [2700, 0.4, 0.028], blast: [1050, 200, 0.34, 1.05, 0.75], body: [118, 34, 1.1, 0.28], pump: [[0.2, 0.34], [0.34, 0.38]], tail: [0.45, 0.5], wet: 0.85, loud: 1.3 }, // XM1014
    { crack: [3700, 0.65, 0.04], blast: [850, 190, 0.42, 0.95, 0.75], body: [110, 32, 1.15, 0.34], bolt: 0.3, tail: [0.6, 0.7], wet: 1.05, loud: 1.35 }                   // SSG 08
];

function shotSound(out, t, weaponIndex, wet = 0.5) {
    if (weaponIndex === 6) {            // Messer: Luftzug + Metallstreifen
        const v = rnd(0.9, 1.1);
        noise(out, t, { filter: 'highpass', f0: 1700 * v, dur: 0.18, gain: 0.5, attack: 0.01 });
        noise(out, t + 0.04, { filter: 'bandpass', f0: 850 * v, q: 0.7, dur: 0.13, gain: 0.38 });
        return;
    }
    const p = SHOT_PROFILES[weaponIndex] || SHOT_PROFILES[0];
    const v = rnd(0.94, 1.06);          // leichte Variation gegen "Maschinen-Sound"
    const bus = ctx.createGain();
    bus.connect(out);
    if (reverb && wet > 0) {
        const send = ctx.createGain();
        send.gain.value = Math.min(1.6, wet * p.wet);
        bus.connect(send);
        send.connect(reverb);
    }
    // 1. Überschallknall: sehr kurz und hell. Schalldämpfer haben keinen.
    if (p.crack) noise(bus, t, { filter: 'highpass', f0: p.crack[0] * v, dur: p.crack[2], gain: p.crack[1], attack: 0.0006 });
    if (p.suppressed) noise(bus, t, { filter: 'bandpass', f0: 1300 * v, q: 0.7, dur: 0.08, gain: 0.16, attack: 0.004 });
    // 2. Mündungsdruck: breites Rauschen, dessen Filter steil nach unten läuft.
    noise(bus, t, { filter: 'lowpass', f0: p.blast[0] * v, f1: p.blast[1], q: p.blast[4], dur: p.blast[2], gain: p.blast[3], attack: 0.0012 });
    // 3. Körperdruck: tiefer Sinus plus Triangle-Oberton.
    tone(bus, t, { f0: p.body[0] * v, f1: p.body[1], dur: p.body[3], gain: p.body[2] });
    tone(bus, t, { type: 'triangle', f0: p.body[0] * 1.55 * v, f1: p.body[1] * 1.3, dur: p.body[3] * 0.62, gain: p.body[2] * 0.34 });
    // 4. Mechanik: Verschluss und Auswurf.
    if (p.mech) {
        noise(bus, t + p.mech[2], { filter: 'bandpass', f0: p.mech[0] * v, q: 3.2, dur: 0.026, gain: p.mech[1] });
        noise(bus, t + p.mech[2] + 0.035, { filter: 'highpass', f0: p.mech[0] * 0.6, dur: 0.018, gain: p.mech[1] * 0.45 });
    }
    // 5. Umgebung: zwei weiche, tiefe Echos.
    if (p.tail) {
        noise(bus, t + 0.075, { filter: 'lowpass', f0: 700 * v, f1: 240, dur: p.tail[1] * 0.7, gain: p.tail[0] * 0.5 });
        noise(bus, t + 0.18, { filter: 'lowpass', f0: 480, f1: 180, dur: p.tail[1], gain: p.tail[0] * 0.35 });
        noise(bus, t + 0.34, { filter: 'lowpass', f0: 340, f1: 140, dur: p.tail[1] * 1.15, gain: p.tail[0] * 0.22 });
    }
    if (p.pump) for (const [d, g] of p.pump) {
        noise(bus, t + d, { filter: 'bandpass', f0: 2100 * v, q: 1.8, dur: 0.03, gain: g });
        noise(bus, t + d + 0.055, { f0: 1400, q: 1.4, dur: 0.025, gain: g * 0.6 });
    }
    if (p.bolt) {
        noise(bus, t + p.bolt, { filter: 'bandpass', f0: 2600 * v, q: 2.2, dur: 0.035, gain: 0.35 });
        noise(bus, t + p.bolt + 0.09, { filter: 'bandpass', f0: 1800, q: 1.6, dur: 0.03, gain: 0.3 });
    }
}

export function playShot(weaponIndex) {
    if (!ready()) return;
    shotSound(master, ctx.currentTime, weaponIndex, 0.5);
}

// Fremder Schuss: leiser/dumpfer mit Entfernung und links/rechts nach Richtung.
// pos = {x,y,z} Mündung des Schützen, camera = Kamera des Hörers
export function playShotRemote(weaponIndex, pos, camera) {
    if (!ready() || !pos || !camera) return;
    const rx = pos.x - camera.position.x, ry = pos.y - camera.position.y, rz = pos.z - camera.position.z;
    const dist = Math.hypot(rx, ry, rz);
    if (dist > 260) return; // zu weit: unhörbar
    const e = camera.matrixWorld.elements; // erste Spalte = Rechts-Vektor der Kamera
    const pan = dist > 0.01 ? Math.max(-0.9, Math.min(0.9, (rx * e[0] + ry * e[1] + rz * e[2]) / dist)) : 0;
    const loud = SHOT_PROFILES[weaponIndex]?.loud ?? 1;
    const gain = loud / (1 + Math.pow(dist / 22, 1.5));
    const lp = Math.max(700, 16000 / (1 + dist / 18));
    shotSound(spatialOut(gain, pan, lp), ctx.currentTime, weaponIndex, 0.55 / (1 + dist / 25));
}

export function playDry() {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(master, t, { filter: 'bandpass', f0: 2600, q: 2.2, dur: 0.018, gain: 0.42 });
    noise(master, t + 0.045, { filter: 'bandpass', f0: 1800, q: 2.0, dur: 0.02, gain: 0.3 });
    tone(master, t + 0.005, { f0: 160, f1: 90, dur: 0.03, gain: 0.18 });
}

// stage: 'out' (Magazin raus), 'in' (Magazin rein), 'bolt' (durchladen)
export function playReload(stage, weaponIndex = 0) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const heavy = [1, 1, 0.8, 1.05, 0.82, 0.88][weaponIndex] ?? 1; // schwere Waffen tiefer/dumpfer
    if (stage === 'out') {
        noise(master, t, { filter: 'bandpass', f0: 3000 * heavy, q: 2.4, dur: 0.025, gain: 0.5 });   // Magazintaste
        noise(master, t + 0.03, { f0: 1500 * heavy, f1: 650, q: 0.9, dur: 0.13, gain: 0.3 });      // Magazin gleitet raus
        tone(master, t + 0.03, { f0: 210 * heavy, f1: 95, dur: 0.08, gain: 0.4 });
        noise(master, t + 0.19, { filter: 'lowpass', f0: 900, dur: 0.06, gain: 0.2 });              // Magazin fällt
    } else if (stage === 'in') {
        noise(master, t, { filter: 'bandpass', f0: 2100 * heavy, q: 2.0, dur: 0.03, gain: 0.55 });
        tone(master, t, { f0: 175 * heavy, f1: 80, dur: 0.1, gain: 0.75 });
        tone(master, t, { type: 'triangle', f0: 1350 * heavy, f1: 700, dur: 0.05, gain: 0.18 });   // Metallring
        noise(master, t + 0.07, { filter: 'bandpass', f0: 2600 * heavy, q: 2.6, dur: 0.022, gain: 0.4 }); // Einrasten
    } else {
        noise(master, t, { filter: 'bandpass', f0: 3200 * heavy, q: 2.8, dur: 0.022, gain: 0.5 });
        tone(master, t, { type: 'triangle', f0: 900 * heavy, f1: 520, dur: 0.03, gain: 0.14 });
        noise(master, t + 0.09, { filter: 'bandpass', f0: 2400 * heavy, q: 2.2, dur: 0.03, gain: 0.58 });
        tone(master, t + 0.09, { type: 'triangle', f0: 620 * heavy, f1: 380, dur: 0.045, gain: 0.16 });
        noise(master, t + 0.16, { filter: 'bandpass', f0: 3000 * heavy, q: 2.5, dur: 0.02, gain: 0.32 });
    }
}

// Waffe ziehen: Luftzug + metallisches Einrasten
export function playDraw(weaponIndex = 0) {
    if (!ready()) return;
    const t = ctx.currentTime;
    const dur = [0.2, 0.15, 0.26, 0.17, 0.24, 0.2][weaponIndex] ?? 0.2;
    noise(master, t, { f0: 400, f1: 1900, q: 0.7, dur, gain: 0.22, attack: 0.05 });
    const tc = t + dur * 0.85;
    noise(master, tc, { f0: weaponIndex === 2 ? 1800 : 2800, q: 1.4, dur: 0.03, gain: 0.5 });
    tone(master, tc, { type: 'square', f0: 520, f1: 300, dur: 0.04, gain: 0.12 });
}

// ---------- Feedback ----------

export function playHitMarker() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { type: 'triangle', f0: 1800, f1: 2500, dur: 0.06, gain: 0.35 });
}

export function playKill() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { type: 'sine', f0: 880, dur: 0.14, gain: 0.4 });
    tone(master, t + 0.09, { type: 'sine', f0: 1320, dur: 0.22, gain: 0.4 });
    tone(master, t + 0.09, { type: 'triangle', f0: 2640, dur: 0.18, gain: 0.12 });
}

export function playHurt() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { f0: 125, f1: 50, dur: 0.16, gain: 0.75 });
    noise(master, t, { filter: 'lowpass', f0: 700, f1: 250, dur: 0.14, gain: 0.5 });
}

export function playDeath() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { type: 'sawtooth', f0: 420, f1: 55, dur: 0.85, gain: 0.35 });
    noise(master, t, { filter: 'lowpass', f0: 900, f1: 150, dur: 0.7, gain: 0.5 });
}

// Heilspritze: Klick, dann aufsteigende Töne
export function playHeal() {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(master, t, { f0: 3500, q: 1.5, dur: 0.03, gain: 0.45 });
    [520, 660, 880, 1320].forEach((f, i) => {
        tone(master, t + 0.08 + i * 0.07, { type: 'sine', f0: f, dur: 0.22, gain: 0.26 });
    });
}

// Granaten: Wurf, Explosion, Rauch und Blitz
// strength = 0..1 (Lautstärke nach Entfernung zum Hörer)
export function playNadeThrow() {
    if (!ready()) return;
    noise(master, ctx.currentTime, { f0: 700, f1: 1800, q: 0.8, dur: 0.18, gain: 0.18, attack: 0.02 });
}

export function playExplosion(strength = 1) {
    if (!ready()) return;
    const t = ctx.currentTime, v = Math.max(0.15, Math.min(1, strength));
    noise(master, t, { filter: 'lowpass', f0: 900, f1: 180, dur: 0.9, gain: 0.9 * v, attack: 0.005 });
    tone(master, t, { f0: 95, f1: 25, dur: 1.1, gain: 1.0 * v });
    tone(master, t, { type: 'sawtooth', f0: 220, f1: 40, dur: 0.6, gain: 0.28 * v });
    noise(master, t + 0.05, { f0: 2400, q: 0.7, dur: 0.5, gain: 0.22 * v, attack: 0.02 }); // Splitter
}

export function playSmoke() {
    if (!ready()) return;
    noise(master, ctx.currentTime, { filter: 'highpass', f0: 1400, f1: 2600, dur: 1.6, gain: 0.16, attack: 0.2 });
}

export function playFlashBang() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { type: 'sine', f0: 5200, f1: 3600, dur: 0.8, gain: 0.18 });
    noise(master, t, { filter: 'highpass', f0: 5000, dur: 0.35, gain: 0.2 });
}

// Level-Up: aufsteigender Dur-Akkord mit Glanz
export function playLevelUp() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { type: 'triangle', f0: 130, f1: 130, dur: 0.9, gain: 0.3 });
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
        tone(master, t + i * 0.09, { type: 'sine', f0: f, dur: 0.5, gain: 0.3 });
        tone(master, t + i * 0.09, { type: 'triangle', f0: f * 2, dur: 0.3, gain: 0.08 });
    });
    noise(master, t + 0.35, { filter: 'highpass', f0: 5000, dur: 0.6, gain: 0.12, attack: 0.1 });
}

// ---------- Bewegung ----------

export function playFootstep(strength = 0.7) {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(master, t, { filter: 'lowpass', f0: rnd(380, 640), q: 0.7, dur: 0.07, gain: 0.3 * strength });
    tone(master, t, { f0: rnd(85, 110), f1: 55, dur: 0.06, gain: 0.3 * strength });
}

export function playSlide() {
    if (!ready()) return;
    const t = ctx.currentTime;
    noise(master, t, { f0: 1000, f1: 280, q: 0.8, dur: 0.5, gain: 0.3, attack: 0.04 });
}

export function playJump() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { f0: 200, f1: 420, dur: 0.12, gain: 0.12 });
    noise(master, t, { filter: 'highpass', f0: 2500, dur: 0.05, gain: 0.12 });
}

export function playLand(strength = 0.6) {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(master, t, { f0: 105, f1: 40, dur: 0.15, gain: 0.55 * strength });
    noise(master, t, { filter: 'lowpass', f0: 600, dur: 0.1, gain: 0.35 * strength });
}

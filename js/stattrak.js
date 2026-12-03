// StatTrak™-Zähler: Kills pro Variante (nicht pro Waffe), lokal pro Spielername.
// Die Daten liegen nur im Browser (kosmetisch, kein Serverzustand). Alte v1-Zähler
// (pro Waffe) werden beim ersten Laden auf alle StatTrak™-Varianten dieser Waffe übertragen.
import { SKINS } from './skins.js';

const KEY = 'nv_stattrak_v2';
const LEGACY_KEY = 'nv_stattrak_v1';
const MAX = 999999;

const playerKey = (name) => String(name || '').trim().toLowerCase().slice(0, 20) || 'guest';
const isStatTrak = (id) => Number.isInteger(id) && id > 0 && !!SKINS[id] && !!SKINS[id].statTrak;

export function createStatTrak(storage, weaponCount = 20) {
    let db = Object.create(null);
    try {
        const raw = JSON.parse(storage.getItem(KEY));
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) db = Object.assign(Object.create(null), raw);
    } catch (e) { db = Object.create(null); }

    const save = () => {
        try { storage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; }
    };

    // Einmalige Migration: v1 hatte einen Zähler für die ganze Waffe. Jede StatTrak™-Variante
    // dieser Waffe bekommt den alten Wert genau einmal; danach zählt jede Variante getrennt.
    try {
        const old = JSON.parse(storage.getItem(LEGACY_KEY));
        if (old && typeof old === 'object' && !Array.isArray(old)) {
            for (const name of Object.keys(old)) {
                const byWeapon = old[name];
                if (!byWeapon || typeof byWeapon !== 'object' || Array.isArray(byWeapon)) continue;
                const row = db[name] || (db[name] = Object.create(null));
                for (const k of Object.keys(byWeapon)) {
                    const w = Number(k), n = Math.max(0, Math.min(MAX, Math.floor(Number(byWeapon[k]) || 0)));
                    if (!Number.isInteger(w) || w < 0 || w >= weaponCount || n <= 0) continue;
                    for (const skin of SKINS) {
                        if (!skin || !skin.statTrak || skin.target !== w) continue;
                        if (!(skin.id in row)) row[skin.id] = n;
                    }
                }
            }
            // Alte Daten nur löschen, wenn v2 wirklich geschrieben wurde. Sonst bleiben
            // die v1-Zähler für den nächsten Versuch erhalten (kein Datenverlust).
            if (save()) {
                try { storage.removeItem(LEGACY_KEY); } catch (e) { /* ignorieren */ }
            }
        }
    } catch (e) { /* alte Daten ignorieren */ }

    function getSkin(id, name) {
        if (!isStatTrak(id)) return 0;
        const row = db[playerKey(name)];
        if (!row || typeof row !== 'object') return 0;
        return Math.max(0, Math.min(MAX, Math.floor(Number(row[id]) || 0)));
    }

    function addSkin(id, name) {
        if (!isStatTrak(id)) return 0;
        const key = playerKey(name);
        let row = db[key];
        if (!row || typeof row !== 'object') row = db[key] = Object.create(null);
        row[id] = Math.min(MAX, getSkin(id, name) + 1);
        save();
        return row[id];
    }

    return { getSkin, addSkin };
}

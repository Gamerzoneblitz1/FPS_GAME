// menu.js — CS2-Menü-Shell: Startseite, Inventar, Loadout, Spielen, Store und News.
// Die Spiellogik bleibt in main.js; über window.__cs2MenuBridge werden Start, Ausrüsten,
// Kisten/Trade-up und die vorhandene Thumbnail-Pipeline benutzt.
import * as prog from './progression.js';
import { SKINS, RARITIES, CRATES, CRATE_POOLS, rarityOf, skinFullName } from './skins.js';
import { WEAPON_CONFIGS, KNIFE_INDEX, BUY_CATEGORIES, KNIFE_TYPES, setKnifeVariant } from './weapon.js';
import { createPreview } from './preview.js';
import { fetchManifest } from './maps.js';

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bridge = () => window.__cs2MenuBridge || null;

const MODE_LABEL = { dm: 'DEATHMATCH', bomb: 'BOMBPLANT', rescue: 'RETTUNG' };
const MODE_SHORT = { dm: 'DM', bomb: 'BOMB', rescue: 'RESCUE' };
const MODE_ORDER = ['dm', 'bomb', 'rescue'];
const RARITY_RANK = Object.fromEntries(RARITIES.map((r, i) => [r.key, i]));
const MAP_ART = {
    italy: 'img/menu/map-italy.jpg',
    foundry: 'img/menu/map-foundry.jpg', terminal: 'img/menu/map-terminal.jpg',
    dust2: 'img/menu/map-dust2.jpg', vertigo: 'img/menu/map-vertigo.jpg', arid: 'img/menu/map-arid.jpg',
    backrooms: 'img/menu/map-backrooms.jpg'
};
const FALLBACK_MAPS = [
    { id: 'italy', name: 'Italy', modes: ['dm'] },
    { id: 'foundry', name: 'Foundry', modes: ['dm'] },
    { id: 'terminal', name: 'Terminal', modes: ['dm'] },
    { id: 'dust2', name: 'Dust2', modes: ['dm', 'bomb'] },
    { id: 'vertigo', name: 'Vertigo', modes: ['dm', 'bomb'] },
    { id: 'arid', name: 'Arid', modes: ['dm', 'bomb'] },
    { id: 'backrooms', name: 'Backrooms', modes: ['dm'] }
];

const targetName = (target) => target === 'char' ? 'Soldat' : (WEAPON_CONFIGS[target] ? WEAPON_CONFIGS[target].name : 'Waffe');
const equippedId = (target) => target === 'char' ? prog.getSkinId() : prog.getWeaponSkin(Number(target));
// StatTrak™-Kills einer einzelnen Variante (auch Messer); der Zähler liegt in main.js.
const statTrakCount = (id) => {
    const b = bridge();
    if (!b || typeof b.getStatTrak !== 'function') return 0;
    const input = document.getElementById('name-input');
    const name = (input && input.value.trim()) || prog.getLastName() || '';
    return Math.max(0, Number(b.getStatTrak(id, name)) || 0);
};
const modeLabel = (mode) => MODE_LABEL[mode] || String(mode || '').toUpperCase();

let currentScreen = 'home';
let homePreview = null;
let loPreviewCT = null, loPreviewT = null;
let mapList = [];
let playlists = fallbackPlaylists();
let selection = { mapId: 'italy', mode: 'dm' };
let playFilter = 'all';
let inventoryFilter = 'all';
let inventorySort = 'recent';
let inventorySearch = '';
let loadoutTeam = 'ct';
let loadoutScope = 'all';
let loadoutSort = 'quality';
let modalSkinId = null;
let modalTarget = null;
let modalReturnFocus = null;
let modalPreview = null;        // 3D-Inspect im Detail-Modal (wie die Inspect-Ansicht in CS2)
let modalPreviewFailed = false;
let armoryKey = '';
let featureKey = '';
let storeKey = '';

function fallbackPlaylists() {
    const out = [];
    for (const m of FALLBACK_MAPS) {
        for (const mode of m.modes) {
            out.push({ mapId: m.id, mapName: m.name, mode, modeName: modeLabel(mode), art: MAP_ART[m.id] || 'img/menu/home-bg.jpg', key: m.id + ':' + mode });
        }
    }
    return out;
}

function normalizeMaps(list) {
    const out = [];
    for (const m of (Array.isArray(list) ? list : [])) {
        if (!m || typeof m.id !== 'string') continue;
        const modes = (Array.isArray(m.modes) && m.modes.length ? m.modes : ['dm']).filter((x) => MODE_LABEL[x]);
        out.push({ id: m.id, name: m.name || m.id, modes: modes.length ? modes : ['dm'] });
    }
    return out.length ? out : FALLBACK_MAPS;
}

function buildPlaylists() {
    const out = [];
    for (const m of mapList) {
        const modes = MODE_ORDER.filter((mode) => m.modes.includes(mode));
        const use = modes.length ? modes : m.modes;
        for (const mode of use) {
            out.push({
                mapId: m.id, mapName: m.name, mode,
                modeName: modeLabel(mode),
                art: MAP_ART[m.id] || 'img/menu/home-bg.jpg',
                key: m.id + ':' + mode
            });
        }
    }
    playlists = out.length ? out : fallbackPlaylists();
    if (!playlists.some((p) => p.mapId === selection.mapId && p.mode === selection.mode)) {
        const preferred = playlists.find((p) => p.mapId === 'italy' && p.mode === 'dm') || playlists[0];
        selection = { mapId: preferred.mapId, mode: preferred.mode };
    }
}

// ---------- Vorschaubilder ----------
function setThumb(el, target, id) {
    if (!el) return;
    const key = target + ':' + id;
    if (el.dataset.t === key) return;
    el.dataset.t = key;
    delete el.dataset.done;
    el.style.backgroundImage = '';
}
function queueThumbs(root) {
    const b = bridge();
    if (root && b && typeof b.queueThumbs === 'function') b.queueThumbs(root);
}
function thumbFor(el, target, id, root) {
    setThumb(el, target, id);
    queueThumbs(root || el.parentElement || el);
}

// ---------- Profil / Startseite ----------
function syncProfile() {
    const p = prog.getProgress();
    const pct = p.max ? 100 : Math.max(0, Math.min(100, (p.xpInLevel / p.need) * 100));
    const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    const setWidth = (id, width) => { const el = $(id); if (el) el.style.width = width + '%'; };

    setText('cs2-home-level', p.level);
    setText('cs2-home-badge', p.level);
    setText('cs2-home-xptext', p.max ? 'MAX' : `${p.xpInLevel} / ${p.need} XP`);
    setText('mm-level', 'LV ' + p.level);
    setText('mm-xptext', p.max ? 'MAX' : `${p.xpInLevel} / ${p.need} XP`);
    setWidth('cs2-home-xpfill', pct);
    setWidth('mm-xpfill', pct);

    const crates = prog.getCrates();
    setText('cs2-crates-count', `${crates} ${crates === 1 ? 'KISTE' : 'KISTEN'}`);
    setText('cs2-store-count', `${crates} ${crates === 1 ? 'KISTE' : 'KISTEN'}`);
    setText('cs2-store-hero-count', crates);

    renderArmory();
    renderFeature();
    renderMission();

    if (currentScreen === 'inventory') renderInventory();
    if (currentScreen === 'loadout') {
        renderLoadout();
        showLoadoutPreviews();
    }
    if (currentScreen === 'store') renderStore();

    if (homePreview) {
        try { homePreview.show('char', prog.getSkinId()); } catch (e) { /* Vorschau darf das Menü nie blockieren */ }
    }
}

function renderMission() {
    const map = selection.mapId;
    const mapName = (playlists.find((p) => p.mapId === map) || {}).mapName || map;
    const mode = selection.mode;
    const m = $('cs2-home-mode'), n = $('cs2-home-map');
    if (m) m.textContent = modeLabel(mode);
    if (n) n.textContent = String(mapName).toUpperCase();
}

function renderArmory() {
    const wrap = $('cs2-armory-thumbs');
    if (!wrap) return;
    const lo = prog.getLoadout();
    const targets = [lo[0], lo[1], KNIFE_INDEX];
    const key = targets.map((t) => t + ':' + equippedId(t)).join('|');
    if (key === armoryKey) return;
    armoryKey = key;
    wrap.innerHTML = targets.map((t) => `<div class="cs2-armory-thumb" data-t="${t}:${equippedId(t)}"></div>`).join('');
    queueThumbs(wrap);
}

function renderFeature() {
    const art = $('cs2-feature-art');
    if (!art) return;
    const owned = prog.getOwned().filter((id) => SKINS[id]).sort((a, b) => b - a);
    const skin = owned.length ? SKINS[owned[0]] : SKINS[0];
    const r = rarityOf(skin);
    const target = skin.id === 0 ? 'char' : skin.target;
    const key = skin.id + ':' + target;
    if (key === featureKey) return;
    featureKey = key;
    art.dataset.t = target + ':' + skin.id;
    delete art.dataset.done;
    art.style.backgroundImage = '';
    const name = $('cs2-feature-name'), rarity = $('cs2-feature-rarity'), tgt = $('cs2-feature-target');
    if (name) name.textContent = skin.id === 0 ? 'Noch keine Skins' : skinFullName(skin);
    if (rarity) { rarity.textContent = skin.id === 0 ? 'SAMMLUNG' : r.name.toUpperCase(); rarity.style.color = r.color; }
    if (tgt) tgt.textContent = skin.id === 0 ? 'KISTE ÖFFNEN' : targetName(target).toUpperCase();
    queueThumbs(art.parentElement || art);
}

// ---------- Serverstatus ----------
function syncServerStatus() {
    const src = $('mm-status');
    const nav = $('cs2-server-status');
    const playReady = $('cs2-play-ready');
    const playStatus = $('cs2-play-status');
    const map = $('mm-map-status');
    const raw = (src && src.textContent ? src.textContent : '').replace(/\s+/g, ' ').trim();
    const bad = /✖|FEHLER|NICHT ERREICHBAR|VERLOREN/i.test(raw);
    if (nav) {
        nav.textContent = raw ? raw.replace(/^[●✖]\s*/, '') : 'VERBINDEN …';
        nav.classList.toggle('bad', bad);
    }
    if (playReady) playReady.textContent = raw && !bad ? 'BEREIT' : (bad ? 'OFFLINE' : 'VERBINDEN …');
    if (playStatus) {
        const mt = (map && map.textContent ? map.textContent : '').trim();
        if (/lade|wird geladen/i.test(mt)) playStatus.textContent = 'KARTE LÄDT …';
        else if (/⚠|nicht möglich|verfügbar/i.test(mt)) playStatus.textContent = mt.replace(/^⚠\s*/, '').toUpperCase();
        else playStatus.textContent = 'BEREIT';
    }
}

// ---------- Screens ----------
// GO wieder auf "bereit" setzen – eine Stelle für Startabbruch, Ablehnung und Zeitlimit.
function syncGoIdle() {
    const go = $('cs2-go');
    if (!go) return;
    go.classList.remove('starting');
    go.disabled = false;
    const sub = $('cs2-go-sub');
    if (!sub) return;
    const p = playlists.find((x) => x.mapId === selection.mapId && x.mode === selection.mode);
    sub.textContent = p ? `${p.mapName.toUpperCase()} · ${p.modeName}` : 'AUSWAHL';
}

function setScreen(name) {
    if (!['home', 'inventory', 'loadout', 'play', 'store', 'news'].includes(name)) name = 'home';
    // PLAY ohne Start wieder verlassen (z.B. GO gedrückt, dann ins Inventar): vorgemerkten Start
    // verwerfen, sonst landet der Spieler nach dem Kartenladen mitten im Match statt im Menü.
    if (name !== 'play' && currentScreen === 'play') {
        const b = bridge();
        if (b && typeof b.cancelStart === 'function') b.cancelStart();
        syncGoIdle();
    }
    currentScreen = name;
    const shell = $('cs2-shell');
    if (shell) shell.dataset.screen = name;
    $$('.cs2-screen', shell || document).forEach((el) => el.classList.toggle('active', el.dataset.screen === name));
    const activeTab = name === 'home' ? 'play' : name;
    $$('.cs2-tab', shell || document).forEach((el) => el.classList.toggle('active', el.dataset.screen === activeTab));

    if (name === 'inventory') {
        // Das Menü kann das Inventar direkt öffnen (ohne Spielstart). Dann muss der
        // Server den Testaccount bestätigen, sonst fehlen alle Skins/StatTrak™-Varianten.
        const b = bridge(), input = $('name-input');
        if (b && typeof b.checkTestAccount === 'function') {
            b.checkTestAccount((input && input.value.trim()) || prog.getLastName());
        }
        renderInventory();
    }
    if (name === 'loadout') { renderLoadout(); startLoadoutPreviews(); }
    else stopLoadoutPreviews();
    if (name === 'play') renderPlay();
    if (name === 'store') renderStore();
    if (name === 'home') startHomePreview();
    else stopHomePreview();
    closeModal();
    const help = $('cs2-help'); if (help) help.classList.remove('show');
}

// ---------- Startseiten-Vorschau ----------
function startHomePreview() {
    if (!homePreview) {
        const canvas = $('cs2-home-canvas');
        if (!canvas) return;
        try {
            homePreview = createPreview(canvas);
            if (homePreview.setAutoRotate) homePreview.setAutoRotate(false);
            homePreview.show('char', prog.getSkinId());
        } catch (e) {
            homePreview = null;
            const model = $('cs2-home-model');
            if (model) model.classList.add('failed');
            return;
        }
    }
    homePreview.start();
}
function stopHomePreview() { if (homePreview) homePreview.stop(); }

// ---------- Inventar ----------
function skinItems() {
    const out = [];
    for (const id of prog.getOwned()) {
        const s = SKINS[id];
        if (!s) continue;
        if (inventoryFilter === 'weapons' && (s.target === 'char' || s.target === KNIFE_INDEX)) continue;
        if (inventoryFilter === 'melee' && s.target !== KNIFE_INDEX) continue;
        if (inventoryFilter === 'characters' && s.target !== 'char') continue;
        if (inventoryFilter === 'crates') continue;
        if (inventorySearch && !skinFullName(s).toLowerCase().includes(inventorySearch)) continue;
        out.push({ kind: 'skin', id, skin: s });
    }
    return out;
}

function crateItems() {
    if (inventoryFilter !== 'all' && inventoryFilter !== 'crates') return [];
    if (prog.getCrates() <= 0) return [];
    return Object.values(CRATES).map((c) => ({ kind: 'crate', key: c.key, crate: c }))
        .filter((x) => !inventorySearch || x.crate.name.toLowerCase().includes(inventorySearch) || x.crate.desc.toLowerCase().includes(inventorySearch));
}

function sortInventory(items) {
    const rank = (s) => RARITY_RANK[s.rarity] || 0;
    return items.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'crate' ? -1 : 1;
        if (inventorySort === 'name') {
            const an = a.kind === 'crate' ? a.crate.name : skinFullName(a.skin);
            const bn = b.kind === 'crate' ? b.crate.name : skinFullName(b.skin);
            return an.localeCompare(bn, 'de');
        }
        if (inventorySort === 'quality') return (rank(b.skin || {}) - rank(a.skin || {})) || ((b.id || 0) - (a.id || 0));
        return (b.id || 0) - (a.id || 0);
    });
}

function renderInventory() {
    const grid = $('cs2-inv-grid'), empty = $('cs2-inv-empty'), count = $('cs2-inv-count');
    if (!grid || !empty) return;
    const wrap = grid.parentElement;
    const scroll = wrap ? wrap.scrollTop : 0;
    let items = [];
    if (inventoryFilter === 'crates') items = crateItems();
    else if (inventoryFilter === 'all') items = [...skinItems(), ...crateItems()];
    else items = skinItems();
    sortInventory(items);
    if (count) count.textContent = items.length === 1 ? '1 GEGENSTAND' : `${items.length} GEGENSTÄNDE`;

    if (!items.length) {
        grid.innerHTML = '';
        empty.classList.add('show');
        const filtered = inventoryFilter !== 'all' || !!inventorySearch;
        const heading = filtered ? 'NICHTS GEFUNDEN' : 'NOCH LEER';
        const reason = inventorySearch
            ? `Keine Treffer für „${esc(inventorySearch)}“ in diesem Filter.`
            : inventoryFilter === 'crates'
                ? 'Du hast noch keine Kisten. Pro Level-Aufstieg bekommst du eine.'
                : inventoryFilter === 'all'
                    ? 'Deine Sammlung ist noch leer. Pro Level-Aufstieg bekommst du eine Kiste – deine erste wartet ab Level 2.'
                    : 'Keine Skins in diesem Filter.';
        const canOpen = prog.getCrates() > 0;
        const actions = `${filtered ? '<button class="cs2-btn" id="cs2-empty-reset">ALLE ZEIGEN</button>' : ''}${canOpen ? '<button class="cs2-btn green" id="cs2-empty-crate">KISTEN ÖFFNEN</button>' : ''}`;
        empty.innerHTML = `<b>${heading}</b>${reason}${actions ? `<div class="cs2-empty-action">${actions}</div>` : ''}`;
        const reset = $('cs2-empty-reset'), open = $('cs2-empty-crate');
        if (reset) reset.addEventListener('click', () => { inventorySearch = ''; const s = $('cs2-inv-search'); if (s) s.value = ''; inventoryFilter = 'all'; syncFilterChips(); renderInventory(); });
        if (open) open.addEventListener('click', () => { const b = bridge(); if (b && b.openCrates) b.openCrates('neon'); });
        if (wrap) wrap.scrollTop = 0;
        return;
    }
    empty.classList.remove('show');
    grid.innerHTML = items.map((it) => {
        if (it.kind === 'crate') {
            const c = it.crate;
            return `<button class="cs2-inv-card cs2-inv-card-crate" data-crate="${esc(c.key)}" style="--cc:${c.color}" title="${esc(c.name)}">
                <span class="cs2-inv-card-rar" style="--rc:${c.color}">CONTAINER</span>
                <div class="cs2-crate-art"><span class="cs2-crate-mark">CASE</span></div>
                <span class="cs2-inv-card-name">${esc(c.name)}</span>
                <span class="cs2-inv-card-sub">KISTE · BEREIT</span>
            </button>`;
        }
        const s = it.skin, r = rarityOf(s);
        const eq = equippedId(s.target) === s.id;
        const n = prog.getCount(s.id);
        return `<button class="cs2-inv-card${eq ? ' equipped' : ''}" data-skin="${s.id}" style="--rc:${r.color}" title="${esc(skinFullName(s))}">
            <span class="cs2-inv-card-rar" style="--rc:${r.color}">${r.name.toUpperCase()}</span>${n > 1 ? `<span class="cs2-inv-card-cnt">×${n}</span>` : ''}
            <div class="cs2-inv-card-img" data-t="${s.target}:${s.id}"></div>
            <span class="cs2-inv-card-name">${esc(s.name)}</span>
            <span class="cs2-inv-card-sub">${esc(targetName(s.target))}${s.statTrak ? ' · STATTRAK™' : ''}${eq ? ' · AUSGERÜSTET' : ''}</span>
        </button>`;
    }).join('');
    queueThumbs(grid);
    if (wrap) wrap.scrollTop = scroll;
}

function syncFilterChips() {
    $$('#cs2-inv-filters [data-filter]').forEach((b) => b.classList.toggle('active', b.dataset.filter === inventoryFilter));
}

function openItemModal(id) {
    const skin = SKINS[id];
    if (!skin) return;
    const target = skin.id === 0 ? 'char' : skin.target;
    const r = rarityOf(skin);
    modalSkinId = id;
    modalTarget = target;
    modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = $('cs2-item-modal');
    const thumb = $('cs2-modal-thumb');
    if (modal) {
        modal.classList.add('show');
        modal.setAttribute('aria-hidden', 'false');
        modal.style.setProperty('--rc', r.color);
    }
    const kicker = $('cs2-modal-kicker'), name = $('cs2-modal-name'), rarity = $('cs2-modal-rarity'), meta = $('cs2-modal-meta'), equip = $('cs2-modal-equip');
    if (kicker) { kicker.textContent = `${skin.statTrak ? 'STATTRAK™ · ' : ''}${targetName(target).toUpperCase()} · ${r.name.toUpperCase()}`; kicker.style.color = r.color; }
    if (name) name.textContent = skinFullName(skin);
    if (rarity) { rarity.textContent = r.name.toUpperCase(); rarity.style.color = r.color; }
    const eq = equippedId(target) === id;
    const stKills = skin.statTrak ? statTrakCount(id) : 0;
    if (meta) meta.innerHTML = `<span>Typ: <b>${esc(targetName(target))}</b></span><span>Seltenheit: <b style="color:${r.color}">${esc(r.name)}</b></span>${skin.statTrak ? `<span>Variante: <b style="color:#cf6e3a">StatTrak™</b></span><span>Kills: <b>${stKills}</b></span>` : ''}<span>Im Besitz: <b>${prog.getCount(id)} ${prog.getCount(id) === 1 ? 'Exemplar' : 'Exemplare'}</b></span>`;
    if (equip) { equip.textContent = eq ? 'BEREITS AUSGERÜSTET' : 'AUSRÜSTEN'; equip.disabled = eq; }
    const art = modal ? modal.querySelector('.cs2-modal-art') : null;
    if (art) art.classList.remove('failed', 'live');
    if (thumb) { thumbFor(thumb, target, id, modal); }
    renderModalKnives(target);
    showModalPreview(target, id);
    queueThumbs(modal);
    const closeBtn = $('cs2-modal-close');
    if (closeBtn) requestAnimationFrame(() => { if (modal && modal.classList.contains('show')) closeBtn.focus(); });
}

function closeModal() {
    const modal = $('cs2-item-modal');
    const wasOpen = !!(modal && modal.classList.contains('show'));
    if (modal && modal.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) { /* ignorieren */ } }
    if (modal) { modal.classList.remove('show'); modal.setAttribute('aria-hidden', 'true'); }
    stopModalPreview();
    modalSkinId = null;
    modalTarget = null;
    const back = modalReturnFocus;
    modalReturnFocus = null;
    if (wasOpen && back && document.contains(back) && back.offsetParent !== null) requestAnimationFrame(() => back.focus());
}

// ---------- 3D-Inspect im Detail-Modal ----------
// Wie die Inspect-Ansicht in CS2: Waffe/Soldat mit dem Skin in 3D, dreht langsam und lässt sich mit der Maus/dem Finger drehen.
function showModalPreview(target, id) {
    const canvas = $('cs2-modal-canvas');
    const art = document.querySelector('.cs2-modal-art');
    if (!canvas || !art) return;
    if (!modalPreview && !modalPreviewFailed) {
        try {
            modalPreview = createPreview(canvas);
            if (modalPreview.setAutoRotate) modalPreview.setAutoRotate(true);
        } catch (e) { modalPreview = null; modalPreviewFailed = true; }
    }
    if (!modalPreview) { art.classList.add('failed'); return; }
    let ok = false;
    try { ok = modalPreview.show(target, id); } catch (e) { ok = false; }
    art.classList.toggle('live', !!ok);
    art.classList.toggle('failed', !ok);
    if (ok) { try { modalPreview.start(); } catch (e) { /* Vorschau ist optional */ } }
}
function stopModalPreview() {
    if (modalPreview) { try { modalPreview.stop(); } catch (e) { /* ignorieren */ } }
    const art = document.querySelector('.cs2-modal-art');
    if (art) art.classList.remove('live');
}

// Messertypen: eigene Auswahl im Detail-Modal und im Loadout (jeder Skin passt auf jeden Messertyp).
function knifeChipsHtml(withTitle = false) {
    return `<span class="kn-h">MESSERTYP</span>` + KNIFE_TYPES.map((k, i) =>
        `<button class="cs2-knife-chip${prog.getKnifeType() === i ? ' active' : ''}" data-kt="${i}"${withTitle ? ' title="Kosmetischer Messertyp – gilt für alle Messer-Skins"' : ''}>${esc(k.name)}</button>`).join('');
}
function renderModalKnives(target) {
    const box = $('cs2-modal-knives');
    if (!box) return;
    if (target !== KNIFE_INDEX) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = knifeChipsHtml();
}
function syncKnifeChips() {
    const cur = prog.getKnifeType();
    $$('.cs2-knife-chip[data-kt]').forEach((btn) => btn.classList.toggle('active', parseInt(btn.dataset.kt, 10) === cur));
}
function chooseKnifeType(i) {
    if (!Number.isInteger(i) || i < 0 || i >= KNIFE_TYPES.length) return;
    const b = bridge();
    if (b && typeof b.setKnifeType === 'function') b.setKnifeType(i);
    else if (prog.setKnifeType(i)) setKnifeVariant(i);
    syncKnifeChips();
    if (modalTarget === KNIFE_INDEX && modalSkinId != null) showModalPreview(KNIFE_INDEX, modalSkinId);
}

function equipSkin(target, id) {
    const b = bridge();
    if (b && typeof b.equipSkin === 'function') b.equipSkin(target, id);
    else if (target === 'char') prog.setSkinId(id);
    else if (Number.isInteger(Number(target))) prog.setWeaponSkin(Number(target), id);
    syncProfile();
}

// ---------- Loadout ----------
// Waffenliste wie im Kaufmenü (Indizes aus WEAPON_CONFIGS). T-Waffen sehen nur T-Spieler,
// CT-Waffen nur CT-Spieler; der Umschalter oben filtert die Liste.
const LOADOUT_CATS = [
    ...BUY_CATEGORIES.map(cat => ({ name: cat.name, weapons: cat.items })),
    { name: 'MELEE', weapons: [KNIFE_INDEX] }
];
const loadoutTeamOk = (wi) => {
    const c = WEAPON_CONFIGS[wi];
    if (!c) return false;
    return !c.team || c.team === 'both' || c.team === loadoutTeam.toUpperCase();
};
const loadoutCats = () => LOADOUT_CATS
    .map(cat => ({ name: cat.name, weapons: cat.weapons.filter(loadoutTeamOk) }))
    .filter(cat => cat.weapons.length);

function renderLoadout() {
    const layout = $('cs2-lo-layout');
    if (layout) layout.dataset.team = loadoutTeam;
    $$('#cs2-team-switch [data-team]').forEach((b) => b.classList.toggle('active', b.dataset.team === loadoutTeam));

    const charSkin = SKINS[prog.getSkinId()] || SKINS[0];
    const nameCT = $('cs2-lo-name-ct'), nameT = $('cs2-lo-name-t');
    if (nameCT) nameCT.textContent = charSkin.name;
    if (nameT) nameT.textContent = charSkin.name;

    const cats = $('cs2-lo-categories');
    if (cats) {
        cats.innerHTML = loadoutCats().map((cat) => `<div class="cs2-lo-cat"><h3>${cat.name}</h3><div class="cs2-lo-cat-list">${cat.weapons.map((wi) => {
            const skinId = prog.getWeaponSkin(wi), s = SKINS[skinId] || SKINS[0], r = rarityOf(s);
            const active = String(loadoutScope) === String(wi), side = WEAPON_CONFIGS[wi].team;
            const tag = side && side !== 'both' ? `<em style="font-style:normal;float:right;font-size:9px;letter-spacing:.12em;color:${side === 'T' ? '#ffa93a' : '#4aa8ff'}">${side}</em>` : '';
            return `<button class="cs2-weapon-card${active ? ' active' : ''}${skinId ? ' equipped' : ''}" data-scope="${wi}" style="--rc:${r.color}" title="${esc(skinFullName(s, wi))}">
                <div class="cs2-weapon-thumb" data-t="${wi}:${skinId}"></div>
                <div class="cs2-weapon-meta"><b>${esc(WEAPON_CONFIGS[wi].name)}${tag}</b><span style="color:${skinId ? r.color : ''}">${esc(skinId ? (s.statTrak ? 'StatTrak™ · ' + s.name : s.name) : 'STANDARD')}</span></div>
            </button>`;
        }).join('')}</div></div>`).join('');
        queueThumbs(cats);
    }

    // Messertypen: sichtbar im Loadout, unabhängig davon, welchen Messer-Skin man besitzt.
    const knifeBox = $('cs2-lo-knife');
    if (knifeBox) knifeBox.innerHTML = knifeChipsHtml(true);

    const presets = $('cs2-lo-presets');
    if (presets) {
        // Vorschau passend zur gewählten Seite: eine T-Waffe im CT-Tab wäre irreführend.
        const fallback = loadoutTeam === 'ct' ? [10, 8] : [0, 7];   // M4A4/USP-S bzw. AK-47/Glock-18
        const lo = prog.getLoadout().map((wi, slot) => (WEAPON_CONFIGS[wi] && loadoutTeamOk(wi) ? wi : fallback[slot]));
        presets.innerHTML = `<div class="cs2-lo-presets-head"><span>VORAUSWAHL</span><b>IM SPIEL MIT B KAUFEN</b></div><div class="cs2-lo-presets-row">${lo.map((wi, slot) => {
            const skinId = prog.getWeaponSkin(wi), s = SKINS[skinId] || SKINS[0], r = rarityOf(s);
            return `<div class="cs2-lo-preset" style="--rc:${r.color}"><div class="cs2-lo-preset-img" data-t="${wi}:${skinId}"></div><div class="cs2-lo-preset-meta"><small>${slot === 0 ? 'PRIMÄR' : 'SEKUNDÄR'}</small><b>${esc(WEAPON_CONFIGS[wi].name)}</b><span style="color:${r.color}">${esc(skinId ? (s.statTrak ? 'StatTrak™ · ' + s.name : s.name) : 'Standard')}</span></div></div>`;
        }).join('')}</div>`;
        queueThumbs(presets);
    }

    $$('#cs2-lo-layout .cs2-lo-rail button').forEach((b) => b.classList.toggle('active', String(loadoutScope) === String(b.dataset.scope)));
    const allBtn = $('cs2-lo-all'), scopeEl = $('cs2-lo-scope');
    if (allBtn) allBtn.classList.toggle('active', loadoutScope === 'all');
    if (scopeEl) scopeEl.textContent = loadoutScope === 'all' ? 'ALLE SKINS' : targetName(Number(loadoutScope)).toUpperCase();

    let list;
    if (loadoutScope === 'all') {
        list = prog.getOwned().map((id) => ({ id, skin: SKINS[id], target: SKINS[id] && SKINS[id].target })).filter((x) => x.skin);
    } else {
        const scope = loadoutScope;
        list = [{ id: 0, skin: SKINS[0], target: scope }];
        for (const id of prog.getOwned()) {
            const s = SKINS[id];
            if (s && s.target === scope) list.push({ id, skin: s, target: scope });
        }
    }
    const scope = loadoutScope;
    list.sort((a, b) => {
        if (loadoutSort === 'name') return skinFullName(a.skin, a.target).localeCompare(skinFullName(b.skin, b.target), 'de');
        if (loadoutSort === 'recent') return (b.id || 0) - (a.id || 0);
        return (RARITY_RANK[b.skin.rarity] || 0) - (RARITY_RANK[a.skin.rarity] || 0) || (b.id || 0) - (a.id || 0);
    });

    const grid = $('cs2-lo-grid');
    if (grid) {
        const scroll = grid.scrollTop;
        grid.innerHTML = list.map(({ id, skin, target }) => {
            const r = rarityOf(skin);
            const eq = equippedId(target) === id;
            const nm = id === 0 ? (skinFullName(skin, target).split(' | ').slice(-1)[0] || 'Standard') : skin.name;
            return `<button class="cs2-lo-skin${eq ? ' equipped' : ''}" data-lo-skin="${id}" data-lo-target="${target}" style="--rc:${r.color}" title="${esc(skinFullName(skin, target))}">
                <div class="cs2-lo-skin-img" data-t="${target}:${id}"></div>
                <b>${esc(nm)}</b><span>${esc(r.name)}${skin.statTrak ? ' · ST™' : ''}</span>
            </button>`;
        }).join('');
        queueThumbs(grid);
        grid.scrollTop = scroll;
    }
    if (currentScreen === 'loadout') showLoadoutPreviews();
}

function showLoadoutPreviews() {
    if (!$('cs2-lo-canvas-ct') || !$('cs2-lo-canvas-t')) return;
    const skin = prog.getSkinId();
    try {
        if (!loPreviewCT) { loPreviewCT = createPreview($('cs2-lo-canvas-ct')); if (loPreviewCT.setAutoRotate) loPreviewCT.setAutoRotate(false); }
        if (!loPreviewT) { loPreviewT = createPreview($('cs2-lo-canvas-t')); if (loPreviewT.setAutoRotate) loPreviewT.setAutoRotate(false); }
        loPreviewCT.show('char', skin);
        loPreviewT.show('char', skin);
        if (currentScreen === 'loadout') { loPreviewCT.start(); loPreviewT.start(); }
    } catch (e) { /* Vorschau ist optional */ }
}
function startLoadoutPreviews() { showLoadoutPreviews(); }
function stopLoadoutPreviews() {
    if (loPreviewCT) loPreviewCT.stop();
    if (loPreviewT) loPreviewT.stop();
}

// ---------- Spielen ----------
async function loadMaps() {
    try {
        const m = await fetchManifest();
        mapList = normalizeMaps(m && m.maps);
    } catch (e) {
        mapList = normalizeMaps(FALLBACK_MAPS);
    }
    buildPlaylists();
    renderMission();
    renderPlay();
}

function visiblePlaylists() {
    return playFilter === 'all' ? playlists : playlists.filter((p) => p.mode === playFilter);
}

function ensurePlaySelection() {
    const visible = visiblePlaylists();
    if (!visible.length) return;
    if (!visible.some((p) => p.mapId === selection.mapId && p.mode === selection.mode)) {
        selection = { mapId: visible[0].mapId, mode: visible[0].mode };
    }
}

function renderPlay() {
    ensurePlaySelection();
    renderMission();
    const modesEl = $('cs2-play-modes');
    if (modesEl) $$('button', modesEl).forEach((b) => b.classList.toggle('active', b.dataset.filter === playFilter));

    const sideModes = $('cs2-play-side-modes');
    if (sideModes) {
        sideModes.innerHTML = MODE_ORDER.filter((mode) => playlists.some((p) => p.mode === mode)).map((mode) => {
            const count = playlists.filter((p) => p.mode === mode).length;
            return `<button class="cs2-radio${selection.mode === mode ? ' active' : ''}" data-play-mode="${mode}">${modeLabel(mode)}<small>${count}</small></button>`;
        }).join('');
    }
    const sideMaps = $('cs2-play-side-maps');
    if (sideMaps) {
        const seen = new Set();
        const maps = playlists.filter((p) => { if (seen.has(p.mapId)) return false; seen.add(p.mapId); return true; });
        sideMaps.innerHTML = maps.map((p) => `<button class="cs2-radio${selection.mapId === p.mapId ? ' active' : ''}" data-play-map="${esc(p.mapId)}">${esc(p.mapName)}<small>${p.modeName}</small></button>`).join('');
    }

    const cards = $('cs2-play-cards');
    if (cards) {
        const visible = visiblePlaylists();
        cards.innerHTML = visible.map((p) => {
            const selected = p.mapId === selection.mapId && p.mode === selection.mode;
            const logo = p.mapId === 'italy' ? 'IT' : p.mapName.slice(0, 2).toUpperCase();
            const logoClass = p.mapId === 'italy' ? 'italy' : '';
            return `<button class="cs2-map-card${selected ? ' selected' : ''}" data-map="${esc(p.mapId)}" data-mode="${esc(p.mode)}" aria-pressed="${selected}">
                <img src="${esc(p.art)}" alt="${esc(p.mapName)}" loading="lazy">
                <span class="cs2-map-badge">${MODE_SHORT[p.mode] || 'MODE'}</span>
                <span class="cs2-map-check">✓</span>
                <span class="cs2-map-logo ${logoClass}"><span>${esc(logo)}</span></span>
                <span class="cs2-map-copy"><b>${esc(p.mapName)}</b><span>BEREIT · ${esc(p.modeName)}</span></span>
            </button>`;
        }).join('');
        if (!visible.length) cards.innerHTML = '<div class="cs2-inv-empty show"><b>KEINE KARTEN</b>Für diesen Modus ist keine Karte verfügbar.</div>';
    }

    const go = $('cs2-go'), sub = $('cs2-go-sub');
    // Während eines vorgemerkten Starts bleibt "STARTE …" stehen, auch wenn die Auswahl neu gerendert wird.
    if (sub && !(go && go.classList.contains('starting'))) {
        const p = playlists.find((x) => x.mapId === selection.mapId && x.mode === selection.mode);
        sub.textContent = p ? `${p.mapName.toUpperCase()} · ${p.modeName}` : 'AUSWAHL';
    }
    if (go && !go.classList.contains('starting')) go.disabled = !playlists.some((p) => p.mapId === selection.mapId && p.mode === selection.mode);
    syncServerStatus();
}

function selectPlaylist(mapId, mode) {
    if (!playlists.some((p) => p.mapId === mapId && p.mode === mode)) return;
    selection = { mapId, mode };
    renderMission();
    renderPlay();
}

function setPlayFilter(filter) {
    playFilter = filter;
    ensurePlaySelection();
    renderPlay();
}

function startSelected() {
    const go = $('cs2-go'), sub = $('cs2-go-sub');
    const p = playlists.find((x) => x.mapId === selection.mapId && x.mode === selection.mode);
    if (!p || !go || go.disabled) return;
    go.disabled = true;
    go.classList.add('starting');
    if (sub) sub.textContent = 'STARTE …';
    const b = bridge();
    if (b && typeof b.startPlaylist === 'function') {
        b.startPlaylist(p.mapId, p.mode);
    } else {
        const ms = $('mode-select'), sel = $('map-select');
        if (sel) sel.value = p.mapId;
        if (ms) ms.value = p.mode;
        const enter = $('enter-btn');
        if (enter) enter.click();
    }
    // Server hat abgelehnt oder es hängt: wieder klickbar machen – außer ein Start ist noch vorgemerkt
    // (dann gehört GO "STARTE …" und wird vom Start-Intervall bzw. cancelStart abgeräumt).
    setTimeout(() => {
        const b = bridge();
        if (b && typeof b.isStartPending === 'function' && b.isStartPending()) return;
        const ins = $('instructions');
        if (ins && getComputedStyle(ins).display !== 'none' && go.classList.contains('starting')) syncGoIdle();
    }, 9000);
}

// ---------- Store ----------
function renderStore() {
    const grid = $('cs2-store-grid');
    if (!grid) return;
    const crates = prog.getCrates();
    const key = String(crates);
    if (key === storeKey) return;
    storeKey = key;
    grid.innerHTML = Object.values(CRATES).map((c) => {
        const n = Object.values(CRATE_POOLS[c.key] || {}).reduce((all, list) => all + list.length, 0);
        return `<article class="cs2-store-card" style="--cc:${c.color}">
            <div class="cs2-card-kicker"><span>CONTAINER</span><span style="color:${c.color}">${n} SKINS</span></div>
            <div class="cs2-crate-art"><span class="cs2-crate-mark">CASE</span></div>
            <h3>${esc(c.name)}</h3>
            <p>${esc(c.desc)}</p>
            <div class="cs2-store-meta"><span>GEMEINSAM</span><b>${crates > 0 ? 'BEREIT' : 'LEER'}</b></div>
            <button class="cs2-btn${crates > 0 ? ' green' : ''}" data-store-crate="${esc(c.key)}" ${crates > 0 ? '' : 'disabled'}>${crates > 0 ? 'KISTE ÖFFNEN' : 'KEINE KISTE'}</button>
        </article>`;
    }).join('');
    const count = $('cs2-store-count');
    if (count) count.textContent = `${crates} ${crates === 1 ? 'KISTE' : 'KISTEN'}`;
    const hc = $('cs2-store-hero-count');
    if (hc) hc.textContent = crates;
}

// ---------- Events ----------
function wireEvents() {
    $$('.cs2-tab').forEach((b) => b.addEventListener('click', () => setScreen(b.dataset.screen)));
    const home = $('cs2-home-btn'); if (home) home.addEventListener('click', () => setScreen('home'));
    const store = $('cs2-store-btn'); if (store) store.addEventListener('click', () => setScreen('store'));
    const settings = $('cs2-settings-btn');
    if (settings) settings.addEventListener('click', () => { const s = $('settings-btn'); if (s) s.click(); });
    const full = $('cs2-fullscreen-btn');
    if (full) full.addEventListener('click', () => {
        const d = document;
        if (d.fullscreenElement || d.webkitFullscreenElement) {
            const ex = d.exitFullscreen || d.webkitExitFullscreen;
            if (ex) Promise.resolve(ex.call(d)).catch(() => {});
        } else {
            const req = d.documentElement.requestFullscreen || d.documentElement.webkitRequestFullscreen;
            if (req) Promise.resolve(req.call(d.documentElement)).catch(() => {});
        }
    });

    $$('[data-go]').forEach((el) => {
        const go = () => setScreen(el.dataset.go);
        el.addEventListener('click', go);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });

    const name = $('name-input');
    if (name) name.addEventListener('input', () => syncProfile());

    // Inventar
    const filters = $('cs2-inv-filters');
    if (filters) filters.addEventListener('click', (e) => {
        const b = e.target.closest('[data-filter]');
        if (!b) return;
        inventoryFilter = b.dataset.filter;
        syncFilterChips();
        renderInventory();
    });
    const trade = $('cs2-inv-tradeup');
    if (trade) trade.addEventListener('click', () => { const b = bridge(); if (b && b.openTradeUp) b.openTradeUp(); });
    const search = $('cs2-inv-search');
    if (search) search.addEventListener('input', () => { inventorySearch = search.value.trim().toLowerCase(); renderInventory(); });
    const sort = $('cs2-inv-sort');
    if (sort) sort.addEventListener('change', () => { inventorySort = sort.value; renderInventory(); });
    const grid = $('cs2-inv-grid');
    if (grid) grid.addEventListener('click', (e) => {
        const crate = e.target.closest('[data-crate]');
        if (crate) { const b = bridge(); if (b && b.openCrates) b.openCrates(crate.dataset.crate); return; }
        const card = e.target.closest('[data-skin]');
        if (card) openItemModal(parseInt(card.dataset.skin, 10));
    });
    const modal = $('cs2-item-modal');
    if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    const modalClose = $('cs2-modal-close'); if (modalClose) modalClose.addEventListener('click', closeModal);
    const modalEquip = $('cs2-modal-equip');
    if (modalEquip) modalEquip.addEventListener('click', () => {
        if (modalSkinId == null || modalTarget == null) return;
        const equipped = modalSkinId;
        equipSkin(modalTarget, modalSkinId);
        closeModal();
        requestAnimationFrame(() => {
            const card = document.querySelector(`#cs2-inv-grid .cs2-inv-card[data-skin="${equipped}"]`);
            if (card) card.focus();
        });
    });

    // Loadout
    const teams = $('cs2-team-switch');
    if (teams) teams.addEventListener('click', (e) => {
        const b = e.target.closest('[data-team]');
        if (!b) return;
        loadoutTeam = b.dataset.team;
        if (typeof loadoutScope === 'number' && !loadoutTeamOk(loadoutScope)) loadoutScope = loadoutTeam === 'ct' ? 8 : 7;
        renderLoadout();
    });
    const cats = $('cs2-lo-categories');
    if (cats) cats.addEventListener('click', (e) => {
        const b = e.target.closest('[data-scope]');
        if (!b) return;
        loadoutScope = b.dataset.scope === 'char' ? 'char' : parseInt(b.dataset.scope, 10);
        renderLoadout();
    });
    const loAll = $('cs2-lo-all');
    if (loAll) loAll.addEventListener('click', () => { loadoutScope = 'all'; renderLoadout(); });
    const loSort = $('cs2-lo-sort');
    if (loSort) loSort.addEventListener('change', () => { loadoutSort = loSort.value; renderLoadout(); });
    const loGrid = $('cs2-lo-grid');
    if (loGrid) loGrid.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lo-skin]');
        if (!b) return;
        const target = b.dataset.loTarget === 'char' ? 'char' : parseInt(b.dataset.loTarget, 10);
        equipSkin(target, parseInt(b.dataset.loSkin, 10));
    });
    const loKnives = $('cs2-lo-knife');
    if (loKnives) loKnives.addEventListener('click', (e) => {
        const b = e.target.closest('[data-kt]');
        if (b) chooseKnifeType(parseInt(b.dataset.kt, 10));
    });
    const modalKnives = $('cs2-modal-knives');
    if (modalKnives) modalKnives.addEventListener('click', (e) => {
        const b = e.target.closest('[data-kt]');
        if (b) chooseKnifeType(parseInt(b.dataset.kt, 10));
    });
    $$('#cs2-lo-layout .cs2-lo-rail').forEach((rail) => rail.addEventListener('click', (e) => {
        const b = e.target.closest('[data-scope]');
        if (!b) return;
        loadoutScope = b.dataset.scope === 'char' ? 'char' : parseInt(b.dataset.scope, 10);
        renderLoadout();
    }));

    // Spielen
    const modes = $('cs2-play-modes');
    if (modes) modes.addEventListener('click', (e) => {
        const b = e.target.closest('[data-filter]');
        if (b) setPlayFilter(b.dataset.filter);
    });
    const sideModes = $('cs2-play-side-modes');
    if (sideModes) sideModes.addEventListener('click', (e) => {
        const b = e.target.closest('[data-play-mode]');
        if (!b) return;
        playFilter = b.dataset.playMode;
        const p = playlists.find((x) => x.mode === playFilter);
        if (p) selection = { mapId: p.mapId, mode: p.mode };
        renderPlay();
    });
    const sideMaps = $('cs2-play-side-maps');
    if (sideMaps) sideMaps.addEventListener('click', (e) => {
        const b = e.target.closest('[data-play-map]');
        if (!b) return;
        playFilter = 'all';
        const p = playlists.find((x) => x.mapId === b.dataset.playMap);
        if (p) selection = { mapId: p.mapId, mode: p.mode };
        renderPlay();
    });
    const cards = $('cs2-play-cards');
    if (cards) cards.addEventListener('click', (e) => {
        const b = e.target.closest('[data-map]');
        if (b) selectPlaylist(b.dataset.map, b.dataset.mode);
    });
    const clear = $('cs2-clear-all');
    if (clear) clear.addEventListener('click', () => {
        playFilter = 'all';
        const p = playlists.find((x) => x.mapId === 'italy' && x.mode === 'dm') || playlists[0];
        if (p) selection = { mapId: p.mapId, mode: p.mode };
        renderPlay();
    });
    const go = $('cs2-go');
    if (go) go.addEventListener('click', startSelected);

    // Store
    const storeGrid = $('cs2-store-grid');
    if (storeGrid) storeGrid.addEventListener('click', (e) => {
        const b = e.target.closest('[data-store-crate]');
        if (!b) return;
        const br = bridge();
        if (br && br.openCrates) br.openCrates(b.dataset.storeCrate);
    });

    // Hilfe
    const help = $('cs2-help'), helpBtn = $('cs2-help-btn'), helpClose = $('cs2-help-close');
    if (helpBtn) helpBtn.addEventListener('click', () => { if (help) help.classList.toggle('show'); });
    if (helpClose) helpClose.addEventListener('click', () => { if (help) help.classList.remove('show'); });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && modal && modal.classList.contains('show')) {
            const focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal).filter((el) => !el.disabled && el.offsetParent !== null);
            if (focusables.length) {
                const first = focusables[0], last = focusables[focusables.length - 1];
                const active = document.activeElement;
                if (e.shiftKey && (active === first || !modal.contains(active))) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && (active === last || !modal.contains(active))) { e.preventDefault(); first.focus(); }
            }
        }
        if (e.key === 'Escape') {
            if (modal && modal.classList.contains('show')) closeModal();
            else if (help) help.classList.remove('show');
        }
    });

    window.addEventListener('cs2-map-denied', () => {
        // Läuft der Start weiter (Karte lädt noch), bleibt GO auf "STARTE …" – sonst wirkt der Klick verloren.
        const b = bridge();
        if (b && typeof b.isStartPending === 'function' && b.isStartPending()) return;
        syncGoIdle();
    });

    // Änderungen aus Kisten/Trade-up/Alten Inventarmenüs landen direkt in der neuen Sammlung.
    window.addEventListener('cs2-profile-changed', syncProfile);
    window.addEventListener('cs2-inventory-changed', syncProfile);
}

function wireObservers() {
    const status = $('mm-status'), mapStatus = $('mm-map-status'), instructions = $('instructions');
    if (status) new MutationObserver(syncServerStatus).observe(status, { childList: true, characterData: true, subtree: true });
    if (mapStatus) new MutationObserver(syncServerStatus).observe(mapStatus, { childList: true, characterData: true, subtree: true });
    if (instructions) new MutationObserver(() => {
        const visible = getComputedStyle(instructions).display !== 'none';
        if (!visible) { stopHomePreview(); stopLoadoutPreviews(); }
        else if (currentScreen === 'home') startHomePreview();
        else if (currentScreen === 'loadout') startLoadoutPreviews();
    }).observe(instructions, { attributes: true, attributeFilter: ['style'] });
}

function init() {
    wireEvents();
    wireObservers();
    mapList = normalizeMaps(FALLBACK_MAPS);
    buildPlaylists();
    syncProfile();
    syncServerStatus();
    setScreen('home');
    loadMaps();
    const b = bridge();
    if (b) b.refresh = syncProfile;
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
else init();

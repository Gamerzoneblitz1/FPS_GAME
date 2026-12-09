// skins.js — Skin-Katalog. JEDER Skin gehört zu GENAU EINER Waffe (oder zum Soldaten), wie bei CS2 ("AK-47 | Redline").
// Ein Skin überzieht die ganze Waffe bzw. die Rüstung des Soldaten mit einem Muster und färbt Neon-Akzente, Tracer,
// Einschusslöcher und Mündungsfeuer in der Akzentfarbe. Die Muster erzeugt skintex.js im Code (keine Bilddateien).
//
// Skins bekommt man NICHT mehr durch Level, sondern aus Kisten (pro Level-Aufstieg eine Kiste, siehe progression.js).
// Die Seltenheit steht direkt im Eintrag und bestimmt die Droprate (RARITIES unten).
//
// Ziele (target): 0..19 = Waffenindex (WEAPON_CONFIGS in weapon.js: 0 AK-47, 1 Desert Eagle, 2 AWP, 3 MP5-SD,
// 4 Nova, 5 R8 Revolver, 6 Knife, 7 Glock-18 … 19 SSG 08) und 'char' = Soldat. ID 0 ist der Standard-Skin
// (gehört allen, immer vorhanden). Jede der 20 Waffen hat eigene Skin-Serien.
//
// StatTrak™: In CS2 ist StatTrak eine eigene Variante eines Skins ("StatTrak™ AK-47 | Redline"). Diese Varianten
// stehen als eigene Einträge HINTEN im Katalog (eigene ID, gleiches Muster, gleiche Waffe) und werden nur aus Kisten
// gezogen. Deshalb neue Skins immer HINTEN bei den normalen DEFS einfügen (vor der automatischen Varianten-Erzeugung);
// die Varianten werden beim Laden direkt nach den normalen Skins neu erzeugt.
//
// WICHTIG: Die ID ist der Index im Array und wird gespeichert/zum Server geschickt. Neue Skins immer HINTEN anhängen
// (Reihenfolge nie ändern). Maximal MAX_SKINS (Server: MAX_SKIN_ID).

import { WEAPON_CONFIGS } from './weapon.js';

export const TARGET_CHAR = 'char';
// Direkt aus der Waffenliste abgeleitet, damit Skin-Namen und Waffenindizes nicht auseinanderlaufen.
export const TARGET_NAMES = WEAPON_CONFIGS.map((weapon) => weapon.name);

// target, Name, Seltenheit (m = Mil-Spec, r = Restricted, c = Classified, v = Covert, g = Gold), Muster, Farben, Akzent, Extras
const DEFS = [
    // ---- AK-47 ----
    [0, 'Slate',            'm', 'tiger',     ['#e6e6e6', '#0c0c0c', '#ffffff'],                    0xdddddd],
    [0, 'Jungle Spray',     'm', 'woodland',  ['#2a3a1a', '#4a5e2a', '#7a8a3a', '#1a2410'],         0x8aa83a],
    [0, 'Redline',          'm', 'carbon',    ['#14070a', '#8a1428'],                               0xff3355],
    [0, 'Vulcan',           'r', 'magma',     ['#150806', '#ff4a00', '#ffd23a'],                    0xff7a1a],
    [0, 'Neon Revolution',  'r', 'plasma',    ['#10002a', '#7a00ff', '#00f0ff', '#ff2bd6'],         0x00f0ff, { scroll: [0.03, 0.02] }],
    [0, 'Fire Serpent',     'c', 'scales',    ['#2a0a05', '#c0391a', '#ffd23a'],                    0xff7a1a],
    [0, 'Hyper Beast',      'v', 'hyper',     [],                                                   0xffffff, { rainbow: true, scroll: [0.12, 0] }],
    [0, 'Gold Arabesque',   'g', 'gold',      ['#4a3406', '#d9a521', '#fff0a8'],                    0xfff2a0],
    // ---- Desert Eagle ----
    [1, 'Gunmetal',         'm', 'steel',     ['#1a1c22', '#4a4e5a', '#a0a6b4'],                    0xa0a6b4],
    [1, 'Hazard',           'm', 'hazard',    ['#f5c400', '#111111'],                               0xffd000],
    [1, 'Racer',            'm', 'checker',   ['#f2f2f2', '#141414', '#888888'],                    0xff3355],
    [1, 'Neon Hex',         'r', 'hex',       ['#05060f', '#00f0ff', '#0b2a3a'],                    0x00f0ff],
    [1, 'Sunset Fade',      'r', 'fade',      ['#ff3355', '#ff9a2a', '#ffe14d', '#ff3355'],         0xff9a2a],
    [1, 'Pop Art',          'c', 'halftone',  ['#ffe14d', '#d4145a', '#2a2a8a'],                    0xd4145a],
    [1, 'Glitch',           'v', 'glitch',    ['#06060c', '#00f0ff', '#ff2bd6', '#ffe14d'],         0xff2bd6],
    [1, 'Rose Gold',        'g', 'steel',     ['#6a3a3a', '#d79a8a', '#ffe0d6'],                    0xffc0b0],
    // ---- AWP ----
    [2, 'Arctic Camo',      'm', 'woodland',  ['#e8eef2', '#b9c6d0', '#8798a6', '#d4dde4'],         0xffffff],
    [2, 'Desert',           'm', 'woodland',  ['#c9a66b', '#a98a50', '#7a6338', '#e6cf9a'],         0xe6cf9a],
    [2, 'Topo',             'm', 'topo',      ['#07140f', '#2aff8a', '#ffffff'],                    0x2aff8a],
    [2, 'Frostbite',        'r', 'frost',     ['#0b2a4a', '#5ec8ff', '#ffffff'],                    0x9be9ff],
    [2, 'Marble',           'r', 'marble',    ['#e9e9ef', '#1a1a24', '#8a8aa0'],                    0xffffff],
    [2, 'Storm',            'c', 'lightning', ['#050816', '#3a7bff', '#e8f4ff'],                    0x6fb0ff],
    [2, 'Dragon Lore',      'v', 'scales',    ['#0a2a10', '#1f8a3a', '#9affb0'],                    0x5aff8a],
    [2, 'Black Marble Gold','g', 'marble',    ['#0e0e14', '#c9a227', '#4a4a5a'],                    0xc9a227],
    // ---- SMG ----
    [3, 'Walnut',           'm', 'wood',      ['#6b4226', '#2e1a0e', '#8a5a34'],                    0xffb066],
    [3, 'Circuit',          'm', 'circuit',   ['#031a14', '#00ffa6', '#0a6b52'],                    0x00ffa6],
    [3, 'Snow Tiger',       'm', 'tiger',     ['#e8f1f8', '#2a3a4a', '#ffffff'],                    0x9be9ff],
    [3, 'Toxic Camo',       'r', 'camo',      ['#0e2a12', '#1f5a24', '#39b02a', '#9aff5a'],         0x39ff14],
    [3, 'Synthwave',        'r', 'sunset',    ['#12002e', '#ff2bd6', '#ffb000'],                    0xff2bd6],
    [3, 'Paint Splash',     'c', 'splatter',  ['#101018', '#ff3355', '#00f0ff', '#ffe14d'],         0xffe14d],
    [3, 'Matrix',           'v', 'circuit',   ['#000a02', '#00ff41', '#055a1a'],                    0x00ff41],
    [3, 'Prisma',           'g', 'plasma',    ['#ff0040', '#ffd000', '#00ff80', '#0080ff', '#c000ff'], 0xffffff, { rainbow: true, scroll: [0.04, 0.025] }],
    // ---- Shotgun ----
    [4, 'Maple',            'm', 'wood',      ['#e0b878', '#9a6a34', '#f2d49a'],                    0xffe0a0],
    [4, 'Ocean Fade',       'm', 'fade',      ['#0a2a8a', '#00c8ff', '#7affd4', '#0a2a8a'],         0x00c8ff],
    [4, 'Radiation',        'm', 'hazard',    ['#39ff14', '#0a1a0a'],                               0x39ff14],
    [4, 'Obsidian Scales',  'r', 'scales',    ['#0b0b12', '#3b2a6a', '#b08aff'],                    0xb08aff],
    [4, 'Titanium Blue',    'r', 'steel',     ['#0e1a2a', '#2f5a8a', '#9ac8ff'],                    0x6fb0ff],
    [4, 'Inferno',          'c', 'magma',     ['#1a0000', '#ff0000', '#ffaa00'],                    0xff3a00],
    [4, 'Voltage',          'v', 'lightning', ['#1a1400', '#ffcc00', '#ffffff'],                    0xffe14d],
    [4, 'Gold Carbon',      'g', 'carbon',    ['#0a0804', '#c9a227'],                               0xffd24a],
    // ---- Revolver ----
    [5, 'Ice Carbon',       'm', 'carbon',    ['#050a14', '#3aa0ff'],                               0x3aa0ff],
    [5, 'Magenta Hex',      'm', 'hex',       ['#12040e', '#ff2bd6', '#3a0a2c'],                    0xff2bd6],
    [5, 'Dragon Scales',    'm', 'scales',    ['#0a2a10', '#1f8a3a', '#9affb0'],                    0x5aff8a],
    [5, 'Cryo Magma',       'r', 'magma',     ['#04101a', '#00a0ff', '#a0f0ff'],                    0x40c0ff],
    [5, 'Amethyst',         'r', 'frost',     ['#1a1030', '#9a7aff', '#ffffff'],                    0xc9a3ff],
    [5, 'Blood Marble',     'c', 'marble',    ['#1a0508', '#ff2030', '#5a1020'],                    0xff2030],
    [5, 'Toxic Plasma',     'v', 'plasma',    ['#021a05', '#0aaa30', '#b8ff3a', '#00ffa6'],         0xb8ff3a, { scroll: [0.03, 0.02] }],
    [5, 'Aurora',           'g', 'fade',      ['#00ffa6', '#3a7bff', '#b04dff', '#00ffa6'],         0x7affd4, { scroll: [0.05, 0] }],
    // ---- Knife ----
    [6, 'Forest DDPAT',     'm', 'woodland',  ['#2a3a1a', '#4a5e2a', '#7a8a3a', '#1a2410'],         0x8aa83a],
    [6, 'Stained',          'm', 'steel',     ['#1a1c22', '#4a4e5a', '#a0a6b4'],                    0xa0a6b4],
    [6, 'Night',            'm', 'carbon',    ['#050508', '#2a2a3a'],                               0x8a8aff],
    [6, 'Crimson Web',      'r', 'hex',       ['#12040a', '#ff2030', '#3a0a14'],                    0xff2030],
    [6, 'Slaughter',        'r', 'fade',      ['#6a0010', '#ff3355', '#ff9a8a', '#6a0010'],         0xff3355],
    [6, 'Marble Fade',      'c', 'fade',      ['#ff3355', '#ffe14d', '#3a7bff', '#ff3355'],         0xffe14d],
    [6, 'Doppler',          'v', 'plasma',    ['#10002a', '#7a00ff', '#00f0ff', '#ff2bd6'],         0xff2bd6, { scroll: [0.02, 0.01] }],
    [6, 'Gold Fade',        'g', 'gold',      ['#4a3406', '#ffd24a', '#fff6c8'],                    0xffe08a],
    // ---- Soldat (Charakter-Skins, sieht man bei anderen Spielern) ----
    ['char', 'Gunmetal Armor', 'm', 'steel',   ['#1a1c22', '#4a4e5a', '#a0a6b4'],                   0xa0a6b4, { model: 0 }],
    ['char', 'Woodland Armor', 'm', 'woodland',['#2a3a1a', '#4a5e2a', '#7a8a3a', '#1a2410'],        0x8aa83a, { model: 1 }],
    ['char', 'Carbon Armor',   'm', 'carbon',  ['#14070a', '#8a1428'],                              0xff3355, { model: 2 }],
    ['char', 'Frost Armor',    'r', 'frost',   ['#0b2a4a', '#5ec8ff', '#ffffff'],                   0x9be9ff, { model: 0 }],
    ['char', 'Circuit Armor',  'r', 'circuit', ['#031a14', '#00ffa6', '#0a6b52'],                   0x00ffa6, { model: 1 }],
    ['char', 'Nebula Armor',   'c', 'nebula',  ['#0a0420', '#4b1a8a', '#c04dff'],                   0xb04dff, { model: 3 }],
    ['char', 'Magma Armor',    'v', 'magma',   ['#150806', '#ff4a00', '#ffd23a'],                   0xff7a1a, { model: 2 }],
    ['char', 'Golden Armor',   'g', 'gold',    ['#4a3406', '#d9a521', '#fff0a8'],                   0xfff2a0, { model: 2 }],
    // ==== Kiste 2: Printstream-Kiste (IDs ab 65 – nur hinten anhängen!) ====
    [0, 'Ash Print',        'm', 'printstream', ['#cfcfd6', '#2a2a32', '#9a9aa8'],                  0xb0b0c0, { crate: 'print' }],
    [4, 'Chalk Print',      'm', 'printstream', ['#e8e8ec', '#1a1a22', '#c0c0d0'],                  0xd0d0e0, { crate: 'print' }],
    [5, 'Paper Print',      'm', 'printstream', ['#f0f0f2', '#22222a', '#a0a0b4'],                  0xc0c0d4, { crate: 'print' }],
    [6, 'Blank Edge',       'm', 'steel',       ['#9a9aa4', '#c8c8d0', '#f4f4f8'],                  0xf0f0f8, { crate: 'print' }],
    [2, 'Asiimov',          'r', 'asiimov',     ['#ececf0', '#ff6a00', '#111111'],                  0xff7a1a, { crate: 'print' }],
    [4, 'Asiimov Blue',     'r', 'asiimov',     ['#ececf0', '#1a8cff', '#111111'],                  0x3aa0ff, { crate: 'print' }],
    [5, 'Asiimov',          'r', 'asiimov',     ['#e6e6ea', '#ff3a3a', '#141414'],                  0xff4a4a, { crate: 'print' }],
    ['char', 'Asiimov Armor', 'r', 'asiimov',   ['#ececf0', '#ff6a00', '#111111'],                  0xff7a1a, { crate: 'print', model: 0 }],
    [3, 'Printstream',      'c', 'printstream', ['#f2f2f6', '#14101e', '#b04dff'],                  0xb04dff, { crate: 'print' }],
    [0, 'Asiimov',          'c', 'asiimov',     ['#f2f2f6', '#ff6a00', '#0a0a0a'],                  0xff8a2a, { crate: 'print' }],
    [6, 'Printstream Edge', 'c', 'printstream', ['#f2f2f6', '#101018', '#00e5ff'],                  0x00e5ff, { crate: 'print' }],
    [1, 'Printstream',      'v', 'printstream', ['#ffffff', '#0c0c14', '#00f0ff'],                  0x00f0ff, { crate: 'print' }],
    [0, 'Printstream',      'v', 'printstream', ['#ffffff', '#0c0c14', '#7a5aff'],                  0x7a5aff, { crate: 'print' }],
    ['char', 'Printstream Armor', 'v', 'printstream', ['#ffffff', '#0c0c14', '#00f0ff'],            0x00f0ff, { crate: 'print', model: 1 }],
    [6, 'Printstream Gold', 'g', 'printstream', ['#f5e9b8', '#2a1e04', '#ffd24a'],                  0xffd24a, { crate: 'print' }],
    // ==== Kiste 3: Phantom-Kiste ====
    [0, 'Night City',       'm', 'neonoir',     ['#06040f', '#ff2bd6', '#00f0ff'],                  0xff2bd6, { crate: 'phantom' }],
    [1, 'Back Alley',       'm', 'neonoir',     ['#050a10', '#00f0ff', '#3a7bff'],                  0x00f0ff, { crate: 'phantom' }],
    [3, 'Shadow',           'm', 'carbon',      ['#050508', '#3a2a5a'],                             0x8a6aff, { crate: 'phantom' }],
    [2, 'Dusk',             'm', 'sunset',      ['#0a0020', '#7a2aff', '#ff6a9a'],                  0xb06aff, { crate: 'phantom' }],
    [4, 'Neo-Noir',         'r', 'neonoir',     ['#0a0408', '#ff3355', '#ffb000'],                  0xff3355, { crate: 'phantom' }],
    [5, 'Void',             'r', 'nebula',      ['#05000f', '#2a0a5a', '#7a2aff'],                  0x9a5aff, { crate: 'phantom' }],
    [0, 'Wraith',           'r', 'frost',       ['#0a0a14', '#6a6aff', '#d8d8ff'],                  0x8a8aff, { crate: 'phantom' }],
    ['char', 'Neo-Noir Armor', 'r', 'neonoir',  ['#06040f', '#ff2bd6', '#00f0ff'],                  0xff2bd6, { crate: 'phantom', model: 3 }],
    [2, 'Phantom Marble',   'c', 'marble',      ['#050508', '#8a5aff', '#2a2a3a'],                  0x8a5aff, { crate: 'phantom' }],
    [3, 'Void',             'c', 'nebula',      ['#020008', '#4a0a8a', '#ff2bd6'],                  0xff2bd6, { crate: 'phantom' }],
    [1, 'Ghost',            'c', 'neonoir',     ['#04060c', '#9be9ff', '#6a6aff'],                  0x9be9ff, { crate: 'phantom' }],
    [0, 'Neon Reaper',      'v', 'glitch',      ['#050008', '#ff2030', '#00f0ff', '#ff2bd6'],       0xff2030, { crate: 'phantom' }],
    [6, 'Shadow Doppler',   'v', 'plasma',      ['#05000f', '#3a0a8a', '#b04dff', '#00f0ff'],       0xb04dff, { crate: 'phantom', scroll: [0.02, 0.01] }],
    ['char', 'Phantom Armor', 'v', 'nebula',    ['#020008', '#4a0a8a', '#ff2bd6'],                  0xff2bd6, { crate: 'phantom', model: 3 }],
    [1, 'Black Lotus',      'g', 'marble',      ['#08080c', '#e4ae39', '#2a2a3a'],                  0xe4ae39, { crate: 'phantom' }],
    // ==== Kiste 4: Messer-Kiste (enthält zusätzlich alle älteren Messer-Skins) ====
    [6, 'Safari Mesh',      'm', 'woodland',    ['#6a5a3a', '#8a7a4a', '#4a3e26', '#a89a68'],       0xc8b878, { crate: 'knife' }],
    [6, 'Blue Steel',       'm', 'steel',       ['#10182a', '#34507a', '#8aaede'],                  0x6a9aee, { crate: 'knife' }],
    [6, 'Scorched',         'm', 'splatter',    ['#14100c', '#5a3a1a', '#8a2a0a', '#2a2a2a'],       0xff7a1a, { crate: 'knife' }],
    [6, 'Tiger Tooth',      'r', 'tiger',       ['#ffd24a', '#c05a00', '#fff0a8'],                  0xffd24a, { crate: 'knife' }],
    [6, 'Ultraviolet',      'r', 'frost',       ['#10002a', '#8a4aff', '#e0d0ff'],                  0xa070ff, { crate: 'knife' }],
    [6, 'Case Hardened',    'c', 'marble',      ['#0a1a3a', '#e8b030', '#3a7bff'],                  0x3a9bff, { crate: 'knife' }],
    [6, 'Lore',             'c', 'fade',        ['#2a0a4a', '#ff8a3a', '#3affb0', '#2a0a4a'],       0xff8a3a, { crate: 'knife' }],
    [6, 'Gamma Doppler',    'v', 'plasma',      ['#021a0a', '#0aaa50', '#b8ff3a', '#00ffd0'],       0x3aff8a, { crate: 'knife', scroll: [0.02, 0.01] }],
    [6, 'Emerald Pearl',    'v', 'hyper',       [],                                                 0xffffff, { crate: 'knife', rainbow: true, scroll: [0.08, 0] }],
        [6, 'Sapphire Gold',   'g', 'gold',        ['#0a2a6a', '#ffd24a', '#fff6c8'],                  0xffe08a, { crate: 'knife' }],
    // ==== Neue Waffen ab Index 7: eigene Skin-Serien (IDs hinter allen bisherigen Skins) ====
    // Glock-18
    [7, 'Vogue',             'm', 'fade',       ['#ffd9e6', '#7a2a5a', '#ffe9a8', '#ffd9e6'],         0xff9ac0],
    [7, 'Water Elemental',   'r', 'frost',      ['#0a3a6a', '#5ad0ff', '#ffffff'],                   0x5ad0ff],
    [7, 'Fade',              'v', 'fade',       ['#ff9a2a', '#ff2bd6', '#ffe14d', '#ff9a2a'],         0xff8a3a, { scroll: [0.04, 0.02] }],
    // USP-S
    [8, 'Ticket',            'm', 'halftone',   ['#e8e8ec', '#2a2a32', '#ff3355'],                   0xff5577],
    [8, 'Cortex',            'r', 'circuit',    ['#081a1a', '#00f0c0', '#0a4a3a'],                   0x00f0c0],
    [8, 'Neo-Noir',          'c', 'neonoir',    ['#07050f', '#ff2bd6', '#00f0ff'],                   0xff2bd6],
    // P250
    [9, 'Digital',           'm', 'hazard',     ['#2a3a1a', '#9aff3a'],                              0x9aff3a],
    [9, 'Visions',           'r', 'nebula',     ['#0a0420', '#5a2aff', '#ff6ad0'],                   0x8a6aff],
    [9, 'See Ya Later',      'c', 'sunset',     ['#ff3355', '#ffb000', '#2a0a3a', '#ff3355'],        0xffb000],
    // M4A4
    [10, 'Evil Daimyo',      'm', 'scales',     ['#1a0a0a', '#8a2a2a', '#ffd0a0'],                   0xff8a5a],
    [10, 'Desolate Space',   'c', 'nebula',     ['#0a0a12', '#3a2a6a', '#8affd0'],                   0x8affd0],
    [10, 'Howl',             'v', 'magma',      ['#2a1008', '#ff5a1a', '#ffd23a'],                   0xff7a1a],
    // M4A1-S
    [11, 'Cyrex',            'm', 'asiimov',    ['#e8e8ec', '#ff6a00', '#1a1a22'],                   0xff8a2a],
    [11, 'Blue Phosphor',    'r', 'circuit',    ['#050a1a', '#3aa0ff', '#0a2a5a'],                   0x3aa0ff],
    [11, 'Player Two',       'c', 'neonoir',    ['#0a0410', '#ff3355', '#00f0ff'],                   0xff3355],
    // Galil AR
    [12, 'Sugar Rush',       'm', 'fade',       ['#ff9ac0', '#7a2aff', '#fff0a8', '#ff9ac0'],        0xff9ac0],
    [12, 'Cerberus',         'r', 'scales',     ['#1a0a10', '#7a2a3a', '#ff8a9a'],                   0xff6a7a],
    [12, 'Chatterbox',       'c', 'halftone',   ['#2a0a2a', '#ff2bd6', '#0a0a0a'],                   0xff2bd6],
    // AUG
    [13, 'Chameleon',        'm', 'camo',       ['#0e2a12', '#2a6a3a', '#8aa85a', '#1a3a1a'],        0x8aff8a],
    [13, 'Death by Puppy',   'r', 'glitch',     ['#0a0010', '#ff2bd6', '#00f0ff', '#ffe14d'],        0xff2bd6],
    [13, 'Akihabara Accept', 'c', 'halftone',   ['#ffe14d', '#ff2bd6', '#2a2a8a'],                   0xff6ad0],
    // SG 553
    [14, 'Pulse',            'm', 'circuit',    ['#0a0a12', '#00f0ff', '#0a3a4a'],                   0x00f0ff],
    [14, 'Cyrex',            'r', 'asiimov',    ['#e8e8ec', '#ff6a00', '#1a1a22'],                   0xff8a2a],
    [14, 'Integrale',        'c', 'lightning',  ['#0a0a14', '#ffe14d', '#3a7bff'],                   0xffe14d],
    // MAC-10
    [15, 'Malachite',        'm', 'scales',     ['#041a10', '#0a8a4a', '#8affb0'],                   0x3aff8a],
    [15, 'Whitefish',        'r', 'marble',     ['#e8eef2', '#2a2a3a', '#9aa0b0'],                   0xffffff],
    [15, 'Disco Tech',       'c', 'plasma',     ['#0a002a', '#ff2bd6', '#00f0ff', '#ffe14d'],        0xff2bd6, { scroll: [0.03, 0.02] }],
    // MP9
    [16, 'Modest Threat',    'm', 'hazard',     ['#1a1a1a', '#ff7a1a'],                              0xff7a1a],
    [16, 'Starlight Protector','r', 'nebula',   ['#0a0a1a', '#3a7bff', '#c04dff'],                   0x8a8aff],
    [16, 'Hydra',            'c', 'scales',     ['#0a1a1a', '#00a0a0', '#b8ff3a'],                   0x3affc0],
    // P90
    [17, 'Grim',             'm', 'carbon',     ['#0a0a0c', '#4a4a5a'],                              0xb0b0c0],
    [17, 'Emerald Dragon',   'r', 'scales',     ['#021a0a', '#0aaa50', '#b8ff3a'],                   0x3aff8a],
    [17, 'Death Grip',       'c', 'magma',      ['#0a0000', '#ff3a00', '#ffb000'],                   0xff5a1a],
    // XM1014
    [18, 'Seasons',          'm', 'woodland',   ['#3a2a1a', '#5a6a2a', '#8a7a3a', '#2a3a1a'],        0xc8b878],
    [18, 'Entombed',         'r', 'marble',     ['#0a0a10', '#6a5a3a', '#c8b888'],                   0xc8b888],
    [18, 'Ziggy',            'c', 'glitch',     ['#0a001a', '#00f0ff', '#ff2bd6', '#ffe14d'],        0x00f0ff],
    // SSG 08
    [19, 'Abyssal',          'm', 'nebula',     ['#020612', '#0a2a5a', '#3a7bff'],                   0x3a7bff],
    [19, 'Dragonfire',       'r', 'scales',     ['#0a1a10', '#1a8a4a', '#ffd24a'],                   0x5aff8a],
    [19, 'Blood in the Water','c', 'frost',     ['#0a1a2a', '#3a8aff', '#ffffff'],                   0x9be9ff]
];

// dunkle Variante der ersten Palettenfarbe (Stiefel, Helm und Gürtel des Soldaten)
function darkOf(css) {
    if (!css) return 0x111118;
    const r = Math.floor(parseInt(css.slice(1, 3), 16) * 0.55), g = Math.floor(parseInt(css.slice(3, 5), 16) * 0.55), b = Math.floor(parseInt(css.slice(5, 7), 16) * 0.55);
    return (r << 16) | (g << 8) | b;
}

// ---------- Seltenheit (CS2-Stil) + Kisten-Droprate in Prozent ----------
export const RARITIES = [
    { key: 'consumer',   name: 'Standard',   color: '#b0c3d9', odds: 0 },
    { key: 'm',          name: 'Mil-Spec',   color: '#4b69ff', odds: 79.92 },
    { key: 'r',          name: 'Restricted', color: '#8847ff', odds: 15.98 },
    { key: 'c',          name: 'Classified', color: '#d32ce6', odds: 3.2 },
    { key: 'v',          name: 'Covert',     color: '#eb4b4b', odds: 0.64 },
    { key: 'g',          name: 'Rare Special', color: '#e4ae39', odds: 0.26 }
];
const RARITY_BY_KEY = Object.fromEntries(RARITIES.map(r => [r.key, r]));
export function rarityOf(skin) { return RARITY_BY_KEY[skin ? skin.rarity : 'consumer'] || RARITIES[0]; }

export const SKINS = [
    // ID 0: Standard (Originaldesign, für jede Waffe und den Soldaten)
    { id: 0, name: 'Standard', target: null, rarity: 'consumer', pattern: null, colors: [], accent: null, dark: 0x111118, armor: 0x23232e, mid: 0x2f2f3d, preview: '#00f0ff' },
    ...DEFS.map(([target, name, rarity, pattern, colors, accent, extra = {}], i) => ({
        id: i + 1, name, target, rarity, pattern,
        colors: colors || [],
        accent,
        dark: darkOf(colors && colors[0]),
        ...extra
    }))
];

// StatTrak™-Varianten: gleicher Skin und gleiche Optik, aber ein eigener Gegenstand ("StatTrak™ AK-47 | Redline").
// Sie bekommen eine eigene ID hinter allen normalen Skins und werden nur aus Kisten gezogen (10 % Chance).
// Der Soldat hat kein StatTrak (wie in CS2); Messer dagegen schon.
const STATTRAK_BASE = SKINS.filter(s => s.id !== 0 && s.target !== TARGET_CHAR);
for (const base of STATTRAK_BASE) {
    SKINS.push({ ...base, id: SKINS.length, statTrak: true, stOf: base.id });
}
export const STATTRAK_BY_ID = Object.fromEntries(SKINS.filter(s => s.statTrak).map(s => [s.stOf, s.id]));
export const STATTRAK_CHANCE = 0.10; // 10 % pro Kiste, wie die StatTrak-Chance in CS2
export const MAX_SKINS = SKINS.length;   // muss zum Server passen (server.js: MAX_SKIN_ID)

// Anzeigename "AK-47 | Redline" bzw. "StatTrak™ AK-47 | Redline" (Standard: nur "Standard")
export function skinFullName(skin, target = null) {
    if (!skin) return 'Standard';
    const t = skin.target ?? target;
    if (skin.id === 0) return t === null || t === undefined ? 'Standard' : (t === TARGET_CHAR ? 'Soldat | Standard' : TARGET_NAMES[t] + ' | Standard');
    return (skin.statTrak ? 'StatTrak™ ' : '') + (skin.target === TARGET_CHAR ? 'Soldat' : TARGET_NAMES[skin.target]) + ' | ' + skin.name;
}
// Passt der Skin auf dieses Ziel? (Standard passt überall)
export const skinFits = (skin, target) => !!skin && (skin.id === 0 || skin.target === target);

// ---------- Kisten ----------
// Es gibt mehrere Kistenarten. Welche Kiste man bekommt, ergibt sich aus der Nummer der Kiste (CRATE_CYCLE) – kein Serverzustand nötig.
export const CRATES = {
    neon:    { key: 'neon',    name: 'Neon-Kiste',      color: '#00f0ff', desc: 'Standard-Kiste mit Skins für alle Waffen und den Soldaten', filter: s => !s.crate },
    print:   { key: 'print',   name: 'Printstream-Kiste', color: '#f0f0f8', desc: 'Printstream, Asiimov und weiße Tech-Designs',            filter: s => s.crate === 'print' },
    phantom: { key: 'phantom', name: 'Phantom-Kiste',   color: '#b04dff', desc: 'Neo-Noir, Void und Geister-Skins',                        filter: s => s.crate === 'phantom' },
    knife:   { key: 'knife',   name: 'Messer-Kiste',    color: '#ff7a1a', desc: 'Nur Messer: Tiger Tooth, Doppler, Case Hardened …',        filter: s => s.target === 6 }
};
export const CRATE_CYCLE = ['neon', 'neon', 'print', 'neon', 'phantom', 'neon', 'knife', 'print'];
export const crateTypeAt = (index) => CRATES[CRATE_CYCLE[((index % CRATE_CYCLE.length) + CRATE_CYCLE.length) % CRATE_CYCLE.length]];

// Skins nach Kistenart und Seltenheit
export const CRATE_POOLS = {};
for (const c of Object.values(CRATES)) {
    const pool = {};
    // StatTrak-Varianten liegen nicht im normalen Pool: erst der normale Skin, dann die 10-%-StatTrak-Probe.
    for (const s of SKINS) if (s.id !== 0 && !s.statTrak && c.filter(s)) (pool[s.rarity] = pool[s.rarity] || []).push(s);
    CRATE_POOLS[c.key] = pool;
}
export const SKINS_BY_RARITY = CRATE_POOLS.neon;

// Kiste öffnen: erst Seltenheit nach den Quoten, dann ein zufälliger Skin dieser Stufe aus dem Pool der Kiste.
// Danach entscheidet STATTRAK_CHANCE, ob der Skin als StatTrak™-Variante kommt (eigener Eintrag, gleiche Optik).
export function rollCrate(rng = Math.random, crateKey = 'neon') {
    const pool = CRATE_POOLS[crateKey] || CRATE_POOLS.neon;
    let r = rng() * 100, tier = 'm';
    for (const t of RARITIES) {
        if (!t.odds) continue;
        if (r < t.odds) { tier = t.key; break; }
        r -= t.odds;
    }
    const list = pool[tier] || pool.m;
    const skin = list[Math.floor(rng() * list.length)];
    const stId = STATTRAK_BY_ID[skin.id];
    return stId && rng() < STATTRAK_CHANCE ? SKINS[stId] : skin;
}

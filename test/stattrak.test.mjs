// Permanente Node-Tests für den StatTrak™-Speicher. Start: npm test
// Die Browser-Module werden erst nach dem THREE-Stub geladen (sie nutzen THREE schon beim Import).
import test from 'node:test';
import assert from 'node:assert/strict';

class Vector3 {
    set() { return this; }
    copy() { return this; }
    sub() { return this; }
    add() { return this; }
    length() { return 0; }
    normalize() { return this; }
    clone() { return new Vector3(); }
}
globalThis.THREE = {
    Matrix3: class {},
    Matrix4: class {},
    Vector3,
    Color: class { setHSL() { return this; } getHex() { return 0; } }
};

const { SKINS, STATTRAK_BY_ID } = await import('../js/skins.js');
const { createStatTrak } = await import('../js/stattrak.js');

const glocks = SKINS.filter(s => s.target === 7 && !s.statTrak);
assert.ok(glocks.length >= 2, 'Glock-Skins für den Test fehlen');
const [baseA, baseB] = glocks;
const rifleBase = SKINS.find(s => s.target === 0 && !s.statTrak);
const knifeBase = SKINS.find(s => s.target === 6 && !s.statTrak);
const stA = SKINS[STATTRAK_BY_ID[baseA.id]], stB = SKINS[STATTRAK_BY_ID[baseB.id]];
const stRifle = SKINS[STATTRAK_BY_ID[rifleBase.id]], stKnife = SKINS[STATTRAK_BY_ID[knifeBase.id]];
for (const [name, skin] of Object.entries({ stA, stB, stRifle, stKnife })) assert.ok(skin && skin.statTrak, `${name} ist keine StatTrak™-Variante`);

function memoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        failWrites: false,
        getItem(key) { return map.has(key) ? map.get(key) : null; },
        setItem(key, value) {
            if (this.failWrites) throw new Error('Speicher voll');
            map.set(key, String(value));
        },
        removeItem(key) { map.delete(key); }
    };
}

test('v1-Migration überträgt den Waffenzähler auf jede StatTrak™-Variante', () => {
    const storage = memoryStorage({
        nv_stattrak_v1: JSON.stringify({ tester: { 0: 3, 7: 5, 6: 2 } })
    });
    const store = createStatTrak(storage, 20);

    for (const [target, count] of Object.entries({ 0: 3, 7: 5, 6: 2 })) {
        for (const skin of SKINS.filter(s => s.statTrak && s.target === Number(target))) {
            assert.equal(store.getSkin(skin.id, 'tester'), count, `${skin.id} bekam den v1-Wert nicht`);
        }
    }
    assert.equal(store.getSkin(baseA.id, 'tester'), 0, 'normale Glock-Variante bekam einen StatTrak™-Zähler');
    assert.equal(store.getSkin(rifleBase.id, 'tester'), 0, 'normale Gewehr-Variante bekam einen StatTrak™-Zähler');
    assert.equal(storage.getItem('nv_stattrak_v1'), null, 'v1 blieb nach erfolgreicher Migration erhalten');

    const saved = JSON.parse(storage.getItem('nv_stattrak_v2'));
    assert.equal(saved.tester[stA.id], 5, 'erste Glock-Variante wurde nicht in v2 gespeichert');
    assert.equal(saved.tester[stB.id], 5, 'zweite Glock-Variante wurde nicht in v2 gespeichert');
    assert.equal(saved.tester[stRifle.id], 3, 'Gewehr-Variante wurde nicht in v2 gespeichert');
    assert.equal(saved.tester[stKnife.id], 2, 'Messer-Variante wurde nicht in v2 gespeichert');
});

test('StatTrak™-Kills zählen pro Variante, Messer und Spieler getrennt', () => {
    const storage = memoryStorage();
    const store = createStatTrak(storage, 20);

    assert.equal(store.addSkin(stA.id, 'Tester'), 1);
    assert.equal(store.getSkin(stA.id, 'tester'), 1);
    assert.equal(store.getSkin(stB.id, 'tester'), 0, 'zweite Glock-Variante zählte mit');
    assert.equal(store.addSkin(stKnife.id, 'tester'), 1);
    assert.equal(store.getSkin(stKnife.id, 'tester'), 1, 'Messer zählte nicht');
    assert.equal(store.getSkin(baseA.id, 'tester'), 0, 'normale Variante zählte mit');
    assert.equal(store.addSkin(baseA.id, 'tester'), 0, 'normale Variante ließ sich hochzählen');

    assert.equal(store.getSkin(stA.id, 'andere'), 0, 'anderer Spieler erbte den Zähler');
    assert.equal(store.addSkin(stA.id, 'andere'), 1, 'anderer Spieler zählte nicht getrennt');

    const reloaded = createStatTrak(storage, 20);
    assert.equal(reloaded.getSkin(stA.id, 'tester'), 1, 'v2-Stand wurde nicht geladen');
    assert.equal(reloaded.getSkin(stB.id, 'tester'), 0, 'fremde Variante wurde beim Laden verändert');
    assert.equal(reloaded.getSkin(stKnife.id, 'tester'), 1, 'Messer-Stand wurde nicht geladen');
});

test('v1 bleibt erhalten, wenn v2 nicht geschrieben werden kann', () => {
    const storage = memoryStorage({
        nv_stattrak_v1: JSON.stringify({ tester: { 7: 4 } })
    });
    storage.failWrites = true;
    const store = createStatTrak(storage, 20);

    assert.equal(store.getSkin(stA.id, 'tester'), 4, 'Migration war ohne v2-Speicherung nicht lesbar');
    assert.ok(storage.getItem('nv_stattrak_v1'), 'v1 wurde trotz fehlgeschlagener v2-Speicherung gelöscht');
});

test('vorhandene v2-Zähler werden bei erneutem Laden nicht durch v1 überschrieben', () => {
    const storage = memoryStorage({
        nv_stattrak_v2: JSON.stringify({ tester: { [stA.id]: 6, [stB.id]: 5 } }),
        nv_stattrak_v1: JSON.stringify({ tester: { 7: 99 } })
    });
    const store = createStatTrak(storage, 20);

    assert.equal(store.getSkin(stA.id, 'tester'), 6);
    assert.equal(store.getSkin(stB.id, 'tester'), 5);
});

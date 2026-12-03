// Permanente Node-Tests für die Fehleranzeige (js/error-box.js). Start: npm test
// Der ausgelieferte Handler wird in einem eigenen Kontext mit kleinen DOM-Stubs ausgeführt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../js/error-box.js', import.meta.url), 'utf8');
assert.match(source, /addEventListener\('error'/, 'Fehler-Handler fehlt in js/error-box.js');

function page() {
    const box = { style: { display: '' }, textContent: '' };
    const handlers = new Map();
    const warnings = [];
    const windowStub = {
        addEventListener(type, fn) {
            if (!handlers.has(type)) handlers.set(type, []);
            handlers.get(type).push(fn);
        },
        console: { warn: (msg) => warnings.push(String(msg)) }
    };
    const context = {
        window: windowStub,
        document: { getElementById: (id) => (id === 'error-box' ? box : null) },
        console: windowStub.console,
        location: { href: 'https://example.test/' },
        URL
    };
    vm.createContext(context);
    vm.runInContext(source, context, { filename: 'js/error-box.js' });
    const fire = (type, event) => { for (const fn of handlers.get(type) || []) fn(event); };
    return {
        box,
        warnings,
        error(props = {}) { fire('error', { target: windowStub, message: '', filename: '', lineno: 0, ...props }); },
        rejection(reason) { fire('unhandledrejection', { reason }); },
        missing(target) { fire('error', { target }); }
    };
}

test('anonymes "Script error." bleibt im Overlay unsichtbar', () => {
    const p = page();
    p.error({ message: 'Script error.' });
    assert.equal(p.box.style.display, '');
    assert.equal(p.box.textContent, '');
    assert.match(p.warnings.join('\n'), /\[externes Skript\] Script error\./);
});

test('Fehler ohne Datei (fremdes Skript) wird nur in der Konsole gemeldet', () => {
    const p = page();
    p.error({ message: 'boom' });
    assert.equal(p.box.textContent, '');
    assert.match(p.warnings.join('\n'), /boom/);
});

test('eigener Fehler erscheint mit Datei und Zeile', () => {
    const p = page();
    p.error({ message: 'Testfehler', filename: 'https://example.test/js/main.js', lineno: 42 });
    assert.equal(p.box.style.display, 'block');
    assert.equal(p.box.textContent, 'Fehler: Testfehler (main.js:42)');
});

test('Dateiname ohne Query-String', () => {
    const p = page();
    p.error({ message: 'Test', filename: 'https://example.test/?v=1234', lineno: 7 });
    assert.equal(p.box.textContent, 'Fehler: Test (example.test:7)');
});

test('fehlende Spieldatei wird mit Pfad gemeldet', () => {
    const p = page();
    p.missing({ src: '/maps/kein-map.glb' });
    assert.equal(p.box.textContent, 'Datei konnte nicht geladen werden: /maps/kein-map.glb');
});

test('unbehandelte Zurückweisung mit Fehler wird angezeigt', () => {
    const p = page();
    p.rejection(new Error('Asynchroner Fehler'));
    assert.equal(p.box.textContent, 'Fehler: Asynchroner Fehler');
});

test('anonyme Zurückweisung "Script error." bleibt still', () => {
    const p = page();
    p.rejection('Script error.');
    assert.equal(p.box.textContent, '');
    assert.match(p.warnings.join('\n'), /Script error\./);
});

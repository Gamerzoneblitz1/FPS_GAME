// Permanente Node-Tests für die Fehleranzeige. Start: npm test
// Getestet wird genau der ausgelieferte Inline-Handler: er wird aus index.html gelesen
// und mit kleinen DOM-Stubs in einem eigenen Kontext ausgeführt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const block = inline.find((s) => s.includes('__showError'));
assert.ok(block, 'Fehler-Handler fehlt in index.html');
const marker = block.indexOf('// Zeigt Skript-');
assert.ok(marker >= 0, 'Kommentar des Fehler-Handlers fehlt');
const end = block.indexOf('})();', marker);
assert.ok(end > marker, 'Ende des Fehler-Handlers fehlt');
const source = block.slice(marker, end + '})();'.length);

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
        console: windowStub.console
    };
    vm.createContext(context);
    vm.runInContext(source, context, { filename: 'index.html' });
    const fire = (type, event) => { for (const fn of handlers.get(type) || []) fn(event); };
    return {
        box,
        warnings,
        context,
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

test('fehlende Spieldatei wird mit Pfad gemeldet', () => {
    const p = page();
    p.missing({ hasAttribute: () => false, src: '/maps/kein-map.glb' });
    assert.equal(p.box.textContent, 'Datei konnte nicht geladen werden: /maps/kein-map.glb');
});

test('data-optional (Fallback-Kette) bleibt still', () => {
    const p = page();
    p.missing({ hasAttribute: (name) => name === 'data-optional', src: '/maps/optional.glb' });
    assert.equal(p.box.textContent, '');
    assert.equal(p.box.style.display, '');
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

test('window.__showError hängt weitere Zeilen an', () => {
    const p = page();
    p.error({ message: 'Eins', filename: 'https://example.test/a.js', lineno: 1 });
    p.context.window.__showError('Zusatz');
    assert.equal(p.box.textContent, 'Fehler: Eins (a.js:1)\nZusatz');
});

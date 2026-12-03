// error-box.js — zeigt Skript-/Ladefehler direkt im Spiel an (statt nur stillem Blackscreen).
// Wird als klassisches Skript vor allen Bibliotheken geladen, damit auch frühe Ladefehler ankommen.
// Alle Bibliotheken liegen unter /vendor; eigene Fehler tragen deshalb immer Datei und Zeile.
// Fremde Skripte (Browser-Erweiterungen, Analytics) melden sich anonym als "Script error." – solche
// Meldungen gehören in die Konsole, nicht ins Fehler-Overlay.
(function () {
    var box = document.getElementById('error-box');
    function show(msg) { box.style.display = 'block'; box.textContent += (box.textContent ? '\n' : '') + msg; }
    function external(msg) { if (window.console && console.warn) console.warn('[externes Skript] ' + msg); }
    function shortFile(file) {
        try {
            var u = new URL(file, location.href);
            return u.pathname.split('/').filter(Boolean).pop() || u.hostname || 'Seite';
        } catch (err) {
            return String(file).split('/').pop().split('?')[0] || 'Seite';
        }
    }
    window.addEventListener('error', function (e) {
        var t = e.target;
        if (t && t !== window && (t.src || t.href)) { show('Datei konnte nicht geladen werden: ' + (t.src || t.href)); return; }
        var msg = e.message || 'Unbekannter Fehler';
        // Ohne Datei/Zeile hat der Browser die Details gesperrt: fremdes Skript, kein Spielfehler.
        if (!e.filename || msg === 'Script error.') { external(msg); return; }
        show('Fehler: ' + msg + ' (' + shortFile(e.filename) + ':' + e.lineno + ')');
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
        var r = e.reason;
        var msg = r && r.message ? r.message : (typeof r === 'string' ? r : '');
        if (!msg || msg === 'Script error.') { external(msg || 'Unbehandelte Zurückweisung'); return; }
        show('Fehler: ' + msg);
    });
})();

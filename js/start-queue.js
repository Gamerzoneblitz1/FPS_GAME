// start-queue.js — entscheidet, wann ein per PLAY vorgemerkter Start ausgeführt werden darf.
// Solange die Karte lädt, wird der Start nie verworfen: Auf langsamen Verbindungen trifft die
// Server-Ablehnung (z. B. Modus nicht verfügbar) oder das Zeitlimit während des Ladens ein.
// Ohne diese Regel passiert nach dem Laden nichts mehr, obwohl PLAY gedrückt wurde.
export function pendingStartAction({ pending, hasEntered, mapLoading, currentMapId, curModeId, now, limitMs = 14000 }) {
    if (!pending) return 'none';
    if (hasEntered) return 'clear';
    if (mapLoading) return 'wait';
    if (pending.denied) return 'start';                                    // Kartenwechsel abgelehnt: auf der aktuellen Karte starten
    if (currentMapId === pending.mapId && curModeId === pending.mode) return 'start';
    if (now - pending.at > limitMs) return 'start';                        // Wechsel nicht möglich: nicht hängen bleiben
    return 'wait';
}

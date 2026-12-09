# Karten (maps/)

Das Spiel liest die Kartenliste aus `maps/index.json`. Im Hauptmenü gibt es eine Auswahl „KARTE“.
(Kartenwechsel geht nur, wenn du allein auf dem Server bist – alle Spieler spielen immer dieselbe Karte.)

## Neue Karte hinzufügen (.glb)

1. Die Datei nach `maps/` legen, z. B. `maps/italy.glb`.
2. In `maps/index.json` einen Eintrag ergänzen:

```json
{
  "id": "italy",
  "name": "Italy",
  "type": "glb",
  "file": "maps/italy.glb",
  "scale": 0.03125
}
```

Danach `npm run build:occluders` ausführen, damit die Granaten auf der neuen Karte funktionieren.

3. Server neu starten (er liest die Liste beim Start), Seite neu laden, Karte im Menü wählen.

## Skalierung (wichtig)

Spieler, Waffen und Bewegung bleiben unverändert – die **Karte** wird skaliert. Augenhöhe im Spiel = 2,0 m.

| Quelle der Karte | `scale` |
|---|---|
| Rohe Source-Einheiten (CS2/CSGO-Exporte, 1 Einheit ≈ 1 Zoll) | ca. `0.03125` (= 2.0 / 64) |
| Export in Metern | ca. `1.2` |

Zum Feintunen ohne Datei zu ändern: URL-Parameter `?mapscale=0.04`. Wenn es passt, den Wert in `index.json` eintragen.
**Achtung:** `?mapscale` ändert nur die Client-Kollision; die Granaten-Occluder werden mit der Manifest-Skalierung gebaut.
Für Mehrspieler/öffentliche Server den Parameter nicht verwenden oder die Tabellen mit der passenden Skalierung neu erzeugen.
Unter dem Kartennamen im Menü steht die Kartengröße, die Anzahl der Kollisionsboxen und die Spawn-Quelle.

## Optionale Felder

- `rotationY` (Grad), `spawns` (`[{"x":0,"y":2,"z":0}]`), `voxel` (Kollisionsraster, Standard 0.5 m), `wallSlope`,
  `chunk`, `lighting`, `ambient`, `hemisphere`, `sun`, `background`, `fog`, `fogDensity`, `doubleSide`.
- **Spawns:** Objekte in der Datei, deren Name mit `spawn` beginnt (z. B. `spawn_1`), werden als Spawnpunkte genutzt.
  Ohne solche Objekte und ohne `spawns` werden Spawns automatisch gesucht.

## Wie die Kollision entsteht

Wände (steile Dreiecke) werden automatisch in Kollisionsboxen umgewandelt; Böden, Treppen und Rampen
werden per Boden-Raycast gegen die Meshes erkannt. Die Karte wird automatisch zentriert und auf y = 0 gesetzt.
Fällst du aus der Karte, wirst du zurückgesetzt.

## Occluder für den Granaten-Impact (HE, Blitz, Rauch)

Der Server prüft für HE, Blitz und Rauch denselben Impact-/Bounds-Pfad an Wänden, Böden, Decken und schrägen Flächen. Dafür liegt neben jeder GLB eine Tabelle
`maps/<id>.occluders.json` (Wandboxen sowie exakte Flächen- und Slope-Dreiecke, ohne die vier unsichtbaren
Außengrenzen des Clients). Nach einer Kartenänderung neu erzeugen:

```bash
npm run build:occluders
```

Die Tabellen werden aus derselben GLB, Skalierung und Zentrierung wie die Client-Kollision gebaut
und von `npm test` gegen die GLB geprüft. Steile Dreiecke bleiben Wandboxen. Horizontale Dreiecke
werden als exakte Boden-/Decken-Dreiecke gespeichert, statt als grobes 0,5-m-Raster ganze Zellen
zu belegen; dadurch blockieren Lücken und Kanten keine Granatenstrahlen mehr. Dreiecke zwischen
`wallSlope` und `floorSlope` (Rampen und schräge Decken) werden als exakte Slope-Dreiecke
gespeichert. Jede Tabelle enthält `formatVersion: 3`, `generatorVersion`, einen
SHA-256-`sourceHash` aus GLB und Platzierungsparametern sowie einen `contentHash` über Boxen,
Flächen, Slopes und Metadaten. Fehlt eine gültige Tabelle, ist sie alt, passt der Quellhash nicht
zur aktuellen GLB oder wurde der Inhalt verändert/abgeschnitten, schreibt der Server eine
Warnung ins Log und lehnt alle Granatenwürfe ab (fail closed), statt sie ungeprüft durch Wände zuzulassen. Ziele außerhalb der
GLB-Box werden abgelehnt; die vier unsichtbaren Außengrenzen des Clients gehören bewusst nicht
in die Tabelle. Die Scan-Kosten von `losBlocked` misst `npm run bench:occluders`.

## Arenen aus dem Generator (Foundry, Terminal)

`maps/foundry.glb` und `maps/terminal.glb` sind selbst erzeugte Arenen. Die Quelle ist
`scripts/build-arena-glb.mjs`. Das Skript schreibt auch die Texturen (256×256-PNG aus Code,
im GLB eingebettet): Beton, rostiges Wellblech, Stahlplatten, Ziegel, Holz, Fliesen- und
Metallböden, Glas, Lampen und Markierungen. Es gibt keine fremden Assets und keinen Download.

Foundry ist 94 × 48 m groß: drei Ebenen (Boden, Deck, Laufsteg), drei Treppen und ein
Westannex mit Verladerampe, Regalen und eigenem Laufsteg. Terminal ist 112 × 40 m groß:
zwei Ebenen (Boden, Mezzanin) mit breiter Rampe und Treppe sowie zwei Gate-Flügel mit
Sitzreihen, Schaltern, Café und Shop. Dazu kommen Schmelzofen mit Kamin, Walzstraße,
Portalkran, Rohre, Regale, Bänke, Gepäckband, Café, Check-in und Sicherheitsschleusen.

```bash
npm run build:arena       # schreibt beide GLB neu
npm run build:occluders   # schreibt die Occluder-Tabellen dazu
```

Maße, Materialien, Texturen und Deckung stehen als Aufrufe in `buildFoundry()` bzw.
`buildTerminal()`, die Texturfunktionen in `TEXTURES`. Die Spawnpunkte stehen nur in
`maps/index.json`; der Build gibt sie zur Kontrolle aus.

## Hinweise

- Sehr große Karten (> ~1 Mio. Dreiecke) laden langsam; vorher in Blender dezimieren. Die Occluder-Erzeugung unterstützt kein Draco-komprimiertes GLB.
- Der Bloom-Effekt kann helle Tageslicht-Karten überstrahlen.
- Die alte `js/map.js` kann gelöscht werden (liegt jetzt als `maps/neon-vault.js`).
- Lokal testen: `npm start` und `http://localhost:3000` öffnen. Die Seite verbindet sich automatisch mit ihrem eigenen Origin; die feste Render-URL wird nur beim Öffnen als `file://` benutzt.

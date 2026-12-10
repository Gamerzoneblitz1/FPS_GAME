# Counter-Strike 2 · Browser

Ein CS2-inspirierter Ego-Shooter, der komplett im Browser läuft: **Three.js** für die 3D-Welt, **Socket.IO** für Multiplayer und **Node.js/Express** als Server. Kein Launcher, kein Account und kein Build-Schritt – Namen eingeben, „SPIELEN“ drücken.

> **Fan-Projekt:** Dieses Projekt ist nicht mit Valve, Counter-Strike oder Steam verbunden. „Counter-Strike“ und „CS2“ sind Marken von Valve. Hier handelt es sich um ein unabhängiges Hobby-Spiel, nicht um ein offizielles CS2.

![Kaufmenü im CS2-Stil mit Waffen-Skins und StatTrak](docs/kaufmenu.png)

## Was drin ist

- **Kaufmenü im CS2-Stil** mit fünf Kategorien (Equipment, Pistols, Mid-Tier, Rifles, Grenades), Kaufzeit, Kaufzone, Geld, Weste/Helm und Loadout-Seitenleiste.
- **19 Schusswaffen + Messer (20 Waffen)** – darunter **AK-47**, **M4A4**, **AWP** und **Desert Eagle** – mit T-/CT-Zuordnung wie in CS2, prozeduralen Modellen, zwei Loadout-Slots, Waffen-Drops und Aufheben am Boden. In der Ego-Ansicht wird jede Waffe sichtbar von behandschuhten Händen mit Unterarmen gehalten (reine Optik – Werte, Mündung und Rückstoß bleiben unverändert). Die Spielerfiguren in der Third-Person-Ansicht – andere Spieler, Bots und die Charakter-Vorschau – haben einen gerundeten Helm mit Visier, Atemmaske, Ohrmuscheln und Helmfirst, eine geschichtete Brustplatte mit Weste, Magazintaschen und Karabinerriemen, gerundete Schulterkappen mit Panzerkante, Ellbogen-/Knieschoner, gepanzerte Stiefel mit Neonstreifen sowie einen Rucksack mit Schlafrolle oder Kanistern. Die Waffe wird in einer entspannten Low-Ready-Pose gehalten, die Brust bleibt sichtbar; im Stand atmet die Figur leicht. An den Armenden tragen sie behandschuhte Fäuste aus der Inventar-Faust, mit hellerem Leder für die Distanz statt dunkler Handboxen. Die Charakter-Skins wählen außerdem eines von **vier Modellen** mit deutlich verschiedener Silhouette: **Sturm** (runder Helm, Antenne, Funkgerät und Schlafrolle), **Späher** (Kappe, Headset, flacher Rücken ohne Rucksack), **Schwer** (breiter Juggernaut-Helm, doppelte Schulterplatten, Kanisterrucksack) und **Phantom** (Kapuze, Gasmaske, Schulterumhang und gewickelte Beine). Jedes Modell trägt drei der zwölf Charakter-Skins.
- **Skins, Kisten und Inventar**: Jede der **20 Waffen** hat eigene Skin-Serien (auch die neuen Waffen ab Index 7); Skins werden im Code erzeugt, gehören zu genau einer Waffe oder zum Charakter und können aus Kisten gezogen werden. Das Inventar hat eine **3D-Inspect-Ansicht** (ziehen = drehen), in der die Waffe in behandschuhten Händen mit einzeln gegliederten Fingern und hellen Fingerspitzen liegt; an der Stützhand ist der Daumen sichtbar, beim Messer und Karambit bleibt der Fingerring frei.
- **StatTrak™-Varianten**: Jeder Waffen- und Messer-Skin existiert zusätzlich als StatTrak™-Variante (gleiche Optik, eigener Gegenstand). Jede Kiste hat **10 % Chance** auf die StatTrak™-Variante. Der Kills-Zähler gehört zur jeweiligen StatTrak™-Variante (auch Messer), wird im Skin-Detail angezeigt und bleibt kosmetisch/lokal pro Spielername (nicht server-synchronisiert). Alte pro-Waffe-Zähler werden einmalig auf alle StatTrak™-Varianten dieser Waffe übertragen, weil der alte Stand die Variante nicht kannte.
- **Sechs Messertypen** (Kampfmesser, Bajonett, Karambit, Butterfly, Dolch, Machete): im Loadout und im Skin-Detail wählbar, für alle Messer-Skins gemeinsam.
- **Fortschritt**: XP, Level, eine Kiste pro Level, Inventar und Loadout pro Spielername.
- **Drei Spielmodi**: Deathmatch, Bombplant und Rettungsmission – inklusive Bots, Kartenrotation und Kartenwahl. **Die Bots kämpfen gegen dich und gegeneinander**, suchen Gegner auch über größere Entfernung und reagieren auf Schüsse in der Nähe (Standard: 10 Bots, `BOT_COUNT` steuert die Anzahl).
- **Granaten**: HE-, Blend- und Rauchgranate, im Kaufmenü per Karten-Klick kaufen und im Spiel mit **4/5/6** (oder Klick auf den HUD-Slot) werfen. HE macht Schaden im Umkreis, Blitz blendet (auch die Bots), Rauch blockiert die Sicht – für Spieler und Bots. Werte, Anzahl und Wurfweite prüft der Server (wie bei den Waffen). **Alle drei Granaten laufen serverseitig durch denselben strikt fail-closed Impact-/Bounds-Pfad**: Ohne gültige Occluder-Tabelle wird kein Wurf angenommen, das Ziel muss in der Kartenbox liegen, und die Bahn wird vom serverseitigen Auge am ersten Treffer an Wänden, Böden, Decken und schrägen Flächen gekappt. Die Occluder stammen aus derselben GLB wie die Client-Kollision; nur die Wirkung bleibt typabhängig (HE-Schaden mit Sichtlinienprüfung, Blitz, Rauch). Wurf- und Waffenwerte bleiben unverändert.
- **Server-autoritative Kampf- und Wirtschaftslogik**: Der Server berechnet Schaden, Feuerrate, Magazine, Geld und Weste selbst; der Client meldet nur Absichten.
- **Multiplayer** über Socket.IO, inklusive Reconnect-Schutz für Geld, Weste, Loadout und Punktestand.
- **Mobil spielbar**: Touch-Steuerung, adaptive Grafikqualität und installierbare PWA.

## Schnellstart

Voraussetzungen:

- **Node.js ≥ 18**
- **Aktueller Browser mit WebGL** (Chrome, Edge, Firefox oder Safari)
- **Maus + Tastatur** am Desktop; auf Touch-Geräten erscheint die Touch-Steuerung
- Internetzugang für den Mehrspieler-Modus (Three.js und der Socket.IO-Client liegen im Projekt unter `vendor/`)

```bash
npm install
npm start
```

Danach **http://localhost:3000** öffnen, einen Spielernamen eintragen, Modus und Karte wählen und auf **SPIELEN** klicken.

- Ein zweiter Browser-Tab ist ein zweiter Spieler.
- Bots werden automatisch gestartet (Standard: 10); der erste menschliche Spieler hostet ihre KI. Die Bots greifen dich und andere Bots an, sobald sie einen Gegner sehen oder hören.
- Anderer Port: `PORT=4000 npm start`.

## Steuerung

| Taste | Aktion |
|---|---|
| `W A S D` | Bewegen |
| `Shift` | Sprinten |
| `C` / `Strg` | Sliden |
| `Leertaste` | Springen |
| Maus | Umsehen / Schießen |
| Rechtsklick | Zielen |
| `R` | Nachladen |
| `1` / `2` / `3` | Waffe 1 / Waffe 2 / Messer |
| `4` / `5` / `6` | Granate werfen (HE / Blitz / Rauch) |
| `B` | Kaufmenü |
| `G` | Waffe oder Bombe ablegen |
| `F` | Waffe ansehen |
| `H` | Heilspritze benutzen |
| `Tab` | Leaderboard |
| `Esc` | Pause, Reset und Optionen |

Im Kaufmenü kaufen die Tasten **1–9** die jeweilige Schnellkauf-Waffe und **0** die Weste; die Zahl im Eck einer Karte ist ihre Taste. Im Team-Modus gibt es T- bzw. CT-Waffen nur für das eigene Team, im Deathmatch sind alle Waffen frei; der Tester-Account kauft beide Seiten überall gratis. Zielaktionen wie Bombe legen/entschärfen oder Geiseln tragen werden im HUD eingeblendet.

## Modi und Karten

| Modus | Karte | Ziel |
|---|---|---|
| Deathmatch | Italy, Foundry, Terminal | Jeder gegen jeden; Käufe sind gratis, schnelle Respawns |
| Bombplant | – | Terroristen legen die Bombe, Anti-Terror entschärft sie |
| Rettungsmission | – | Anti-Terror bringt die Geiseln zur Rettungszone |

Bombplant und Rettung brauchen eine Karte mit diesen Modi. Im Moment steht in `maps/index.json` nur Deathmatch.

Standardmäßig wechselt der Modus alle **5 Minuten**; vorher stimmen die Spieler 15 Sekunden lang über die nächste Karte ab. Karten können nur Modi spielen, die in `maps/index.json` eingetragen sind. Mit `ROUND_MINUTES=0` wird die Rotation abgeschaltet. Wie du eigene Karten hinzufügst, steht in [`maps/README.md`](maps/README.md).

## Wirtschaft und Fortschritt

Im Team-Modus (Bombplant/Rettungsmission):

- Startgeld: **800 $**, Maximum: **16.000 $**
- Kill an einem Menschen: **300 $** (Bots geben kein Kopfgeld)
- Rundenausgang: **3.250 $** Sieg / **1.400 $** Niederlage
- Bombe legen oder entschärfen: je **300 $**
- Kevlar + Helm: **1.000 $**
- Kaufzeit: **25 Sekunden** ab Rundenstart, nur in der Kaufzone am eigenen Spawn; wer tot ist, kauft für die nächste Runde
- Tod entfernt Weste, Helm und Loadout; Waffen bleiben am Boden liegen

Deathmatch bleibt gratis, damit niemand ohne Waffe festsitzt. Der Server prüft Waffe, Munition, Nachladen, Feuerrate und Treffer selbst.

Fortschritt:

- **150 XP** pro Kill, **0,25 XP** pro Schadenspunkt
- Pro Level-Aufstieg gibt es eine Kiste; Kisten enthalten Skins für Waffen oder den Charakter
- Spielstand wird pro Name lokal **und** auf dem Server gespeichert; Gäste ohne Namen speichern nicht
- Jeder Testaccount (beliebiger Name aus `TEST_ACCOUNTS`, Standard **`tester`**) startet mit **Level 100 und 99 Kisten** und besitzt automatisch **alle Skins inklusive aller StatTrak™-Varianten**; alle **sechs Messertypen** sind wählbar. Ausgerüstete Skins und Loadout werden lokal gespeichert; beim Server-Abgleich gewinnt die zuletzt geänderte Seite (der Messertyp bleibt lokal). Für einen öffentlichen Server mit `TEST_ACCOUNTS=` abschalten.

## Konfiguration

Der Server liest folgende Umgebungsvariablen:

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `3000` | HTTP- und Socket.IO-Port |
| `MAP` | `italy` | Startkarte (`italy`, `foundry` oder `terminal`) |
| `MODE` | `dm` | Startmodus (`dm`, `bomb`, `rescue`); muss zur Karte passen |
| `ROUND_MINUTES` | `5` | Minuten pro Rotation; `0` schaltet die Rotation ab |
| `BOT_COUNT` | `10` | Anzahl Bots (0–20) |
| `RECONNECT_GRACE_SEC` | `90` | Wie lange Geld/Loadout nach einem Disconnect erhalten bleiben; `0` = aus |
| `TEST_ACCOUNTS` | `tester` | Kommagetrennte Namen mit Test-Level 100 und allen Skins; leer = keine Testaccounts |
| `DATA_DIR` | `./data` | Ordner für `progress.json` (optional auf eine Persistent Disk legen) |
| `UPSTASH_REDIS_REST_URL` | – | Upstash-REST-URL für dauerhafte Spielstände |
| `UPSTASH_REDIS_REST_TOKEN` | – | Zugehöriger Upstash-Token |

`UPSTASH_REDIS_REST_URL` und `UPSTASH_REDIS_REST_TOKEN` müssen **beide** gesetzt sein, damit Upstash benutzt wird. Ohne Upstash landen die Spielstände in `data/progress.json`; dieser Ordner ist per `.gitignore` ausgeschlossen.

## Deployment

Das Spiel ist ein einzelner Node-Dienst: Express liefert die statischen Dateien aus, Socket.IO läuft auf demselben Port. Für **Render** reicht ein Web Service mit:

- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Node-Version:** 18 oder neuer

Auf Render Free ist das Dateisystem **nicht dauerhaft**: Ohne Upstash oder eine eingebundene Persistent Disk (mit `DATA_DIR` auf den Mount-Pfad) gehen Server-Spielstände bei Neustart oder Deploy verloren. Die lokale Kopie im Browser bleibt bestehen und wird beim nächsten Login wieder mit dem Server abgeglichen.

**Bandbreite (wichtig):** Render Hobby enthält **5 GB ausgehenden Traffic pro Monat**; jedes weitere GB kostet 0,15 $. Ohne Zahlungsmittel schaltet Render bei Überschreitung alle Free-Dienste **bis zum Monatsende** ab (Seite zeigt „Workspace suspended“). Weiterlaufen: im Render-Dashboard **Remove usage limits** wählen (Zahlungsmittel hinterlegen) oder auf Pro wechseln (25 GB). Der Server hält den Verbrauch klein: JS/CSS/HTML und die Karten-GLBs gehen **gzip-komprimiert** raus (Sparpotenzial 15–86 %), `/img/` und `/icons/` sind einen Tag, `/vendor/` eine Woche cachebar. Karten und Code revalidieren per ETag: keine erneute Übertragung, aber Änderungen sind sofort sichtbar. Größter Einzelposten bleibt `maps/italy.glb` mit rund 11 MB (JPEG-Texturen); wer noch mehr sparen will, verkleinert dessen Texturen.

## Projektstruktur

```text
server.js            Express + Socket.IO, Wirtschaft, Runden, Bots, Spielstände
index.html           UI, HUD und Hauptmenü; lädt Three.js/Socket.IO aus vendor/
vendor/              Three.js r128, Postprocessing-Helfer und Socket.IO-Client
css/cs2.css          Kaufmenü- und Interface-Styles
js/main.js           Spielstart, Render-Loop, Kaufmenü, StatTrak, Eingaben
js/menu.js           CS2-Menü-Shell: Startseite, Inventar, Loadout, Spielen, Store, News
js/start-queue.js    Entscheidet, wann ein vorgemerkter Start ausgeführt wird
js/stattrak.js       StatTrak™-Zähler pro Variante inklusive v1-Migration
js/error-box.js      Fehleranzeige: eigene Fehler mit Datei/Zeile, fremde "Script error." nur in der Konsole
js/package.json      ESM-Marker für die Node-Tests der js/-Module
js/weapon.js          Waffenwerte, Skin-UVs, Messer-Auswahl und Waffen-Manager
js/hands.js           Handschuhe für Ego-Ansicht, Inventar-Inspect und Spielerfiguren
js/framing.js         Kamera-Fit und Zentrierung für die 3D-Vorschau (Körper und Hände)
js/gunparts.js        Bausteine und Vertex-Schattierung für die Waffenmodelle
js/gunmodels.js      Sammel-Export der Waffenmodelle
js/gunmodels/        Modelle der 19 Schusswaffen und 6 Messer, nach Gattung getrennt
js/skins.js          Skin-Katalog, Seltenheiten und Kisten
js/skintex.js        Prozedurale Skin-Texturen
js/progression.js    XP, Level, Inventar und Loadout (lokal + Server-Sync)
js/player.js         Spielerfigur (Helm, Rüstung, Ausrüstung), Animationen und Charakter-Skins
js/bots.js           Bot-KI (läuft im Browser des Bot-Hosts)
js/grenades.js       Granaten-Werte (Preis, Zündzeit, Radius, Schaden) und Wurf-Helfer
server/occluders.js  GLB-Parser, Wandboxen, exakte Flächen-/Slope-Dreiecke und Segment-/Sichtlinientests für den gemeinsamen Granaten-Impact (HE, Blitz, Rauch)
scripts/             Entwickler-Werkzeuge (build-arena-glb.mjs baut die Arenen, build-occluders.mjs erzeugt die Occluder-Tabellen)
js/modes.js          HUD und 3D-Objekte für Bombplant/Rettungsmission
js/maps.js           Kartenliste und Laden der GLB-/Grid-Karten
js/glbmap.js         GLB-Karte, Kollisionen und Spawnpunkte
js/preview.js        Skin- und Waffenvorschau
js/effects.js        Tracer, Einschläge und Effekte
js/audio.js          Soundeffekte
js/settings.js       Steuerung, Crosshair und Einstellungen
maps/                index.json, Kartenmodelle, Occluder-Tabellen, Karten-Doku und Lizenzhinweise
models/              Platzhalter für externe Modelle
sw.js                Service Worker für die installierbare PWA
manifest.json        PWA-Manifest
test/                Node-Tests für StatTrak™-Speicher, Fehleranzeige, Start-Queue und Granaten
```

`node_modules/` und `data/` sind nicht Teil des Repositories.

## Entwicklung

- Es gibt **keinen Bundler und keinen Build-Schritt**. Der Client besteht aus nativen ES-Modulen; Änderungen an `js/` oder `css/` sind nach einem Reload aktiv.
- Three.js (r128) und der Socket.IO-Client liegen unter `vendor/` und werden vom Express-Server ausgeliefert; das Spiel lädt keine Skripte von Fremd-Hosts.
- **`npm test`** prüft den StatTrak™-Speicher pro Variante, die v1-Migration, die Fehleranzeige aus `index.html`, die Start-Queue, die Granaten-Werte, die Granaten-Occluder inklusive exakter Boden-/Deckenflächen und Slope-Dreiecken (inkl. Abgleich mit der GLB und einem Regressionstest gegen das frühere 0,5-m-Raster), den gemeinsamen Granaten-Serverpfad (HE, Blitz, Rauch) per Socket.IO sowie Hände, Viewmodels, Vorschau-Fit und Figuren-Pose mit dem eingebauten Node-Testrunner. `npm test` enthält bewusst **keine** Timing-Messungen.
- **Occluder-Benchmark-Gate:** `npm run bench:occluders` misst den Worst-Case-Scan von `losBlocked` separat und beendet sich bei einer Regression mit Exit-Code 1. Standard: 3 Runden × 1.200 Iterationen; geprüft wird der **Median der Runden-p95-Werte** gegen ein Kartenbudget (Italy, Foundry und Terminal je **0,30 ms**, ca. 4–8× Reserve). Zusätzlich läuft ein **senkrechter Flächen-Exact-Scan** ohne Broad-Phase durch alle Flächen-Dreiecke (je **1,00 ms**), ein **Slope-Scan ohne globale Abkürzung** durch alle Slope-AABBs (je **0,60 ms**) und ein **Slope-Exact-Scan** ohne AABB-Abkürzung durch alle Slope-Dreiecke (je **0,50 ms**). `BENCH_MAX_P95_MS` überschreibt das Box-Budget, `BENCH_FLOOR_EXACT_MAX_P95_MS` das Flächen-Budget, `BENCH_SLOPE_MAX_P95_MS` das Slope-Budget, `BENCH_SLOPE_EXACT_MAX_P95_MS` das Exact-Budget; `BENCH_ROUNDS` und `BENCH_ITERATIONS` ändern die Messung. Einzelne Scheduling-Ausreißer kippen das Gate nicht. Derselbe Befehl läuft als eigener Job in `.github/workflows/occluder-bench.yml` auf Push/PR; die normalen Tests bleiben davon unberührt.
- **Neue Arena?** `npm run build:arena` schreibt `maps/foundry.glb` und `maps/terminal.glb` aus `scripts/build-arena-glb.mjs`; danach `npm run build:occluders` für die Granaten-Occluder.
- **Karte geändert?** `npm run build:occluders` erzeugt `maps/<id>.occluders.json` neu. Die Tabellen enthalten Wandboxen sowie exakte Dreiecke für horizontale Böden/Decken und für Rampen/schräge Decken; alle schirmen die gemeinsame Granaten-Geometrie serverseitig ab. Jede Tabelle trägt `formatVersion: 3`, `generatorVersion`, einen SHA-256-`sourceHash` aus GLB und Platzierungsparametern sowie einen `contentHash` über Boxen, Flächen, Slopes und Metadaten. Fehlt eine gültige Tabelle, hat sie ein altes Format, passt der Quellhash nicht zur aktuellen GLB oder wurde der Inhalt verändert/abgeschnitten, lehnt der Server alle Granatenwürfe ab (fail closed), statt sie ungeprüft durch Wände zuzulassen. Ziele außerhalb der GLB-Kartenbox werden ebenfalls abgelehnt, weil die vier unsichtbaren Außengrenzen des Clients keine Wände sind. Die Scan-Kosten prüft das separate `npm run bench:occluders`-Gate (siehe oben).
- Der Server ist für ein öffentliches Hobby-Spiel gedacht, aber nicht gehärtet: Es gibt keine Passwörter oder echte Konten, XP werden im Client berechnet, und der Bot-Host ist ein normaler Browser. Für kompetitives Spiel sollten diese Punkte angegangen werden.

## Credits und Lizenzen

- **Foundry und Terminal:** Diese beiden Arenen erzeugt `scripts/build-arena-glb.mjs` im Code (`npm run build:arena`); sie enthalten keine fremden Assets.
- **Three.js** (MIT), **Socket.IO** (MIT) und **Express** (MIT) sind die zentralen Bibliotheken.
- Waffenmodelle und Skins werden im Code erzeugt; es werden keine Valve-Skin-Assets verwendet.
- Für die Italy-Karte liegt im Repository keine eigene Lizenzdatei. Vor einer Weiterverbreitung die Quelle und Rechte prüfen.
- Das Projekt selbst hat derzeit keine eigene `LICENSE`-Datei. Wenn du es veröffentlichst oder weiterverbreitest, solltest du eine passende Lizenz festlegen.

## Mitmachen

Issues und Pull Requests sind willkommen. Bitte den bestehenden Stil beibehalten, keine großen Binärdateien ohne Grund hinzufügen und Änderungen an Serverlogik und Kaufmenü kurz beschreiben.

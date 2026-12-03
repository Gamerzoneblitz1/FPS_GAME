# vendor/

Hier liegen die Browser-Bibliotheken des Spiels, damit keine Skripte von Fremd-Hosts
geladen werden: Fehler aus der Spiellogik bleiben so mit Datei und Zeile lesbar, und
eine CORS- oder CDN-Störung kann das Spiel nicht mehr lahmlegen.

| Datei | Version | Quelle |
| --- | --- | --- |
| `three.min.js` | r128 | https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js |
| `CopyShader.js`, `LuminosityHighPassShader.js`, `EffectComposer.js`, `RenderPass.js`, `ShaderPass.js`, `UnrealBloomPass.js` | r128 | https://github.com/mrdoob/three.js/tree/r128/examples/js |
| `PointerLockControls.js`, `GLTFLoader.js` | 0.128.0 | https://github.com/mrdoob/three.js/tree/r128/examples/js |
| `socket.io.min.js` | 4.6.1 | https://cdn.socket.io/4.6.1/socket.io.min.js |

Alle Dateien sind unverändert übernommen. Lizenzen: three.js und Socket.IO stehen
unter MIT (siehe die Lizenzhinweise in den Dateien bzw. in den jeweiligen Projekten).

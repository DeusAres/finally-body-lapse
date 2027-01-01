# finally-body-lapse

Foto di trasformazione del corpo, sempre nella stessa posa, da montare in un video. Web app, pensata per iPhone.

## Dove siamo: prototipo della fotocamera
- La prima foto fa da riferimento: contorno e articolazioni diventano la guida per le successive.
- **Angolo del telefono**, dal sensore di gravità: verticale per la prima foto (15° di margine), poi quello della prima, entro 3°. È la parte
  severa: un angolo diverso cambia la prospettiva, e dopo non si corregge.
- **Inquadratura** larga: distanza entro il 15%, posizione entro il 15% dell'altezza inquadrata. Ci pensa il riallineamento, che mette la
  persona al centro e taglia i bordi vuoti.
- **Posa** misurata dopo il riallineamento: entro il 5%, braccia 10%. Poi 1 s fermi e scatta da solo; la voce dice cosa correggere.
- Due inquadrature, scelte con la prima foto: corpo intero, o mezzo busto dalla testa a metà coscia o poco sotto.
- Si confrontano le articolazioni, non il riempimento della sagoma: quello deve poter cambiare, sono i progressi.
- **Superato quando** su un iPhone fa 10 foto di fila senza toccare lo schermo, e riviste in "Foto" la persona sta ferma al centro.

## Poi
Video MP4 con data e kg, che contiene gli originali e un JSON (durate, font, posizione) e si rigenera da lì a ogni aggiunta.

## Privacy
Nessuna foto lascia il telefono: stanno in IndexedDB, il modello è servito da `vendor/`. Due difese indipendenti:
- la telemetria di MediaPipe verso Google è tolta dalla libreria (`scripts/no-telemetry.mjs`, da rilanciare a ogni aggiornamento; un test lo controlla);
- il CSP in `index.html` vieta comunque ogni altro host.

## Uso
- `npm start` e poi http://localhost:8000 (`#cpu` nell'indirizzo forza la CPU). Da telefono serve HTTPS.
- `npm test`: geometria, suggerimenti e scatto.
- `scripts/artifact.sh CARTELLA`: copia da pubblicare come artifact di claude.ai, per provare sul telefono senza GitHub Pages.

## File
`app.js` flusso e pagina · `lib/align.js` confronto e riallineamento · `lib/level.js` angolo del telefono · `lib/pose.js` MediaPipe · `lib/draw.js` guida · `lib/voice.js` voce ·
`lib/store.js` IndexedDB · `vendor/mediapipe` @mediapipe/tasks-vision 1.5.0 + pose_landmarker_full (Apache 2.0)

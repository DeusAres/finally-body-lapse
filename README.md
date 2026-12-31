# finally-body-lapse

Foto di trasformazione del corpo, sempre nella stessa posa, da montare in un video. Web app, pensata per iPhone.

## Dove siamo: prototipo della fotocamera
- La prima foto fa da riferimento: contorno e articolazioni diventano la guida per le successive.
- La voce dice cosa correggere; lo scatto parte da solo dopo 1 s fermi entro il 3% dell'altezza testa-piedi (braccia: 6%).
- Si confrontano le articolazioni, non il riempimento della sagoma: quello deve poter cambiare, sono i progressi.
- **Superato quando** su un iPhone fa 10 foto di fila entro il 3% senza toccare lo schermo. Lo scarto di ogni foto si legge in "Foto".

## Poi
Video MP4 con data e kg, che contiene gli originali e un JSON (durate, font, posizione) e si rigenera da lì a ogni aggiunta.

## Privacy
Nessuna foto lascia il telefono. Il modello è servito da `vendor/`; il CSP in `index.html` blocca ogni altro host, compresa la telemetria
che MediaPipe tenta di inviare a Google.

## Uso
- `npm start` e poi http://localhost:8000 (`#cpu` nell'indirizzo forza la CPU). Da telefono serve HTTPS.
- `npm test`: geometria, suggerimenti e scatto.
- `scripts/artifact.sh CARTELLA`: copia da pubblicare come artifact di claude.ai, per provare sul telefono senza GitHub Pages.

## File
`app.js` flusso e pagina · `lib/align.js` confronto con il riferimento · `lib/pose.js` MediaPipe · `lib/draw.js` guida · `lib/voice.js` voce ·
`lib/store.js` IndexedDB · `vendor/mediapipe` @mediapipe/tasks-vision 1.5.0 + pose_landmarker_full (Apache 2.0)

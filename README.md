# finally-body-lapse

Foto di trasformazione del corpo, sempre nella stessa posa, da montare in un video. Web app, pensata per iPhone.

## La fotocamera
- La prima foto fa da riferimento: contorno e articolazioni diventano la guida per le successive.
- **Angolo del telefono**, dal sensore di gravità: verticale per la prima foto (15° di margine), poi quello della prima, entro 3°. È la parte
  severa: un angolo diverso cambia la prospettiva, e dopo non si corregge.
- **Inquadratura** larga: distanza entro il 15%, posizione entro il 15% dell'altezza inquadrata. Ci pensa il riallineamento, che mette la
  persona al centro e taglia i bordi vuoti.
- **Posa** misurata dopo il riallineamento: entro il 5%, braccia 10%. Poi 1 s fermi e scatta da solo; la voce dice cosa correggere.
- Due inquadrature, scelte con la prima foto: corpo intero, o mezzo busto dalla testa a metà coscia o poco sotto.
- Si confrontano le articolazioni, non il riempimento della sagoma: quello deve poter cambiare, sono i progressi.

## Il video
- Dopo lo scatto si segnano i kg; giorno, ora e kg vengono scritti sul fotogramma (carattere, dimensione, posizioni, secondi per foto e per la
  singola foto a scelta).
- **Il file salvato è anche l'archivio**: un MP4 normale, con in coda un box `uuid` che contiene foto originali, kg, pose e impostazioni
  (formato in `lib/mp4.js`). Riaprendolo si aggiunge una foto e il video si rifà dagli originali: nessuna perdita di qualità.
- Va tenuto in File: Foto e le chat possono togliere il box. Chi riceve il file può estrarre gli originali.
- Un fotogramma H.264 per foto, tutti autonomi. Prima di consegnarlo il file viene riletto e controllato.

## Privacy
Nessuna foto lascia il telefono se non nel video che salvi: stanno in IndexedDB, il modello è servito da `vendor/`. Due difese indipendenti:
- la telemetria di MediaPipe verso Google è tolta dalla libreria (`scripts/no-telemetry.mjs`, da rilanciare a ogni aggiornamento; un test lo controlla);
- il CSP in `index.html` vieta comunque ogni altro host.

## Uso
- Online: https://deusares.github.io/finally-body-lapse/ (GitHub Pages da `main`, cartella principale: ogni push va online).
  Su iPhone: Condividi → Aggiungi a Home. Così si apre a tutto schermo, funziona senza rete e iOS non ne cancella le foto per inattività.
- `npm start` e poi http://localhost:8000 (`#cpu` forza la CPU e mostra la velocità, `#debug` la mostra soltanto). Da telefono serve HTTPS.
- `npm test`: geometria, suggerimenti, scatto, formato del file, privacy, elenco dei file offline.
- `scripts/artifact.sh CARTELLA`: copia da provare come artifact di claude.ai.

## Aspetto
Un metro da sarta: fondo giallo, tacche nere, rosso solo per gli errori e per ciò che elimina. Le frasi da leggere a tre metri stanno sul
metro; il peso si sceglie facendolo scorrere. In home compare solo l'ombra della persona, mai una foto.

## File
`app.js` fotocamera e flusso · `lib/home.js` inizio · `lib/filmview.js` schermata del video · `lib/dial.js` metro del peso · `lib/project.js` foto e
impostazioni · `lib/film.js` disegno e codifica · `lib/mp4.js` formato · `lib/align.js` confronto e riallineamento · `lib/level.js` angolo del
telefono · `lib/pose.js` MediaPipe · `lib/draw.js` guida · `lib/figure.js` figura e ombra · `lib/voice.js` voce · `lib/store.js` IndexedDB ·
`sw.js` copia offline (cambiare `VENDOR` se cambia qualcosa in `vendor/`) · `vendor/mediapipe` @mediapipe/tasks-vision 1.5.0 +
pose_landmarker_full (Apache 2.0) · `vendor/barlow` Barlow (OFL)

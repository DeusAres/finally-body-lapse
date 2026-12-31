// Takes MediaPipe's usage log (a POST to odml.pa.googleapis.com every minute and on close) out of the vendored library.
// Run it again after every update of vendor/mediapipe; test/privacy.test.js fails until it has been.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../vendor/mediapipe/vision_bundle.mjs', import.meta.url);
const code = readFileSync(file, 'utf8');
// The logger's flush(), the only sender: emptied, so events are dropped and callers still get their "done".
const sender = /flush\(t,e\)\{if\(this\.error\).{0,600}?https:\/\/odml\.pa\.googleapis\.com\/v1\/log.{0,400}?e\?\.\("net-send-failed",t\)\}\)\}\}/g;
const found = code.match(sender)?.length ?? 0;
if (found !== 1) { console.error(`Expected one sender, found ${found}: the library has changed, look at it by hand`); process.exit(1); }
writeFileSync(file, code.replace(sender, 'flush(t){this.j=[],t?.()}'));
console.log('Telemetry removed');

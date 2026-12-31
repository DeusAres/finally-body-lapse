import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the vendored library has no telemetry (scripts/no-telemetry.mjs)', () => {
  // type.googleapis.com is a protobuf type name, never an address that is called.
  assert.doesNotMatch(read('vendor/mediapipe/vision_bundle.mjs'), /(?<!type\.)googleapis\.com|\/v1\/log/);
});

test('our own code names no other host, and the page may only talk to its own', () => {
  for (const f of ['app.js', 'index.html', 'style.css', ...readdirSync(new URL('../lib', import.meta.url)).map((n) => `lib/${n}`)]) {
    assert.doesNotMatch(read(f), /(https?|wss?):\/\//, f);
  }
  assert.match(read('index.html'), /default-src 'self'.*connect-src 'self'/);
});

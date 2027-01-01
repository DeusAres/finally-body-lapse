import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url), sw = readFileSync(new URL('sw.js', root), 'utf8');

test('every module of the app is in the offline copy, and nothing that is not there', () => {
  const listed = sw.match(/\.\.\.\[(.*?)\]/)[1].match(/\w+/g);
  assert.deepEqual(listed, readdirSync(new URL('lib', root)).map((f) => f.replace('.js', '')).sort());
  for (const f of sw.match(/FILES = \[(.*?)\.\.\./s)[1].match(/'[^']+'/g)) assert.ok(existsSync(new URL(f.slice(1, -1), root)), f);
});

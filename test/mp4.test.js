import test from 'node:test';
import assert from 'node:assert/strict';
import { mux, pack, unpack } from '../lib/mp4.js';

const settings = { seconds: 0.5, font: 'futura' };
const shots = [1, 2, 3].map((n) => ({ id: n, at: n * 1000, reference: n === 1, kg: 70 + n / 10, points: { head: { x: 0.1, y: 0.2, v: 1 } },
  blob: new Blob([new Uint8Array(1000 * n).fill(n)]), ghost: n === 1 ? new Blob(['png']) : null }));
const film = () => mux({ width: 16, height: 16, avcC: new Uint8Array(8), pictures: shots.map(() => ({ data: new Uint8Array(50), ms: 500 })) });

test('photos, kg and settings come back from the video as they went in', async () => {
  const back = await unpack(new Blob([...film(), ...pack({ settings, shots })]));
  assert.deepEqual(back.settings, settings);
  for (const [i, s] of back.shots.entries()) {
    assert.deepEqual(new Uint8Array(await s.blob.arrayBuffer()), new Uint8Array(await shots[i].blob.arrayBuffer()));
    assert.equal(s.kg, shots[i].kg);
    assert.equal('id' in s, false); // another phone's keys must not overwrite anything
  }
  assert.equal(await back.shots[0].ghost.text(), 'png');
  assert.equal(back.shots[1].ghost, null);
});

test('a video without our box, and a file that is no video, are told apart from a broken one', async () => {
  assert.equal(await unpack(new Blob(film())), null);
  assert.equal(await unpack(new Blob([new Uint8Array(100)])), null);
  const whole = new Blob([...film(), ...pack({ settings, shots })]);
  await assert.rejects(unpack(whole.slice(0, whole.size - 10)), /incompleto/);
});

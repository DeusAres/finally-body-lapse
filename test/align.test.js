import test from 'node:test';
import assert from 'node:assert/strict';
import { firstTarget, targetFrom, compare, fit, apply, Trigger } from '../lib/align.js';

const base = { ...firstTarget(9 / 16).points };
base.nose = { ...base.head };
const target = targetFrom(base);
const moved = (f) => Object.fromEntries(Object.entries(base).map(([n, p]) => [n, { ...p, ...f(p, n) }]));

test('the same pose passes, 3% is the limit', () => {
  const h = 0.7; // head to feet in the base figure
  assert.equal(compare(base, target).ok, true);
  assert.equal(compare(moved((p) => ({ x: p.x + 0.029 * h })), target).ok, true);
  assert.equal(compare(moved((p) => ({ x: p.x + 0.031 * h })), target).ok, false);
});

test('the hint names the main cause', () => {
  const zoom = (k) => moved((p) => ({ x: 0.28 + (p.x - 0.28) * k, y: 0.55 + (p.y - 0.55) * k }));
  assert.match(compare(zoom(0.8), target).hint, /vicino/);
  assert.match(compare(zoom(1.2), target).hint, /lontano/);
  assert.match(compare(moved((p) => ({ y: p.y + 0.08 })), target).hint, /basso/);
  assert.match(compare(moved((p, n) => (n === 'lWrist' ? { y: 0.3 } : {})), target).hint, /mano sinistra/);
});

test('left and right are the person\'s own, facing or turned away', () => {
  const at = (p) => ({ x: p.x - 0.08 }); // too far to the left of the picture
  assert.match(compare(moved(at), target).hint, /sinistra/);
  const flip = (pts) => { const o = { ...pts }; for (const n in pts) if (/^l[A-Z]/.test(n)) { o[n] = pts['r' + n.slice(1)]; o['r' + n.slice(1)] = pts[n]; } return o; };
  assert.match(compare(flip(moved(at)), targetFrom(flip(base))).hint, /destra/);
});

test('missing feet are asked for', () => {
  assert.match(compare(moved((p, n) => (/Ankle/.test(n) ? { v: 0 } : {})), target).hint, /piedi/);
});

test('fit undoes scale, rotation and shift', () => {
  const c = 0.9 * Math.cos(0.1), s = 0.9 * Math.sin(0.1);
  const other = moved((p) => ({ x: c * p.x - s * p.y + 0.05, y: s * p.x + c * p.y - 0.02 }));
  const m = fit(other, base, target.keys);
  for (const n of target.keys) { const q = apply(m, other[n]); assert.ok(Math.hypot(q.x - base[n].x, q.y - base[n].y) < 1e-9); }
});

test('the trigger waits, fires once, and needs the person to leave', () => {
  const t = new Trigger(), good = { ok: true, error: 0 }, out = { ok: false, error: Infinity };
  assert.equal(t.update(good, true, target, 0), 0);
  assert.equal(t.update(good, true, target, 500), 0.5);
  assert.equal(t.update(good, false, target, 600), 0); // moved: from the start
  t.update(good, true, target, 700);
  assert.equal(t.update(good, true, target, 1700), 1);
  t.fired();
  assert.equal(t.update(good, true, target, 9000), 0);
  t.update(out, false, target, 9100);
  t.update(good, true, target, 9200);
  assert.equal(t.update(good, true, target, 10200), 1);
});

test('the first photo takes any pose, as long as it is whole and centred', () => {
  const first = firstTarget(9 / 16);
  const lunge = (dx) => moved((p, n) => ({ x: p.x + dx + (n === 'head' ? -0.06 : n === 'feet' ? 0.06 : 0) }));
  assert.equal(compare(lunge(0), first).ok, true);
  assert.equal(compare(lunge(0.1), first).ok, false);
});

test('half length: hips are enough, legs are never asked for', () => {
  const pts = firstTarget(9 / 16, 'half').points;
  assert.ok(pts.lKnee.y > 0.95 && pts.hip.y < 0.8); // the lower edge falls between thighs and knees
  const hidden = Object.fromEntries(Object.entries({ ...pts, nose: pts.head }).map(([n, p]) => [n, /Ankle|Knee|feet/.test(n) ? { x: 9, y: 9, v: 0 } : p]));
  assert.equal(compare(hidden, firstTarget(9 / 16, 'half')).ok, true);
  assert.equal(compare(hidden, targetFrom(hidden, 'half')).ok, true);
  assert.match(compare(hidden, firstTarget(9 / 16)).hint, /piedi/);
  assert.match(compare({ ...hidden, hip: { ...pts.hip, v: 0 } }, targetFrom(hidden, 'half')).hint, /bacino/);
});

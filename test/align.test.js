import test from 'node:test';
import assert from 'node:assert/strict';
import { firstTarget, targetFrom, compare, nobody, fit, apply, invert, cropFor, Trigger } from '../lib/align.js';
import { angles, checkLevel } from '../lib/level.js';

const A = 9 / 16;
const base = { ...firstTarget(A).points };
base.nose = { ...base.head };
const h = base.feet.y - base.head.y;
const target = targetFrom(base);
const moved = (f, from = base) => Object.fromEntries(Object.entries(from).map(([n, p]) => [n, { ...p, ...f(p, n) }]));
const shift = (x, y = 0) => moved((p) => ({ x: p.x + x * h, y: p.y + y * h }));
const zoom = (k) => moved((p) => ({ x: 0.28 + (p.x - 0.28) * k, y: 0.55 + (p.y - 0.55) * k }));

test('framing is loose: near enough passes, and costs the pose nothing', () => {
  for (const p of [base, shift(0.14), shift(0, -0.14), zoom(0.88), zoom(1.14)]) {
    const r = compare(p, target);
    assert.ok(r.ok, r.hint);
    assert.ok(r.error < 1e-9);
  }
  for (const p of [shift(0.16), shift(0, 0.16), zoom(0.85), zoom(1.17)]) assert.equal(compare(p, target).ok, false);
});

test('a different pose does not pass, whatever the framing', () => {
  const r = compare(moved((p, n) => (n === 'lWrist' ? { y: 0.3 } : {})), target);
  assert.equal(r.framed, true);
  assert.match(r.hint, /mano sinistra/);
});

test('the hint names the main cause', () => {
  assert.match(compare(zoom(0.7), target).hint, /vicino/);
  assert.match(compare(zoom(1.3), target).hint, /lontano/);
  assert.match(compare(shift(0, 0.2), target).hint, /Inclina .* basso/);
  assert.match(compare(shift(0, 0.2), target, true).hint, /Abbassa/); // the angle is known to be right: it is the height
});

test('left and right are the person\'s own, facing or turned away', () => {
  const at = shift(-0.2); // too far to the left of the picture
  assert.match(compare(at, target).hint, /sinistra/);
  const flip = (pts) => { const o = { ...pts }; for (const n in pts) if (/^l[A-Z]/.test(n)) { o[n] = pts['r' + n.slice(1)]; o['r' + n.slice(1)] = pts[n]; } return o; };
  assert.match(compare(flip(at), targetFrom(flip(base))).hint, /destra/);
});

test('missing feet are asked for', () => {
  assert.match(compare(moved((p, n) => (/Ankle/.test(n) ? { v: 0 } : {})), target).hint, /piedi/);
});

test('the first photo takes any pose, as long as it is whole and centred', () => {
  const first = firstTarget(A);
  const lunge = (dx) => moved((p, n) => ({ x: p.x + dx + (n === 'head' ? -0.06 : n === 'feet' ? 0.06 : 0) }));
  assert.equal(compare(lunge(0), first).ok, true);
  assert.equal(compare(lunge(0.1), first).ok, false);
});

test('half length: hips are enough, legs are never asked for', () => {
  const pts = firstTarget(A, 'half').points;
  assert.ok(pts.lKnee.y > 0.95 && pts.hip.y < 0.8); // the lower edge falls between thighs and knees
  const hidden = Object.fromEntries(Object.entries({ ...pts, nose: pts.head }).map(([n, p]) => [n, /Ankle|Knee|feet/.test(n) ? { x: 9, y: 9, v: 0 } : p]));
  assert.equal(compare(hidden, firstTarget(A, 'half')).ok, true);
  assert.equal(compare(hidden, targetFrom(hidden, 'half')).ok, true);
  assert.match(compare(hidden, firstTarget(A)).hint, /piedi/);
  assert.match(compare({ ...hidden, hip: { ...pts.hip, v: 0 } }, targetFrom(hidden, 'half')).hint, /bacino/);
});

test('fit undoes scale, rotation and shift; invert undoes fit', () => {
  const c = 0.9 * Math.cos(0.1), s = 0.9 * Math.sin(0.1);
  const other = moved((p) => ({ x: c * p.x - s * p.y + 0.05, y: s * p.x + c * p.y - 0.02 }));
  const m = fit(other, base, target.keys), near = (p, q) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 1e-9);
  for (const n of target.keys) { near(apply(m, other[n]), base[n]); near(apply(invert(m), base[n]), other[n]); }
});

test('the crop centres the person, and every photo fills it', () => {
  for (const frame of ['full', 'half']) {
    const pts = { ...firstTarget(A, frame).points }, to = targetFrom(pts, frame);
    const fits = [[1, 0, 0], [1, 0.05, 0.03], [0.93, -0.03, 0], [1.06, 0, 0]].map(([k, x, y]) =>
      fit(moved((p) => ({ x: A / 2 + (p.x - A / 2) * k + x, y: 0.55 + (p.y - 0.55) * k + y }), pts), pts, to.keys));
    const { x, y, h: size } = cropFor(fits, to, A);
    assert.ok(size < 1 && Math.abs(x + size * A / 2 - A / 2) < 1e-9, `${frame} ${size}`);
    assert.ok(y < pts.head.y && y + size > pts[to.low].y);
    for (const m of fits) for (const c of [[x, y], [x + size * A, y], [x, y + size], [x + size * A, y + size]]) {
      const p = apply(invert(m), { x: c[0], y: c[1] });
      assert.ok(p.x >= 0 && p.x <= A && p.y >= 0 && p.y <= 1);
    }
  }
});

test('the trigger waits, fires once, and needs the person to leave', () => {
  const t = new Trigger(), good = compare(base, target);
  assert.equal(t.update(good, true, target, 0), 0);
  assert.equal(t.update(good, true, target, 500), 0.5);
  assert.equal(t.update(good, false, target, 600), 0); // moved: from the start
  t.update(good, true, target, 700);
  assert.equal(t.update(good, true, target, 1700), 1);
  t.fired();
  assert.equal(t.update(good, true, target, 9000), 0);
  t.update(nobody(), false, target, 9100);
  t.update(good, true, target, 9200);
  assert.equal(t.update(good, true, target, 10200), 1);
});

test('the level reads the same on iOS (opposite sign) and asks for the right move', () => {
  const g = 9.81, rad = (d) => d * Math.PI / 180;
  const back = { x: 0, y: g * Math.cos(rad(20)), z: g * Math.sin(rad(20)) }; // leaning back, the screen looks up
  const ios = { x: 0, y: -back.y, z: -back.z };
  for (const a of [back, ios]) { assert.ok(Math.abs(angles(a).pitch - 20) < 1e-9); assert.match(checkLevel(angles(a)).hint, /Avvicina/); }
  assert.equal(checkLevel({ pitch: 12, roll: 0 }).ok, true);                                // the first photo is lenient
  assert.equal(checkLevel({ pitch: 12, roll: 0 }, { pitch: 10, roll: 0 }).ok, true);
  assert.match(checkLevel({ pitch: 5, roll: 0 }, { pitch: 10, roll: 0 }).hint, /Allontana/); // then the first one's angle counts
  // Turned clockwise, "up" goes towards the screen's left side.
  assert.match(checkLevel(angles({ x: -g * Math.sin(rad(8)), y: g * Math.cos(rad(8)), z: 0 })).hint, /antiorario/);
});

test('a joint seen by a hair in the reference does not block the next photos', () => {
  const faint = (v) => moved((p, n) => (n === 'lElbow' || n === 'lShoulder' ? { v } : {}));
  assert.equal(compare(faint(0.45), targetFrom(faint(0.55))).ok, true);
  assert.equal(compare(moved((p, n) => (n === 'lElbow' ? { v: 0 } : {})), target).ok, true); // out of the picture
});

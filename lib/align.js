// Pure geometry: from the landmarks of a frame to "how far from the target, and what to do about it".
// Units: x and y are both divided by the frame's HEIGHT, so a distance means the same in every direction.
// Joints only, never the outline: a silhouette that has to stay full would hide the very change being tracked.

// MediaPipe Pose landmark indices.
const LM = { nose: 0, lEar: 7, rEar: 8, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };

const VISIBLE = 0.5;    // MediaPipe's own default confidence; not tuned
// How far from the reference a photo may be. Framing is put back by `fit` afterwards, so it is wide; 3% on everything was too hard
// to hit by hand (user, 2027-01-01). `scale` stays the tightest: distance changes perspective, and scaling does not bring that back.
// shift and pose in framed heights (head to `low`), angle in radians. Not tuned on a phone yet.
const LIMITS = { scale: 1.15, shift: 0.15, angle: 5 * Math.PI / 180, pose: 0.05 };
// The first photo is the one all the others are brought to: centred, with room around for them to move. Any pose goes.
const FIRST = { scale: 1.12, shift: 0.06, angle: Infinity, pose: Infinity };
const AWAY = 2; // times the limits: the person has left, not wobbled at the edge. Not tuned.
// Arms swing more than the trunk and weigh less on the comparison between two photos: twice the room. Not tuned.
const SLACK = { lElbow: 2, rElbow: 2, lWrist: 2, rWrist: 2 };
// What is in the picture. `low`: the lowest point asked for, with the head it gives the size. `trunk`: the points that count fully.
// `half` ends just above the knees: with the hips asked for, clothes and thighs stay in, and the legs are never looked at.
export const FRAMES = {
  full: { low: 'feet', trunk: ['head', 'lShoulder', 'rShoulder', 'hip', 'lAnkle', 'rAnkle'] },
  half: { low: 'hip', trunk: ['head', 'lShoulder', 'rShoulder', 'hip'] },
};
const ARMS = ['lElbow', 'rElbow', 'lWrist', 'rWrist'];
const STILL = 0.01;     // a point further than this from its smoothed place is moving (blur). Not tuned.

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: Math.min(a.v, b.v) });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** MediaPipe landmarks (0..1 on each axis) -> named points in height units. */
export function toPoints(landmarks, aspect) {
  const p = {};
  for (const [name, i] of Object.entries(LM)) {
    const { x, y, visibility } = landmarks[i];
    const inside = x >= 0 && x <= 1 && y >= 0 && y <= 1; // the model also guesses joints outside the frame
    p[name] = { x: x * aspect, y, v: inside ? visibility : 0 };
  }
  // Ears, not eyes: they are there from the front, the side and the back.
  p.head = { ...mid(p.lEar, p.rEar), v: Math.max(p.nose.v, p.lEar.v, p.rEar.v) };
  p.hip = mid(p.lHip, p.rHip);
  p.feet = mid(p.lAnkle, p.rAnkle);
  return p;
}

export function smooth(prev, next, k = 0.5) {
  if (!prev) return next;
  const out = {};
  for (const n in next) out[n] = { x: prev[n].x + (next[n].x - prev[n].x) * k, y: prev[n].y + (next[n].y - prev[n].y) * k, v: next[n].v };
  return out;
}

export const isStill = (raw, smoothed, { low, trunk }) => {
  const h = dist(smoothed.head, smoothed[low]);
  return trunk.every((n) => dist(raw[n], smoothed[n]) < STILL * h);
};

/** The first photo has nothing to match: the chosen frame filled, centred, in the pose the person likes. */
export function firstTarget(aspect, frame = 'full') {
  const c = aspect / 2;
  const at = (dx, y) => ({ x: c + dx, y, v: 1 });
  const points = { head: at(0, 0.2), lShoulder: at(0.08, 0.31), rShoulder: at(-0.08, 0.31), lElbow: at(0.12, 0.43), rElbow: at(-0.12, 0.43),
    lWrist: at(0.13, 0.54), rWrist: at(-0.13, 0.54), lHip: at(0.045, 0.54), rHip: at(-0.045, 0.54), lKnee: at(0.055, 0.72), rKnee: at(-0.055, 0.72),
    lAnkle: at(0.06, 0.9), rAnkle: at(-0.06, 0.9), hip: at(0, 0.54), feet: at(0, 0.9) };
  // Where the head and the lowest point go: enough room that the worst photo allowed still has the crown and the toes in;
  // for `half` the lower edge falls just above the knees.
  const [top, bottom] = frame === 'half' ? [0.17, 0.72] : [0.22, 0.87];
  const { low } = FRAMES[frame], y0 = points.head.y, k = (bottom - top) / (points[low].y - y0);
  for (const p of Object.values(points)) { p.x = c + (p.x - c) * k; p.y = top + (p.y - y0) * k; }
  return { ...FRAMES[frame], points, keys: ['head', low], limits: FIRST, holdMs: 3000, first: true };
}

export function targetFrom(points, frame = 'full') {
  // A joint hidden in the reference (the far arm, from the side) is a guess: not asked for again.
  const keys = [...FRAMES[frame].trunk, ...ARMS].filter((n) => points[n].v >= VISIBLE);
  return { ...FRAMES[frame], points, keys, limits: LIMITS, holdMs: 1000, first: false };
}

/** Least-squares scale + rotation + shift that brings `from` onto `to`: x' = a*x - b*y + tx, y' = b*x + a*y + ty. */
export function fit(from, to, keys) {
  const mean = (p) => ({ x: keys.reduce((s, n) => s + p[n].x, 0) / keys.length, y: keys.reduce((s, n) => s + p[n].y, 0) / keys.length });
  const f = mean(from), t = mean(to);
  let dot = 0, cross = 0, norm = 0;
  for (const n of keys) {
    const x = from[n].x - f.x, y = from[n].y - f.y, u = to[n].x - t.x, w = to[n].y - t.y;
    dot += x * u + y * w; cross += x * w - y * u; norm += x * x + y * y;
  }
  const a = dot / norm, b = cross / norm;
  return { a, b, tx: t.x - a * f.x + b * f.y, ty: t.y - b * f.x - a * f.y, scale: Math.hypot(a, b), angle: Math.atan2(b, a), dx: t.x - f.x, dy: t.y - f.y };
}

export const apply = (m, p) => ({ x: m.a * p.x - m.b * p.y + m.tx, y: m.b * p.x + m.a * p.y + m.ty });

export function invert({ a, b, tx, ty }) {
  const d = a * a + b * b, A = a / d, B = -b / d;
  return { a: A, b: B, tx: -(A * tx - B * ty), ty: -(B * tx + A * ty) };
}

/**
 * The part of the reference's frame to show: the person in the middle, and as large as every aligned photo can fill, so no photo
 * shows an empty edge. `fits`: each photo onto the reference. -> { x, y, h } in height units (the width is h * aspect).
 */
export function cropFor(fits, { points, keys, low }, aspect) {
  const back = fits.map(invert), size = dist(points.head, points[low]);
  const cx = (points.head.x + points[low].x) / 2, cy = (points.head.y + points[low].y) / 2;
  // The body that must stay in. The head's point is at the ears and the lowest at the ankles or hips: room for crown, toes, thighs.
  const xs = keys.map((n) => points[n].x), ys = keys.map((n) => points[n].y);
  const top = Math.min(...ys, points.head.y - 0.14 * size), bottom = Math.max(...ys, points[low].y + 0.08 * size);
  const filled = (x, y) => back.every((m) => { const p = apply(m, { x, y }); return p.x >= 0 && p.x <= aspect && p.y >= 0 && p.y <= 1; });
  for (let h = 1; h >= bottom - top; h -= 0.01) {
    const x = cx - h * aspect / 2, x1 = x + h * aspect;
    if (x > Math.min(...xs) || x1 < Math.max(...xs)) break;
    for (let off = 0; off <= 0.3; off += 0.01) for (const s of off ? [off, -off] : [0]) { // as near the middle as it can be
      const y = cy + s - h / 2, y1 = y + h;
      if (y <= top && y1 >= bottom && filled(x, y) && filled(x1, y) && filled(x, y1) && filled(x1, y1)) return { x, y, h };
    }
  }
  return { x: cx - aspect / 2, y: 0, h: 1 }; // nothing fits: better an empty edge than a cut body
}

const NAMES = { head: 'la testa', lShoulder: 'le spalle', rShoulder: 'le spalle', hip: 'il bacino', lAnkle: 'il piede sinistro', rAnkle: 'il piede destro',
  lElbow: 'il braccio sinistro', rElbow: 'il braccio destro', lWrist: 'la mano sinistra', rWrist: 'la mano destra' };

/** Which way the person has to walk to move by dx in the picture: depends on where they face. */
function sideways(p, dx) {
  const width = p.lShoulder.x - p.rShoulder.x;
  const trunk = dist(mid(p.lShoulder, p.rShoulder), p.hip);
  if (Math.abs(width) < trunk * 0.35) { // in profile the shoulders overlap. Not tuned.
    return Math.sign(p.nose.x - p.head.x) === Math.sign(dx) ? 'Un passo avanti' : 'Un passo indietro';
  }
  // Facing the camera, one's left is the right of the (unmirrored) picture.
  return (width > 0) === (dx > 0) ? 'Spostati a sinistra' : 'Spostati a destra';
}

const NOBODY = { ok: false, framed: false, away: true, error: Infinity, offs: [] };
export const nobody = (hint = 'Mettiti davanti alla fotocamera') => ({ ...NOBODY, hint });

/**
 * Compares a frame with the target: first the framing, loosely, then the pose, as it will be once aligned.
 * `error`: worst joint after alignment, in framed heights, arms already divided by their slack.
 * `fit`: what brings this frame onto the target. `hint`: the one thing to do next.
 * `levelled`: the phone's angle is known to be right, so what is off in height is its height, not its tilt.
 */
export function compare(points, target, levelled = false) {
  const { keys, limits, low } = target;
  if (points.head.v < VISIBLE) return nobody();
  if (points.hip.v < VISIBLE) return nobody('Allontanati, non vedo il bacino');
  if (low === 'feet' && Math.max(points.lAnkle.v, points.rAnkle.v) < VISIBLE) return nobody('Allontanati, non vedo i piedi');

  if (target.first) { // a lunge or a hip shift is the pose they chose, not a crooked phone: only height and centre count
    const x = (points.head.x + points[low].x) / 2;
    points = { ...points, head: { ...points.head, x }, [low]: { ...points[low], x } };
  }
  const h = dist(target.points.head, target.points[low]);
  const m = fit(points, target.points, keys);
  const offs = keys.map((n) => ({ n, e: dist(apply(m, points[n]), target.points[n]) / h / (SLACK[n] ?? 1) }));
  const worst = offs.reduce((a, b) => (b.e > a.e ? b : a));
  // Each one against its own limit, so they can be compared: above 1 it is too much.
  const framing = [
    [Math.abs(Math.log(m.scale)) / Math.log(limits.scale), m.scale > 1 ? 'Più vicino alla fotocamera' : 'Più lontano dalla fotocamera'],
    [Math.abs(m.dx) / h / limits.shift, sideways(points, m.dx)],
    [Math.abs(m.dy) / h / limits.shift, levelled ? (m.dy < 0 ? 'Abbassa il telefono' : 'Alza il telefono')
      : m.dy < 0 ? 'Inclina il telefono verso il basso' : "Inclina il telefono verso l'alto"],
    [Math.abs(m.angle) / limits.angle, levelled ? 'Stai più dritto' : 'Raddrizza il telefono'],
  ].sort((a, b) => b[0] - a[0])[0];
  const result = { ok: false, framed: framing[0] <= 1, away: framing[0] > AWAY, error: worst.e, offs, fit: m };
  if (!result.framed) return { ...result, hint: framing[1] };
  if (worst.e > limits.pose) return { ...result, hint: `Sistema ${NAMES[worst.n] ?? 'la posa'}` };
  // Half the confidence asked of the reference, and never the arms: one at the edge of the picture, in by a hair the first time,
  // would block every photo after. Where the model puts them has already been compared.
  const unseen = keys.find((n) => n !== 'feet' && !ARMS.includes(n) && points[n].v < VISIBLE / 2);
  if (unseen) return { ...result, hint: `Non vedo ${NAMES[unseen]}` };
  return { ...result, ok: true, hint: 'Fermo così' };
}

/** Fires once the pose is right AND still for the target's time; then waits until the person has left it. */
export class Trigger {
  constructor() { this.since = null; this.armed = true; }
  rearm() { this.since = null; this.armed = true; }
  fired() { this.since = null; this.armed = false; }
  /** -> 0..1, how much of the wait is done; 1 = shoot. */
  update(result, still, target, now) {
    if (!this.armed) {
      if (result.away) this.rearm();
      return 0;
    }
    if (!result.ok || !still) { this.since = null; return 0; }
    this.since ??= now;
    return Math.min(1, (now - this.since) / target.holdMs);
  }
}

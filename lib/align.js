// Pure geometry: from the landmarks of a frame to "how far from the target, and what to do about it".
// Units: x and y are both divided by the frame's HEIGHT, so a distance means the same in every direction.
// Joints only, never the outline: a silhouette that has to stay full would hide the very change being tracked.

// MediaPipe Pose landmark indices.
const LM = { nose: 0, lEar: 7, rEar: 8, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28 };

const VISIBLE = 0.5;    // MediaPipe's own default confidence; not tuned
const TOLERANCE = 0.03; // of the framed height, head to feet or head to hips: the prototype's pass mark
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
  if (frame === 'half') { // the same figure, closer: head at 0.15, hips at 0.72, so the lower edge falls just above the knees
    const k = (0.72 - 0.15) / (points.hip.y - points.head.y), top = points.head.y;
    for (const p of Object.values(points)) { p.x = c + (p.x - c) * k; p.y = 0.15 + (p.y - top) * k; }
  }
  // Loose on purpose: this frame only has to be a good one, the next ones have to equal it.
  return { ...FRAMES[frame], points, keys: ['head', FRAMES[frame].low], tolerance: 0.07, holdMs: 3000, first: true };
}

export function targetFrom(points, frame = 'full') {
  // A joint hidden in the reference (the far arm, from the side) is a guess: not asked for again.
  const keys = [...FRAMES[frame].trunk, ...ARMS].filter((n) => points[n].v >= VISIBLE);
  return { ...FRAMES[frame], points, keys, tolerance: TOLERANCE, holdMs: 1000, first: false };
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

/**
 * Compares a frame with the target.
 * `error`: worst point, in framed heights (head to `low`), arms already divided by their slack; ok when <= tolerance.
 * `hint`: the one thing to do next, the one that weighs most.
 */
export function compare(points, target) {
  const { keys, tolerance, low } = target;
  if (points.head.v < VISIBLE) return { ok: false, error: Infinity, hint: 'Mettiti davanti alla fotocamera' };
  if (points.hip.v < VISIBLE) return { ok: false, error: Infinity, hint: 'Allontanati, non vedo il bacino' };
  if (low === 'feet' && Math.max(points.lAnkle.v, points.rAnkle.v) < VISIBLE) return { ok: false, error: Infinity, hint: 'Allontanati, non vedo i piedi' };

  if (target.first) { // a lunge or a hip shift is the pose they chose, not a crooked phone: only height and centre count
    const x = (points.head.x + points[low].x) / 2;
    points = { ...points, head: { ...points.head, x }, [low]: { ...points[low], x } };
  }
  const h = dist(target.points.head, target.points[low]);
  const offs = keys.map((n) => ({ n, e: dist(points[n], target.points[n]) / h / (SLACK[n] ?? 1) }));
  const error = Math.max(...offs.map((o) => o.e));
  if (error <= tolerance) {
    const unseen = keys.find((n) => n !== 'feet' && points[n].v < VISIBLE);
    if (unseen) return { ok: false, error, offs, hint: `Non vedo ${NAMES[unseen]}` };
    return { ok: true, error, offs, hint: 'Fermo così' };
  }

  // Each cause weighed by how far it puts the points, so they can be compared with each other.
  const m = fit(points, target.points, keys);
  const left = keys.map((n) => ({ n, e: dist(apply(m, points[n]), target.points[n]) / h / (SLACK[n] ?? 1) })).sort((a, b) => b.e - a.e)[0];
  const causes = [
    [Math.abs(m.scale - 1) / 2, m.scale > 1 ? 'Più vicino alla fotocamera' : 'Più lontano dalla fotocamera'],
    [Math.abs(m.dx) / h, sideways(points, m.dx)],
    [Math.abs(m.dy) / h, m.dy < 0 ? 'Inclina il telefono verso il basso' : "Inclina il telefono verso l'alto"],
    [Math.abs(m.angle) / 2, 'Raddrizza il telefono'],
    [left.e, `Sistema ${NAMES[left.n] ?? 'la posa'}`],
  ].sort((a, b) => b[0] - a[0]);
  return { ok: false, error, offs, hint: causes[0][1] };
}

/** Fires once the pose is right AND still for the target's time; then waits until the person has left it. */
export class Trigger {
  constructor() { this.since = null; this.armed = true; }
  rearm() { this.since = null; this.armed = true; }
  fired() { this.since = null; this.armed = false; }
  /** -> 0..1, how much of the wait is done; 1 = shoot. */
  update(result, still, target, now) {
    if (!this.armed) {
      if (result.error > target.tolerance * 3) this.rearm(); // clearly out, not a wobble at the edge. Not tuned.
      return 0;
    }
    if (!result.ok || !still) { this.since = null; return 0; }
    this.since ??= now;
    return Math.min(1, (now - this.since) / target.holdMs);
  }
}

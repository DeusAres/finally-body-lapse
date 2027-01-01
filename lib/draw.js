import { apply, invert } from './align.js';

// The guide over the camera. Drawn in frame pixels, unmirrored: the page flips video and guide together.

const LIMBS = [['lShoulder', 'rShoulder'], ['lShoulder', 'lElbow'], ['lElbow', 'lWrist'], ['rShoulder', 'rElbow'], ['rElbow', 'rWrist'],
  ['lShoulder', 'lHip'], ['rShoulder', 'rHip'], ['lHip', 'rHip'], ['lHip', 'lKnee'], ['lKnee', 'lAnkle'], ['rHip', 'rKnee'], ['rKnee', 'rAnkle']];

/** A plain figure around the joints: the guide while there is no outline of the person yet. */
function figure(ctx, p, H) {
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = H * 0.05;
  ctx.beginPath();
  for (const [a, b] of LIMBS) { ctx.moveTo(p[a].x * H, p[a].y * H); ctx.lineTo(p[b].x * H, p[b].y * H); }
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.lShoulder.x * H, p.lShoulder.y * H);
  for (const n of ['lHip', 'rHip', 'rShoulder']) ctx.lineTo(p[n].x * H, p[n].y * H);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.head.x * H, p.head.y * H, H * 0.04, H * 0.055, 0, 0, 7);
  ctx.fill();
}

export function drawGuide(ctx, { target, ghost, points, result, progress }) {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  // Until the framing is good the guide stays put, to walk into; then it goes onto the person, and what is left to see is the pose.
  const onto = result.framed && !target.first ? invert(result.fit) : null;
  if (onto) ctx.transform(onto.a, onto.b, -onto.b, onto.a, onto.tx * H, onto.ty * H);
  ctx.globalAlpha = ghost ? 0.75 : 0.35;
  if (ghost) ctx.drawImage(ghost, 0, 0, W, H); else figure(ctx, target.points, H);
  ctx.restore();
  if (!points) return;

  ctx.lineCap = 'round';
  for (const { n, e } of result.offs) {
    const good = e <= target.limits.pose, p = points[n], t = onto && apply(onto, target.points[n]);
    ctx.strokeStyle = ctx.fillStyle = !result.framed ? '#ffffff' : good ? '#3ddc84' : '#ff5a4d';
    if (!good && t) { ctx.lineWidth = H * 0.005; ctx.beginPath(); ctx.moveTo(p.x * H, p.y * H); ctx.lineTo(t.x * H, t.y * H); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(p.x * H, p.y * H, H * 0.009, 0, 7); ctx.fill();
  }
  if (progress > 0) { // the wait, as a frame closing around the picture
    const w = H * 0.012;
    ctx.strokeStyle = '#3ddc84'; ctx.lineWidth = w;
    ctx.setLineDash([2 * (W + H) * progress, 2 * (W + H)]);
    ctx.strokeRect(w / 2, w / 2, W - w, H - w);
    ctx.setLineDash([]);
  }
}

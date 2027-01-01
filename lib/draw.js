import { apply, invert } from './align.js';
import { figure } from './figure.js';

// The guide over the camera. Drawn in frame pixels, unmirrored: the page flips video and guide together.

const GOOD = '#ffd21f', WRONG = '#ff4b33', NEUTRAL = '#ffffff';

/** The plain figure on a canvas of its own, to be laid down in one go: drawn see-through, its parts would show where they overlap. */
let plain;
function plainFigure(target, W, H) {
  if (plain?.target !== target || plain.canvas.height !== H) {
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    figure(canvas.getContext('2d'), target.points, H, '#fff');
    plain = { target, canvas };
  }
  return plain.canvas;
}

export function drawGuide(ctx, { target, ghost, points, result, progress }) {
  const { width: W, height: H } = ctx.canvas;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  // Until the framing is good the guide stays put, to walk into; then it goes onto the person, and what is left to see is the pose.
  const onto = result.framed && !target.first ? invert(result.fit) : null;
  if (onto) ctx.transform(onto.a, onto.b, -onto.b, onto.a, onto.tx * H, onto.ty * H);
  ctx.globalAlpha = ghost ? 0.75 : 0.35;
  ctx.drawImage(ghost ?? plainFigure(target, W, H), 0, 0, W, H);
  ctx.restore();
  if (!points) return;

  ctx.lineCap = 'round';
  for (const { n, e } of result.offs) {
    const good = e <= target.limits.pose, p = points[n], t = onto && apply(onto, target.points[n]);
    ctx.strokeStyle = ctx.fillStyle = !result.framed ? NEUTRAL : good ? GOOD : WRONG;
    if (!good && t) { ctx.lineWidth = H * 0.005; ctx.beginPath(); ctx.moveTo(p.x * H, p.y * H); ctx.lineTo(t.x * H, t.y * H); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(p.x * H, p.y * H, H * 0.011, 0, 7); ctx.fill();
  }
  if (progress > 0) { // the wait, as a frame closing around the picture
    const w = H * 0.016;
    ctx.strokeStyle = GOOD; ctx.lineWidth = w;
    ctx.setLineDash([2 * (W + H) * progress, 2 * (W + H)]);
    ctx.strokeRect(w / 2, w / 2, W - w, H - w);
    ctx.setLineDash([]);
  }
}

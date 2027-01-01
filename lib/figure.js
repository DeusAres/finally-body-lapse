// The standing figure: the guide before there is a first photo, and the emblem of the home page and of the icon.

/** A solid person around the joints, in the colour given. p: named points; H: pixels for one height unit. */
export function figure(ctx, p, H, colour) {
  const size = (p.hip.y - p.head.y) * H; // head to hips: everything else is a part of it
  const at = (n) => [p[n].x * H, p[n].y * H];
  const limb = (width, ...names) => {
    ctx.lineWidth = size * width;
    ctx.beginPath();
    names.forEach((n, i) => (i ? ctx.lineTo(...at(n)) : ctx.moveTo(...at(n))));
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = colour;
  for (const s of 'lr') { limb(0.15, `${s}Shoulder`, `${s}Elbow`, `${s}Wrist`); limb(0.2, `${s}Hip`, `${s}Knee`, `${s}Ankle`); }
  ctx.lineWidth = size * 0.17;
  ctx.beginPath();
  for (const n of ['lShoulder', 'lHip', 'rHip', 'rShoulder']) ctx.lineTo(...at(n));
  ctx.closePath(); ctx.stroke(); ctx.fill();
  const [x, y] = at('head');
  const top = y + size * 0.1, [l, low] = at('lShoulder'), [r] = at('rShoulder'); // neck, sloping into the shoulders
  ctx.beginPath(); ctx.moveTo(x - size * 0.07, top); ctx.lineTo(x + size * 0.07, top); ctx.lineTo(x + size * 0.085, top + size * 0.08);
  ctx.lineTo(Math.max(l, r), low - size * 0.08); ctx.lineTo(Math.max(l, r), low); ctx.lineTo(Math.min(l, r), low); ctx.lineTo(Math.min(l, r), low - size * 0.08); ctx.lineTo(x - size * 0.085, top + size * 0.08); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x, y - size * 0.02, size * 0.125, size * 0.165, 0, 0, 7); ctx.fill();
}

/** The person's own outline, filled: no face, no skin, so the home page can be opened in front of anyone. */
export function shadow(ghost, colour) {
  const c = Object.assign(document.createElement('canvas'), { width: ghost.width, height: ghost.height }), ctx = c.getContext('2d');
  ctx.drawImage(ghost, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (!d[i]) continue;
    d[i] = 255;
    const n = (i - 3) / 4, x = n % c.width, y = Math.floor(n / c.width);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x1 < x0) return null;
  ctx.putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, c.width, c.height);
  const out = Object.assign(document.createElement('canvas'), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
  out.getContext('2d').drawImage(c, -x0, -y0);
  return out;
}

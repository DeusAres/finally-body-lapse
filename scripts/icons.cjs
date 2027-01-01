// Draws icons/ from the app's own figure. `node scripts/icons.cjs` with `npm start` running; needs Playwright.
const { chromium } = require('playwright'), { writeFileSync } = require('node:fs');
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.goto('http://localhost:8000/');
  for (const size of [180, 192, 512]) {
    const url = await page.evaluate(async (S) => {
      const { figure } = await import('./lib/figure.js'), { firstTarget } = await import('./lib/align.js');
      const c = Object.assign(document.createElement('canvas'), { width: S, height: S }), ctx = c.getContext('2d');
      ctx.fillStyle = '#ffd21f'; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#14120d';
      for (let i = 1; i < 20; i++) ctx.fillRect(0, i * S / 20 - S / 160, S * (i % 5 ? 0.09 : 0.17), S / 80);
      const H = S * 1.45, { points } = firstTarget(0.6, 'half'); // head to hips: the legs run off the lower edge
      ctx.translate(S * 0.57 - 0.3 * H, S * 0.27 - points.head.y * H);
      figure(ctx, points, H, '#14120d');
      return c.toDataURL('image/png');
    }, size);
    writeFileSync(`${__dirname}/../icons/icon-${size}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  await browser.close();
})();

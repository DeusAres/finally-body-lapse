// The pose model. Everything is served from vendor/: no frame and no request leaves the phone (see also the CSP in index.html).
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const at = (path) => new URL(`../vendor/mediapipe/${path}`, import.meta.url).href;
let files;

async function create(delegate, extra) {
  files ??= FilesetResolver.forVisionTasks(at('wasm'));
  return PoseLandmarker.createFromOptions(await files, { baseOptions: { modelAssetPath: at('pose_landmarker_full.task'), delegate }, numPoses: 1, ...extra });
}

/** GPU first, CPU if it will not start. `#cpu` in the address forces the CPU, to compare the two on a real phone. */
export async function loadPose() {
  const forced = location.hash === '#cpu';
  for (const delegate of forced ? ['CPU'] : ['GPU', 'CPU']) {
    try {
      const model = await create(delegate, { runningMode: 'VIDEO' });
      return { delegate, detect: (source, now) => model.detectForVideo(source, now).landmarks[0] ?? null };
    } catch (e) {
      if (delegate === 'CPU') throw e;
      console.warn('GPU pose model failed, using the CPU', e);
    }
  }
}

/** The person's outline in a still picture, as a transparent canvas; null if there is none. Slow: only for the reference. */
export async function outline(source) {
  const model = await create('CPU', { runningMode: 'IMAGE', outputSegmentationMasks: true });
  try {
    const result = model.detect(source);
    const mask = result.segmentationMasks?.[0];
    if (!mask) return null;
    const drawn = trace(mask.getAsFloat32Array(), mask.width, mask.height);
    result.close?.();
    return drawn;
  } finally { model.close(); }
}

function trace(mask, mw, mh) {
  const h = 640, w = Math.round(h * mw / mh); // enough for a guide line, and small to store
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[Math.floor(y * mh / h) * mw + Math.floor(x * mw / w)] > 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 2, y) || !inside(x + 2, y) || !inside(x, y - 2) || !inside(x, y + 2);
    img.data.set([255, 255, 255, edge ? 255 : 40], (y * w + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

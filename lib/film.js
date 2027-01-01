// The film: how a photo becomes a picture of it (the same drawing for the screen and for the file), and the encoding.
import { fit, cropFor, targetFrom } from './align.js';
import { mux, pack, unpack } from './mp4.js';

/** The app's own, and fonts the iPhone has: none comes from another site. The second names are for the other systems. */
export const FONTS = {
  metro: ['Metro', '"Barlow Condensed", "Arial Narrow", sans-serif'],
  sistema: ['Sistema', 'system-ui, sans-serif'],
  arrotondato: ['Arrotondato', 'ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif'],
  stretto: ['Stretto', '"Avenir Next Condensed", "Arial Narrow", sans-serif'],
  futura: ['Futura', 'Futura, "Century Gothic", sans-serif'],
  grazie: ['Con grazie', 'Georgia, serif'],
  macchina: ['Macchina', '"American Typewriter", "Courier New", monospace'],
  cifre: ['Codice', 'ui-monospace, Menlo, monospace'],
};
export const PLACES = { 'top-left': 'In alto a sinistra', 'top-center': 'In alto al centro', 'top-right': 'In alto a destra',
  'bottom-left': 'In basso a sinistra', 'bottom-center': 'In basso al centro', 'bottom-right': 'In basso a destra' };
export const SIZES = { s: ['Piccolo', 0.035], m: ['Medio', 0.05], l: ['Grande', 0.07] }; // of the picture's short side
export const DEFAULTS = { seconds: 0.5, font: 'sistema', size: 'm', date: true, time: true, kg: true, datePlace: 'bottom-left', kgPlace: 'bottom-right', aligned: true };
export const SECONDS = { min: 0.05, max: 20 };

/** A canvas does not wait for a web font: to be awaited before drawing. */
export const fontReady = () => document.fonts.load('600 40px "Barlow Condensed"').catch(() => {});

export const kgText = (kg) => kg.toLocaleString('it-IT', { maximumFractionDigits: 1 });

/** What is written on a photo: [[place, text]]. */
export function labels(shot, s) {
  const at = new Date(shot.at), when = [];
  if (s.date) when.push(at.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }));
  if (s.time) when.push(at.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }));
  const out = [];
  if (when.length) out.push([s.datePlace, when.join(' · ')]);
  if (s.kg && shot.kg) out.push([s.kgPlace, `${kgText(shot.kg)} kg`]);
  return out;
}

function write(ctx, shot, s) {
  const { width: W, height: H } = ctx.canvas, unit = Math.min(W, H), px = unit * (SIZES[s.size] ?? SIZES.m)[1], edge = unit * 0.05;
  ctx.font = `600 ${px}px ${(FONTS[s.font] ?? FONTS.sistema)[1]}`;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#000c'; ctx.shadowBlur = px * 0.35; // readable on a white wall too
  const lines = {};
  for (const [place, text] of labels(shot, s)) (lines[place] ??= []).push(text);
  for (const [place, texts] of Object.entries(lines)) {
    const [v, h] = place.split('-');
    ctx.textAlign = h; ctx.textBaseline = v === 'top' ? 'top' : 'alphabetic';
    const x = h === 'left' ? edge : h === 'right' ? W - edge : W / 2;
    texts.forEach((t, i) => ctx.fillText(t, x, v === 'top' ? edge + i * px * 1.3 : H - edge - (texts.length - 1 - i) * px * 1.3, W - 2 * edge));
  }
  ctx.shadowColor = 'transparent';
}

/** Where every photo goes; to be made again when the photos change. */
export function plan(shots) {
  const ref = shots.find((s) => s.reference) ?? shots[0];
  const to = targetFrom(ref.points, ref.frame), fits = new Map(shots.map((s) => [s, fit(s.points, ref.points, to.keys)]));
  return { aspect: ref.aspect, fits, crop: cropFor([...fits.values()], to, ref.aspect) };
}

/** `text` off: for the small ones of the strip. */
export function draw(ctx, img, shot, { fits, crop }, settings, text = true) {
  const { width: W, height: H } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (settings.aligned) {
    const m = fits.get(shot), z = 1 / crop.h;
    ctx.setTransform(z, 0, 0, z, -crop.x * z * H, -crop.y * z * H);
    ctx.transform(m.a, m.b, -m.b, m.a, m.tx * H, m.ty * H);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, W, H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (text) write(ctx, shot, settings);
}

export const secondsOf = (shot, settings) => shot.seconds ?? settings.seconds;

/** Size of the film: the reference photo's, even on both sides, within what H.264 level 4.0 takes (8192 blocks of 16x16). */
function sizeFor(w, h) {
  const k = Math.min(1, Math.sqrt((1920 * 1080) / (w * h)));
  return [w, h].map((v) => 2 * Math.round(v * k / 2));
}

/** -> Blob of the whole file. progress(0..1). */
export async function make(shots, settings, progress = () => {}) {
  if (!window.VideoEncoder) throw new Error('questo browser non sa creare video: serve iOS 16.4 o più recente');
  const ref = await createImageBitmap((shots.find((s) => s.reference) ?? shots[0]).blob);
  const [width, height] = sizeFor(ref.width, ref.height);
  ref.close();
  // A budget for each picture (6 Mbit, ~750 KB at most), not for each second: photos on screen longer do not need more.
  const mean = shots.reduce((s, x) => s + secondsOf(x, settings), 0) / shots.length;
  const common = { width, height, bitrate: Math.min(24e6, 6e6 / mean), framerate: Math.max(1, Math.round(1 / mean)), avc: { format: 'avc' } };
  let config;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) { // High, Main, Baseline
    if ((await VideoEncoder.isConfigSupported({ ...common, codec })).supported) { config = { ...common, codec }; break; }
  }
  if (!config) throw new Error('H.264 non disponibile');

  await fontReady();
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
  const p = plan(shots), pictures = [];
  let avcC, colour, failed;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (chunk.type !== 'key') failed ??= new Error('fotogramma non autonomo');
      if (meta?.decoderConfig?.description) {
        const d = meta.decoderConfig.description;
        avcC = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0));
        colour = meta.decoderConfig.colorSpace;
      }
      pictures.push({ data, ms: Math.round(secondsOf(shots[pictures.length], settings) * 1000) });
    },
    error(e) { failed ??= e; },
  });
  try {
    encoder.configure(config);
    let at = 0;
    for (const [i, shot] of shots.entries()) {
      const img = await createImageBitmap(shot.blob);
      draw(ctx, img, shot, p, settings);
      img.close();
      const duration = Math.round(secondsOf(shot, settings) * 1e6);
      const frame = new VideoFrame(ctx.canvas, { timestamp: at, duration });
      encoder.encode(frame, { keyFrame: true });
      frame.close();
      at += duration;
      while (encoder.encodeQueueSize > 2 && !failed) await new Promise((ok) => setTimeout(ok, 5));
      if (failed) throw failed;
      progress((i + 1) / shots.length);
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  if (pictures.length !== shots.length || !avcC) throw new Error('il video è incompleto');

  const file = new Blob([...mux({ width, height, avcC, colour, pictures }), ...pack({ settings, shots })], { type: 'video/mp4' });
  // It may become the only copy of the photos: read it back before handing it over.
  const back = await unpack(file);
  if (back?.shots.length !== shots.length || back.shots.some((s, i) => s.blob.size !== shots[i].blob.size)) throw new Error('il controllo del file non torna');
  return file;
}

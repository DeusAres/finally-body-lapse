import { toPoints, smooth, isStill, firstTarget, targetFrom, compare, nobody, fit, cropFor, Trigger } from './lib/align.js';
import { loadPose, outline } from './lib/pose.js';
import { drawGuide } from './lib/draw.js';
import { allShots, addShot, clearShots } from './lib/store.js';
import { startLevel, tilt, checkLevel } from './lib/level.js';
import { unlockSound, say, hint, tone } from './lib/voice.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), guide = $('guide').getContext('2d');
const trigger = new Trigger();
let pose, stream, facing = 'user', frame = 'full', shots = [], target, ghost = null;
let smoothed = null, lastTime = -1, busy = false, running = false, fps = 0, lastRun = 0, levelled = false;

const reference = () => shots.find((s) => s.reference);
const aspect = () => video.videoWidth / video.videoHeight;

function status(text) { $('hint').textContent = text; }
function fail(text, e) { console.error(e); running = false; $('start').hidden = false; $('message').textContent = `${text} (${e?.message ?? e})`; }

async function openCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  // Portrait phones turn the pair around by themselves: 1080x1920.
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  video.srcObject = stream;
  await video.play();
  $('stage').classList.toggle('mirror', facing === 'user');
}

async function aim() {
  const ref = reference();
  ghost = ref?.ghost ? await createImageBitmap(ref.ghost) : null;
  target = ref ? targetFrom(ref.points, ref.frame) : null; // null: the first frame sets it, it needs the camera's aspect
  smoothed = null;
  trigger.rearm();
  $('flip').hidden = $('frames').hidden = !!ref; // another lens is another perspective: the reference's camera and frame stay
  $('count').textContent = shots.length;
  $('review').disabled = !shots.length;
}

async function start() {
  unlockSound();
  $('start').disabled = true;
  try {
    await startLevel(); // first of all: iOS wants the tap still fresh
    $('message').textContent = 'Apro la fotocamera…';
    facing = reference()?.facing ?? facing;
    await openCamera(); // before the model: a refusal should not cost a download
    $('message').textContent = 'Carico il modello (23 MB la prima volta)…';
    pose ??= await loadPose();
    await aim();
    $('welcome').hidden = true;
    navigator.wakeLock?.request('screen').catch(() => {});
    running = true;
    requestAnimationFrame(tick);
  } catch (e) {
    fail(e?.name === 'NotAllowedError' ? 'Serve il permesso della fotocamera. Se sei nell\'app Claude, apri la pagina in Safari' : 'Non parte', e);
  } finally { $('start').disabled = false; }
}

function tick() {
  if (!running) return;
  requestAnimationFrame(tick);
  if (busy || !$('player').hidden || video.readyState < 2 || video.currentTime === lastTime) return;
  lastTime = video.currentTime;
  const now = performance.now();
  fps += (1000 / (now - lastRun) - fps) * 0.1; lastRun = now;

  if (guide.canvas.width !== video.videoWidth || guide.canvas.height !== video.videoHeight) {
    guide.canvas.width = video.videoWidth; guide.canvas.height = video.videoHeight;
    if (!reference()) target = null;
  }
  const ref = reference();
  if (ref && Math.abs(ref.aspect - aspect()) > 0.01) { status('Gira il telefono come nella prima foto'); return; }
  target ??= firstTarget(aspect(), frame);

  const angle = tilt();
  const level = angle && checkLevel(angle, ref?.tilt);
  $('level').hidden = !level || level.ok;
  if (level && !level.ok) {
    levelled = false;
    trigger.since = null;
    status(level.hint);
    $('meter').textContent = `inclinazione ${level.pitch.toFixed(0)}° · rotazione ${level.roll.toFixed(0)}°`;
    $('bubble').style.transform = `translate(${clampBubble(level.roll)}px, ${clampBubble(level.pitch)}px)`;
    guide.clearRect(0, 0, guide.canvas.width, guide.canvas.height);
    hint(level.hint);
    return;
  }
  if (level && !levelled) { levelled = true; tone(880); say('Angolo giusto. Lascia il telefono così e mettiti in posa'); }

  const found = pose.detect(video, now);
  const raw = found && toPoints(found, aspect());
  smoothed = raw && smooth(smoothed, raw);
  const result = raw ? compare(smoothed, target, !!level) : nobody();
  const waiting = trigger.since !== null;
  const progress = trigger.update(result, raw && isStill(raw, smoothed, target), target, now);
  const text = trigger.armed ? result.hint : 'Fatta. Esci e rientra per la prossima';

  status(text);
  $('meter').textContent = `${result.framed && !target.first ? 'posa ' + (result.error * 100).toFixed(1) + '%' : '–'} · ${fps.toFixed(0)} fps ${pose.delegate}`;
  drawGuide(guide, { target, ghost, points: smoothed, result, progress });
  if (trigger.armed) { if (!waiting && progress === 0 && trigger.since !== null) tone(660); hint(text); }
  if (progress === 1) shoot();
}

/** The level's dot: 4 px a degree, kept inside the 120 px circle. */
const clampBubble = (deg) => Math.max(-50, Math.min(50, deg * 4));

async function shoot() {
  busy = true;
  const ref = reference();
  try {
    const photo = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
    photo.getContext('2d').drawImage(video, 0, 0);
    // The frame that is kept is measured itself: the live points are smoothed and one frame older.
    const found = pose.detect(photo, performance.now());
    const points = found && toPoints(found, aspect());
    const result = points && compare(points, target);
    if (!result?.ok) { trigger.rearm(); return; }

    tone(1320, 0.25);
    $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on');
    const blob = await new Promise((ok) => photo.toBlob(ok, 'image/jpeg', 0.92));
    const shot = { at: Date.now(), reference: target.first, blob, ghost: null, points, error: target.first ? 0 : result.error, aspect: aspect(), facing, frame: ref?.frame ?? frame, tilt: tilt() };
    if (target.first) {
      status('Preparo la sagoma…');
      // Without an outline the guide falls back to the plain figure: the photo is worth keeping anyway.
      const drawn = await outline(photo).catch((e) => { console.warn('no outline', e); return null; });
      shot.ghost = drawn && await new Promise((ok) => drawn.toBlob(ok, 'image/png'));
    }
    shot.id = await addShot(shot);
    shots.push(shot);
    if (shot.reference) await aim();
    $('count').textContent = shots.length;
    $('review').disabled = false;
    trigger.fired();
    say(shot.reference ? 'Fatta. Questa è la foto di riferimento' : `Foto ${shots.length}`);
  } catch (e) {
    trigger.fired();
    status('Foto non salvata');
    say('Foto non salvata');
    console.error(e);
  } finally { busy = false; }
}

// --- Review: the shots one after the other, brought onto the reference by scale, rotation and shift, the person in the middle.

let playing = 0;
async function review() {
  const mine = ++playing;
  $('player').hidden = false;
  const ctx = $('film').getContext('2d');
  const ref = reference(), errors = shots.filter((s) => !s.reference).map((s) => s.error * 100);
  $('stats').textContent = errors.length ? `${errors.length} foto · posa: scarto peggiore ${Math.max(...errors).toFixed(1)}% · medio ${(errors.reduce((a, b) => a + b) / errors.length).toFixed(1)}%`
    : 'Solo la foto di riferimento, per ora';
  const H = 960, W = Math.round(H * ref.aspect); // screen size; the kept photos stay full size
  ctx.canvas.width = W; ctx.canvas.height = H;
  const to = targetFrom(ref.points, ref.frame);
  const fits = shots.map((s) => fit(s.points, ref.points, to.keys)), crop = cropFor(fits, to, ref.aspect);
  for (let i = 0; mine === playing; i = (i + 1) % shots.length) {
    const s = shots[i];
    const img = await createImageBitmap(s.blob);
    if (mine !== playing) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if ($('aligned').checked) {
      const m = fits[i], z = 1 / crop.h;
      ctx.setTransform(z, 0, 0, z, -crop.x * z * H, -crop.y * z * H);
      ctx.transform(m.a, m.b, -m.b, m.a, m.tx * H, m.ty * H);
    }
    ctx.drawImage(img, 0, 0, W, H);
    img.close();
    $('caption').textContent = `${i + 1}/${shots.length} · ${new Date(s.at).toLocaleDateString('it-IT')}${s.reference ? ' · riferimento' : ` · ${(s.error * 100).toFixed(1)}%`}`;
    await new Promise((ok) => setTimeout(ok, 500));
  }
}
function closeReview() { playing++; $('player').hidden = true; }

function unsure() { clearTimeout(sure); sure = 0; $('reset').textContent = 'Elimina tutto'; }

$('start').onclick = start;
$('flip').onclick = async () => {
  facing = facing === 'user' ? 'environment' : 'user';
  try { await openCamera(); await aim(); } catch (e) { fail('Fotocamera non disponibile', e); $('welcome').hidden = false; }
};
for (const b of $('frames').children) b.onclick = () => {
  frame = b.value;
  for (const o of $('frames').children) o.setAttribute('aria-pressed', o === b);
  target = null; // the next frame sets it
  trigger.rearm();
};
$('review').onclick = review;
$('close').onclick = closeReview;
// Two taps rather than confirm(), which is blocked where the page runs in a frame (claude.ai).
let sure = 0;
$('reset').onclick = async () => {
  if (!sure) {
    $('reset').textContent = `Elimina ${shots.length} foto, sicuro?`;
    sure = setTimeout(unsure, 4000);
    return;
  }
  unsure();
  await clearShots();
  shots = [];
  closeReview();
  await aim();
};
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !running) return;
  navigator.wakeLock?.request('screen').catch(() => {}); // the lock is lost with the page
  try { if (stream.getVideoTracks()[0].readyState === 'ended') await openCamera(); else await video.play(); }
  catch (e) { fail('La fotocamera si è fermata', e); $('welcome').hidden = false; }
});

try { shots = await allShots(); } catch (e) { $('message').textContent = 'Memoria non disponibile: in navigazione privata le foto non si salvano'; console.error(e); }
$('start').hidden = false;

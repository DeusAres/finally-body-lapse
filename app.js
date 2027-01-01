import { toPoints, smooth, isStill, firstTarget, targetFrom, compare, nobody, Trigger } from './lib/align.js';
import { loadPose, outline } from './lib/pose.js';
import { drawGuide } from './lib/draw.js';
import { project, reference, load, add, adopt, sameSeries } from './lib/project.js';
import { unpack } from './lib/mp4.js';
import { setupFilm, openFilm, twice } from './lib/filmview.js';
import { startLevel, tilt, checkLevel } from './lib/level.js';
import { unlockSound, say, hint, tone } from './lib/voice.js';

const $ = (id) => document.getElementById(id);
const video = $('video'), guide = $('guide').getContext('2d');
const trigger = new Trigger();
let pose, stream, facing = 'user', frame = 'full', target, ghost = null;
let smoothed = null, lastTime = -1, busy = false, running = false, fps = 0, lastRun = 0, levelled = false;

const aspect = () => video.videoWidth / video.videoHeight;

function status(text) { $('hint').textContent = text; }
function fail(text, e) { console.error(e); closeCamera(); $('message').textContent = `${text} (${e?.message ?? e})`; }

/** Off whenever it is not being looked at: the light goes out, and the battery lasts. */
function closeCamera() {
  running = false;
  stream?.getTracks().forEach((t) => t.stop());
  welcome();
}

function welcome() {
  $('welcome').hidden = false;
  const n = project.shots.length;
  $('see').hidden = !n;
  $('see').textContent = `Vedi il video (${n} foto)`;
  $('start').textContent = n ? 'Scatta la foto di oggi' : 'Inizia';
}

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
  $('count').textContent = project.shots.length;
  $('review').disabled = !project.shots.length;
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
    $('message').textContent = '';
    navigator.wakeLock?.request('screen').catch(() => {});
    levelled = false;
    running = true;
    requestAnimationFrame(tick);
  } catch (e) {
    fail(e?.name === 'NotAllowedError' ? 'Serve il permesso della fotocamera. Se sei nell\'app Claude, apri la pagina in Safari' : 'Non parte', e);
  } finally { $('start').disabled = false; }
}

function tick() {
  if (!running) return;
  requestAnimationFrame(tick);
  if (busy || video.readyState < 2 || video.currentTime === lastTime) return;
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
  const text = trigger.armed ? result.hint : 'Foto non salvata. Esci e rientra per riprovare';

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
    const shot = { at: Date.now(), reference: target.first, blob, ghost: null, points, error: target.first ? 0 : result.error, aspect: aspect(), facing, frame: ref?.frame ?? frame, tilt: tilt(), kg: null, seconds: null };
    if (target.first) {
      status('Preparo la sagoma…');
      // Without an outline the guide falls back to the plain figure: the photo is worth keeping anyway.
      const drawn = await outline(photo).catch((e) => { console.warn('no outline', e); return null; });
      shot.ghost = drawn && await new Promise((ok) => drawn.toBlob(ok, 'image/png'));
    }
    await add(shot);
    say('Fatta. Ora segna i chili');
    closeCamera();
    $('welcome').hidden = true;
    await openFilm(shot);
  } catch (e) {
    trigger.fired();
    status('Foto non salvata');
    say('Foto non salvata');
    console.error(e);
  } finally { busy = false; }
}

// --- Opening a saved video

let waiting = null;
async function openVideo(file) {
  $('message').textContent = 'Leggo il video…';
  $('replace').hidden = true;
  try {
    const archive = await unpack(file);
    if (!archive?.shots.length) {
      $('message').textContent = 'In questo video non ci sono le foto originali. Scegli quello salvato da qui, dall\'app File: Foto e le chat possono toglierle';
      return;
    }
    if (!sameSeries(archive)) { // never over someone's photos without asking
      waiting = archive;
      $('message').textContent = `Il video (${archive.shots.length} foto) è di un'altra serie: qui ce ne sono ${project.shots.length}${project.unsaved ? ', non ancora salvate' : ''}`;
      $('replace').hidden = false;
      return;
    }
    await take(archive, false);
  } catch (e) { console.error(e); $('message').textContent = `Video non aperto (${e.message})`; }
}
async function take(archive, replace) {
  await adopt(archive, replace);
  waiting = null;
  $('replace').hidden = true;
  $('message').textContent = '';
  $('welcome').hidden = true;
  await openFilm();
}

$('open').onclick = () => $('file').click();
$('file').onchange = () => { const [file] = $('file').files; $('file').value = ''; if (file) openVideo(file); };
twice($('replace'), () => `Elimina le ${project.shots.length} foto qui?`, () => take(waiting, true));
$('see').onclick = () => { $('welcome').hidden = true; openFilm(); };
setupFilm({ shoot: () => { $('welcome').hidden = false; start(); }, empty: welcome });

$('start').onclick = start;
$('flip').onclick = async () => {
  facing = facing === 'user' ? 'environment' : 'user';
  try { await openCamera(); await aim(); } catch (e) { fail('Fotocamera non disponibile', e); }
};
for (const b of $('frames').children) b.onclick = () => {
  frame = b.value;
  for (const o of $('frames').children) o.setAttribute('aria-pressed', o === b);
  target = null; // the next frame sets it
  trigger.rearm();
};
$('review').onclick = () => { closeCamera(); $('welcome').hidden = true; openFilm(); };
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !running) return;
  navigator.wakeLock?.request('screen').catch(() => {}); // the lock is lost with the page
  try { if (stream.getVideoTracks()[0].readyState === 'ended') await openCamera(); else await video.play(); }
  catch (e) { fail('La fotocamera si è fermata', e); }
});

try { await load(); } catch (e) { $('message').textContent = 'Memoria non disponibile: in navigazione privata le foto non si salvano'; console.error(e); }
welcome();
$('start').hidden = $('open').hidden = false;

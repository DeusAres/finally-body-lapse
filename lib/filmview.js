// The film's screen: look through the photos, write the kg, choose how the film looks, save it.
import { project, change, set, remove, clear, saved } from './project.js';
import { FONTS, PLACES, SIZES, SECONDS, plan, draw, make, secondsOf, kgText } from './film.js';
import { outline } from './pose.js';

const $ = (id) => document.getElementById(id);
let at = 0, playing = false, turn = 0, layout, file = null, working = false, onShoot, onEmpty;

const note = (text) => { $('note').textContent = text; };
const state = () => note(project.unsaved ? 'Modifiche non ancora salvate nel video' : 'Tutto salvato nel video');
/** "72,4" -> 72.4; empty -> null; anything else or out of range -> undefined. */
function number(text, min, max) {
  if (!text.trim()) return null;
  const v = Number(text.trim().replace(',', '.'));
  return v >= min && v <= max ? v : undefined;
}

/** Two taps rather than confirm(), which is blocked where the page runs in a frame (claude.ai). */
export function twice(button, question, action) {
  let timer = 0;
  const label = button.textContent, calm = () => { clearTimeout(timer); timer = 0; button.textContent = label; };
  button.onclick = () => {
    if (!timer) { button.textContent = question(); timer = setTimeout(calm, 4000); return; }
    calm();
    action().catch((e) => { console.error(e); note(`Non riuscito (${e.message})`); });
  };
}

async function show(i) {
  const mine = ++turn;
  at = i;
  const shot = project.shots[i];
  $('caption').textContent = `${i + 1} di ${project.shots.length}`;
  if (document.activeElement !== $('kg')) $('kg').value = shot.kg ? kgText(shot.kg) : '';
  if (document.activeElement !== $('seconds')) $('seconds').value = shot.seconds ? shot.seconds.toLocaleString('it-IT') : '';
  const img = await createImageBitmap(shot.blob);
  if (mine === turn) draw($('film').getContext('2d'), img, shot, layout, project.settings);
  img.close();
  return mine === turn;
}

async function play() {
  playing = true;
  $('play').textContent = 'Pausa';
  for (let i = at === project.shots.length - 1 ? 0 : at; playing; i = (i + 1) % project.shots.length) {
    const started = performance.now();
    if (!await show(i)) break;
    await new Promise((ok) => setTimeout(ok, secondsOf(project.shots[i], project.settings) * 1000 - (performance.now() - started)));
    if (at !== i) break;
  }
}
function pause() { playing = false; $('play').textContent = 'Riproduci'; }

/** After any change to photos or settings. */
function refresh() {
  file = null;
  layout = plan(project.shots);
  $('seconds').placeholder = project.settings.seconds.toLocaleString('it-IT');
  state();
  return show(Math.min(at, project.shots.length - 1));
}

export function openFilm(shot) {
  pause();
  $('player').hidden = false;
  const last = project.shots.findLast((s) => s.kg);
  $('kg').placeholder = last ? kgText(last.kg) : 'es. 72,4';
  at = shot ? project.shots.indexOf(shot) : project.shots.length - 1;
  const size = plan(project.shots).aspect, H = 1280; // for the screen; the file has the photos' own size
  Object.assign($('film'), { height: H, width: Math.round(H * size) });
  fill();
  return refresh();
}
function closeFilm() { pause(); turn++; $('player').hidden = true; }

async function save() {
  if (working) return;
  working = true;
  $('save').disabled = true;
  pause();
  try {
    // The fields are frozen with the file: an edit made meanwhile must not be taken for saved.
    $('panel').inert = true;
    file ??= await make(project.shots, project.settings, (p) => note(`Preparo il video… ${Math.round(p * 100)}%`));
    const day = new Date(), two = (n) => String(n).padStart(2, '0');
    const name = `body-lapse-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.mp4`;
    if (await hand(file, name)) { saved(); note(`Salvato, ${(file.size / 1e6).toFixed(1)} MB. Tienilo in File, non in Foto`); }
    else note('Non salvato');
  } catch (e) {
    console.error(e);
    note(`Video non salvato (${e.message ?? e.code})`);
  } finally { working = false; $('save').disabled = false; $('panel').inert = false; }
}

/** -> false if the person said no. Inside claude.ai only its own save works; anywhere else, an ordinary download. */
async function hand(data, filename) {
  if (window.claude?.use) {
    const downloads = await window.claude.use('downloads');
    if (!downloads) throw new Error('qui il salvataggio non è disponibile: apri la pagina in Safari');
    try { await downloads.save({ filename, data }); return true; } catch (e) { if (e.code === 'declined') return false; throw e; }
  }
  const url = URL.createObjectURL(data);
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

// --- Fields

const options = (select, entries) => { for (const [value, text] of entries) select.add(new Option(text, value)); };
const CHOICES = ['font', 'size', 'datePlace', 'kgPlace'], SWITCHES = ['date', 'time', 'kg', 'aligned'];

function fill() {
  for (const k of CHOICES) $(`set-${k}`).value = project.settings[k];
  for (const k of SWITCHES) $(`set-${k}`).checked = project.settings[k];
  $('set-seconds').value = project.settings.seconds.toLocaleString('it-IT');
}

const failed = (e) => { console.error(e); note(`Modifica non salvata (${e.message})`); };

/** A number field: writes only what makes sense, and says so otherwise. */
function numeric(input, min, max, store) {
  input.onchange = async () => {
    const v = number(input.value, min, max), wrong = v === undefined;
    input.setAttribute('aria-invalid', wrong);
    if (wrong) { note(`Serve un numero tra ${min.toLocaleString('it-IT')} e ${max}`); return; }
    try { await store(v); await refresh(); } catch (e) { failed(e); }
  };
}

export function setupFilm({ shoot, empty }) {
  onShoot = shoot; onEmpty = empty;
  options($('set-font'), Object.entries(FONTS).map(([k, [name]]) => [k, name]));
  options($('set-size'), Object.entries(SIZES).map(([k, [name]]) => [k, name]));
  for (const id of ['set-datePlace', 'set-kgPlace']) options($(id), Object.entries(PLACES));
  for (const k of CHOICES) $(`set-${k}`).onchange = (e) => { set({ [k]: e.target.value }); refresh(); };
  for (const k of SWITCHES) $(`set-${k}`).onchange = (e) => { set({ [k]: e.target.checked }); refresh(); };
  // The photo is fixed when the field is entered: the film may move on before the change arrives.
  let edited;
  for (const id of ['kg', 'seconds']) $(id).onfocus = () => { pause(); edited = project.shots[at]; };
  numeric($('kg'), 20, 400, (kg) => change(edited, { kg }));
  numeric($('seconds'), SECONDS.min, SECONDS.max, (seconds) => change(edited, { seconds }));
  numeric($('set-seconds'), SECONDS.min, SECONDS.max, async (seconds) => { set({ seconds: seconds ?? 0.5 }); fill(); });

  const step = (d) => { pause(); document.activeElement?.blur(); show((at + d + project.shots.length) % project.shots.length); };
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('play').onclick = () => (playing ? (pause(), turn++) : play());
  $('save').onclick = save;
  $('close').onclick = () => { closeFilm(); onShoot(); };
  const after = () => (project.shots.length ? refresh() : (closeFilm(), onEmpty()));
  twice($('remove'), () => 'Eliminarla davvero?', async () => {
    pause();
    await remove(project.shots[at], async (blob) => {
      const img = await createImageBitmap(blob), still = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      still.getContext('2d').drawImage(img, 0, 0);
      const drawn = await outline(still).catch(() => null); // without it the guide is the plain figure
      return drawn && new Promise((ok) => drawn.toBlob(ok, 'image/png'));
    });
    await after();
  });
  twice($('reset'), () => `Elimina ${project.shots.length} foto, sicuro?`, async () => { pause(); await clear(); await after(); });
}

// The film's screen: look through the photos, mark the weight, choose how the film looks, save it.
import { project, change, set, remove, clear, saved } from './project.js';
import { FONTS, PLACES, SIZES, plan, draw, make, secondsOf, kgText, fontReady } from './film.js';
import { setupDial } from './dial.js';
import { outline } from './pose.js';

const $ = (id) => document.getElementById(id);
const KG = [20, 400]; // what is taken for a weight
let at = 0, playing = false, turn = 0, layout, file = null, working = false, dial, goHome;
let writes = Promise.resolve(); // edits still on their way to the disk: saving waits for them
const thumbs = new Map();

const note = (text) => { $('note').textContent = text; };
const state = () => note(project.unsaved ? 'Modifiche da salvare nel video' : 'Tutto salvato nel video');
const shown = () => project.shots[at];
const secs = (v) => `${v.toLocaleString('it-IT', { maximumFractionDigits: 2 })} s`;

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

// --- The photo on screen

function fields(shot) {
  const before = project.shots.slice(0, at).findLast((s) => s.kg) ?? project.shots.find((s) => s.kg);
  if (document.activeElement !== $('kg')) $('kg').value = shot.kg ? kgText(shot.kg) : '';
  $('kg').removeAttribute('aria-invalid');
  $('kg').placeholder = kgText(before?.kg ?? 70); // 70: only where the tape starts
  $('mark').textContent = shot.kg ? 'Togli' : 'Segna';
  $('mark').classList.toggle('set', !!shot.kg);
  dial.set(shot.kg ?? before?.kg ?? 70);
  $('seconds').value = secondsOf(shot, project.settings);
  $('out-own').textContent = secs(secondsOf(shot, project.settings));
  $('same').hidden = shot.seconds === null || shot.seconds === undefined;
}

async function show(i, light = false) {
  const mine = ++turn;
  at = i;
  const shot = shown();
  $('day').textContent = new Date(shot.at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  $('caption').textContent = `${i + 1} di ${project.shots.length}`;
  [...$('strip').children].forEach((b, n) => b.setAttribute('aria-current', n === i));
  const thumb = $('strip').children[i];
  if (thumb) $('strip').scrollTo({ left: thumb.offsetLeft - $('strip').offsetLeft - $('strip').clientWidth / 2 + 22, behavior: light ? 'auto' : 'smooth' });
  if (!light) fields(shot);
  const img = await createImageBitmap(shot.blob);
  if (mine === turn) draw($('film').getContext('2d'), img, shot, layout, project.settings);
  img.close();
  return mine === turn;
}

function go(i) { dial.flush(); pause(); return show(Math.max(0, Math.min(project.shots.length - 1, i))); }

async function play() {
  dial.flush();
  playing = true;
  $('play').classList.add('on');
  $('play').setAttribute('aria-label', 'Pausa');
  for (let i = at === project.shots.length - 1 ? 0 : at; playing; i = (i + 1) % project.shots.length) {
    const started = performance.now();
    if (!await show(i, true)) break;
    await new Promise((ok) => setTimeout(ok, secondsOf(project.shots[i], project.settings) * 1000 - (performance.now() - started)));
    if (at !== i) break;
  }
}
function pause() { playing = false; $('play').classList.remove('on'); $('play').setAttribute('aria-label', 'Riproduci'); }
function stop() { pause(); show(at); }

/** The strip. Small pictures are made one at a time and kept: decoding them all at once would fill the phone's memory. */
async function strip() {
  const shots = [...project.shots], mine = layout;
  $('strip').replaceChildren(...shots.map((s, i) => {
    const b = document.createElement('button');
    b.setAttribute('aria-label', `Foto ${i + 1}, ${new Date(s.at).toLocaleDateString('it-IT')}`);
    b.onclick = () => go(i);
    if (thumbs.has(s)) b.append(thumbs.get(s));
    return b;
  }));
  for (const i of shots.keys()) {
    if (thumbs.has(shots[i])) continue;
    const img = await createImageBitmap(shots[i].blob);
    if (mine !== layout) { img.close(); return; } // the photos have changed meanwhile: another strip is being made
    const c = Object.assign(document.createElement('canvas'), { height: 192, width: Math.round(192 * layout.aspect) });
    draw(c.getContext('2d'), img, shots[i], layout, { ...project.settings, aligned: true }, false);
    img.close();
    thumbs.set(shots[i], c);
    $('strip').children[i]?.append(c);
  }
}

/** After any change to what the film shows. */
function refresh() { file = null; state(); return show(at); }

/** After a change of the photos themselves. */
function rebuild() {
  layout = plan(project.shots);
  at = Math.max(0, Math.min(at, project.shots.length - 1));
  strip().catch((e) => console.warn('strip', e));
  return refresh();
}

export async function openFilm(shot) {
  pause();
  styling(false);
  $('welcome').hidden = $('shooting').hidden = true;
  $('player').hidden = false;
  at = shot ? project.shots.indexOf(shot) : project.shots.length - 1;
  const H = 1280; // for the screen; the file has the photos' own size
  Object.assign($('film'), { height: H, width: Math.round(H * plan(project.shots).aspect) });
  thumbs.clear();
  await fontReady();
  settings();
  return rebuild();
}
function leave(where) { dial.flush(); pause(); turn++; $('player').hidden = true; where(); }

// --- Saving

const coarse = matchMedia('(pointer: coarse)'), installed = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;

async function save() {
  if (working) return;
  working = true;
  dial.flush();
  pause();
  $('player').inert = true; // an edit made meanwhile must not be taken for saved
  try {
    await writes;
    file ??= await make(project.shots, project.settings, (p) => { note('Preparo il video…'); $('save').style.setProperty('--done', `${p * 100}%`); });
    const day = new Date(), two = (n) => String(n).padStart(2, '0');
    const name = `body-lapse-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.mp4`;
    const result = await hand(file, name);
    if (result === 'saved') { saved(); note(`Salvato, ${(file.size / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB. Tienilo in File, non in Foto`); }
    else note(result === 'again' ? 'Il video è pronto: tocca ancora Salva video, poi "Salva su File"' : 'Non salvato');
  } catch (e) {
    console.error(e);
    note(`Video non salvato (${e.message ?? e.code})`);
  } finally { working = false; $('player').inert = false; $('save').style.removeProperty('--done'); }
}

/** -> 'saved', 'no' (the person's choice) or 'again' (needs a fresh tap). Three places, three ways. */
async function hand(data, filename) {
  if (window.claude?.use) { // inside claude.ai only its own save works
    const downloads = await window.claude.use('downloads');
    if (!downloads) throw new Error('qui il salvataggio non è disponibile: apri la pagina in Safari');
    try { await downloads.save({ filename, data }); return 'saved'; } catch (e) { if (e.code === 'declined') return 'no'; throw e; }
  }
  const files = [new File([data], filename, { type: 'video/mp4' })];
  if (installed() && coarse.matches && navigator.canShare?.({ files })) { // on the home screen iOS has no downloads: its sheet has "Save to Files"
    try { await navigator.share({ files }); return 'saved'; } catch (e) {
      if (e.name === 'AbortError') return 'no';
      if (e.name === 'NotAllowedError') return 'again'; // making the video took longer than a tap lasts
      throw e;
    }
  }
  const url = URL.createObjectURL(data);
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'saved';
}

// --- Edits

/** One after the other, on the photo they were made on. */
function edit(shot, values) {
  writes = writes.then(() => change(shot, values)).then(() => { file = null; state(); if (shown() === shot) return show(at); })
    .catch((e) => { console.error(e); note(`Modifica non salvata (${e.message})`); });
}

/** "72,4" -> 72.4; empty -> null; not a weight -> undefined. */
function weight(text) {
  if (!text.trim()) return null;
  const v = Math.round(Number(text.trim().replace(',', '.')) * 10) / 10;
  return v >= KG[0] && v <= KG[1] ? v : undefined;
}

function setupWeight() {
  dial = setupDial($('dial'), { onInput: (kg) => { pause(); $('kg').value = kgText(kg); }, onDone: (kg) => edit(shown(), { kg }) });
  let edited;
  $('kg').onfocus = () => { pause(); dial.flush(); edited = shown(); $('kg').select(); };
  $('kg').onkeydown = (e) => { if (e.key === 'Enter') $('kg').blur(); };
  $('kg').onchange = () => {
    const kg = weight($('kg').value), wrong = kg === undefined;
    $('kg').setAttribute('aria-invalid', wrong);
    if (wrong) note(`Il peso va da ${KG[0]} a ${KG[1]} kg`); else edit(edited, { kg });
  };
  $('mark').onclick = () => { dial.flush(); const s = shown(); edit(s, { kg: s.kg ? null : weight($('kg').value || $('kg').placeholder) ?? null }); };
}

const CHOICES = { font: FONTS, size: SIZES, datePlace: PLACES, kgPlace: PLACES }, SWITCHES = ['date', 'time', 'kg', 'aligned'];

function settings() {
  const s = project.settings;
  for (const k in CHOICES) for (const b of $(`set-${k}`).children) b.setAttribute('aria-pressed', b.value === s[k]);
  for (const k of SWITCHES) $(`set-${k}`).checked = s[k];
  $('set-seconds').value = s.seconds;
  $('out-seconds').textContent = secs(s.seconds);
}
const choose = (values) => { pause(); set(values); settings(); refresh(); };

function styling(on) {
  $('look').hidden = $('done').hidden = !on;
  $('editor').hidden = $('save').hidden = $('close').hidden = $('style').hidden = on;
}

function setupLook() {
  for (const [k, list] of Object.entries(CHOICES)) for (const [value, v] of Object.entries(list)) {
    const b = Object.assign(document.createElement('button'), { value });
    if (list === PLACES) b.setAttribute('aria-label', v); else b.textContent = v[0];
    if (list === FONTS) b.style.fontFamily = v[1]; // each in its own face
    b.onclick = () => choose({ [k]: value });
    $(`set-${k}`).append(b);
  }
  for (const k of SWITCHES) $(`set-${k}`).onchange = (e) => choose({ [k]: e.target.checked });
  $('set-seconds').oninput = (e) => { $('out-seconds').textContent = secs(+e.target.value); };
  $('set-seconds').onchange = (e) => choose({ seconds: +e.target.value });
  $('seconds').oninput = (e) => { $('out-own').textContent = secs(+e.target.value); };
  $('seconds').onchange = (e) => edit(shown(), { seconds: +e.target.value });
  $('same').onclick = () => edit(shown(), { seconds: null });
  $('style').onclick = () => { dial.flush(); stop(); styling(true); };
  $('done').onclick = () => { styling(false); show(at); };
}

export function setupFilm({ shoot, home }) {
  goHome = home;
  setupWeight();
  setupLook();
  $('play').onclick = () => (playing ? stop() : play());
  $('film').onclick = () => $('play').click();
  $('save').onclick = save;
  $('close').onclick = () => leave(shoot);
  $('home').onclick = () => leave(goHome);
  addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (d && !$('player').hidden && !e.target.closest('input, #dial')) go(at + d);
  });
  const after = () => { if (project.shots.length) return rebuild(); leave(goHome); };
  twice($('remove'), () => 'Davvero?', async () => {
    pause();
    await writes;
    thumbs.delete(shown());
    await remove(shown(), async (blob) => {
      const img = await createImageBitmap(blob), still = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
      still.getContext('2d').drawImage(img, 0, 0);
      const drawn = await outline(still).catch(() => null); // without it the guide is the plain figure
      return drawn && new Promise((ok) => drawn.toBlob(ok, 'image/png'));
    });
    await after();
  });
  twice($('reset'), () => `Elimina ${project.shots.length} foto?`, async () => { pause(); await writes; await clear(); await after(); });
}

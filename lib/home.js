// The home page: what there is so far, and the person's own shadow standing against the tape.
import { project, reference } from './project.js';
import { firstTarget } from './align.js';
import { figure, shadow } from './figure.js';
import { kgText } from './film.js';

const $ = (id) => document.getElementById(id);
const INK = '#14120d'; // --ink in style.css

function tape() {
  if ($('tape').children.length) return;
  for (let i = 1; i <= 40; i++) { // 50 px a mark; enough for a tall tablet
    const b = document.createElement('b');
    b.textContent = i;
    b.style.top = `${i * 50}px`;
    $('tape').append(b);
  }
}

async function emblem() {
  const canvas = $('emblem'), ghost = reference()?.ghost, words = $('tally'), k = Math.min(devicePixelRatio, 2);
  const image = ghost && await createImageBitmap(ghost).then((g) => shadow(g, INK)).catch(() => null);
  const ratio = image ? image.width / image.height : 0.42; // of the plain figure, arms included
  const wide = $('welcome').clientWidth, floor = $('welcome').clientHeight - $('doors').offsetHeight;
  const fits = (el, room) => Math.min(floor - el.offsetTop - el.offsetHeight - 14, 620, room / ratio);
  // Beside the words or under them, where it comes out larger.
  const h = Math.max(fits(document.querySelector('h1'), wide - words.offsetLeft - words.offsetWidth - 32), fits(words, wide * 0.68)), w = h * ratio;
  canvas.hidden = h < 90; // a very low screen: better no figure than a toy
  if (canvas.hidden) return;
  canvas.style.bottom = `${$('doors').offsetHeight}px`;
  canvas.style.right = image ? '0' : '20px';
  Object.assign(canvas, { width: w * k, height: h * k });
  Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
  const ctx = canvas.getContext('2d');
  if (image) { ctx.drawImage(image, 0, 0, canvas.width, canvas.height); return; }
  // No photo yet: the plain figure, feet on the floor.
  const { points } = firstTarget(0.6), H = canvas.height / 0.82;
  ctx.translate(canvas.width / 2 - 0.3 * H, canvas.height - 0.905 * H);
  figure(ctx, points, H, INK);
}

/** Facts only: how many, how long, from what weight to what. No verdicts. */
function tally() {
  const { shots } = project;
  if (!shots.length) return 'Appoggia il telefono dritto.\nFai tre passi indietro.\nStai fermo: scatta da solo.';
  const midnight = (t) => new Date(t).setHours(12, 0, 0, 0), days = Math.round((midnight(shots.at(-1).at) - midnight(shots[0].at)) / 864e5);
  const weighed = shots.filter((s) => s.kg), a = weighed[0]?.kg, b = weighed.at(-1)?.kg;
  return [`${shots.length} foto${days ? `,\n${days} ${days === 1 ? 'giorno' : 'giorni'}` : ''}`, a && (weighed.length > 1 ? `da ${kgText(a)}\na ${kgText(b)} kg` : `${kgText(a)} kg`),
    project.unsaved && 'Video da salvare'].filter(Boolean).join('\n');
}

export function showHome() {
  $('welcome').hidden = false;
  $('shooting').hidden = $('player').hidden = true;
  const some = project.shots.length > 0;
  $('see').hidden = !some;
  $('frames').hidden = some; // the first photo decides for all
  $('start').textContent = some ? 'Scatta la foto di oggi' : 'Scatta la prima foto';
  $('tally').textContent = tally();
  tape();
  return emblem();
}
addEventListener('resize', () => { if (!$('welcome').hidden) emblem(); });

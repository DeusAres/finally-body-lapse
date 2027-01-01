// The photos and the film's settings: in memory, and on this phone at every change. The saved video is the copy that lasts.
import { allShots, putShot, replaceShots } from './store.js';
import { DEFAULTS } from './film.js';

const KEY = 'body-lapse';
export const project = { shots: [], settings: { ...DEFAULTS }, unsaved: false };

const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ settings: project.settings, unsaved: project.unsaved })); } catch { /* only comfort: the video has them too */ } };
const sort = () => project.shots.sort((a, b) => a.at - b.at);
function touched() { project.unsaved = true; remember(); }

export const reference = () => project.shots.find((s) => s.reference);

export async function load() {
  try { const kept = JSON.parse(localStorage.getItem(KEY)) ?? {}; Object.assign(project.settings, kept.settings); project.unsaved = !!kept.unsaved; } catch { /* defaults */ }
  project.shots = await allShots();
  sort();
}

export async function add(shot) { navigator.storage?.persist?.().catch(() => {}); shot.id = await putShot(shot); project.shots.push(shot); sort(); touched(); }
export async function change(shot, values) { await putShot({ ...shot, ...values }); Object.assign(shot, values); touched(); }
export function set(values) { Object.assign(project.settings, values); touched(); }
export function saved() { project.unsaved = false; remember(); }

/** The oldest photo takes over when the reference goes; `outline(blob)` makes its guide. */
export async function remove(shot, outline) {
  const left = project.shots.filter((s) => s !== shot), heir = shot.reference ? left[0] : null;
  const next = heir && { ...heir, reference: true, ghost: await outline(heir.blob) };
  await replaceShots([shot.id], next ? [next] : []);
  if (heir) Object.assign(heir, next);
  project.shots = left;
  touched();
}

export async function clear() {
  await replaceShots(project.shots.map((s) => s.id), []);
  project.shots = [];
  saved();
}

const startsFrom = (shots) => shots.find((s) => s.reference)?.at;
/** Photos of the same series can be put together; of another one they can only take the place of these. */
export const sameSeries = (archive) => !project.shots.length || startsFrom(archive.shots) === startsFrom(project.shots);

/** Takes in a video. Nothing on the phone is lost unless `replace`: what only the phone has stays, and is still to be saved. */
export async function adopt(archive, replace) {
  const have = new Set(replace ? [] : project.shots.map((s) => s.at));
  const fresh = archive.shots.filter((s) => !have.has(s.at));
  const keepMine = !replace && project.unsaved;
  await replaceShots(replace ? project.shots.map((s) => s.id) : [], fresh);
  const settings = keepMine ? project.settings : { ...DEFAULTS, ...archive.settings };
  const inFile = new Set(archive.shots.map((s) => s.at));
  project.shots = await allShots(); // with their new ids
  sort();
  project.settings = settings;
  project.unsaved = keepMine || project.shots.some((s) => !inFile.has(s.at));
  remember();
}

// Shots on this device only (IndexedDB). A shot: { id, at, reference, blob, ghost, points, error, aspect, facing, frame, tilt, kg, seconds }.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('body-lapse', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
let db;

/** Resolves when the transaction is on disk, not when the request is accepted. */
async function run(mode, work) {
  const tx = (await (db ??= open())).transaction('shots', mode);
  const request = work(tx.objectStore('shots'));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(request?.result); tx.onabort = tx.onerror = () => no(tx.error); });
}

export const allShots = () => run('readonly', (s) => s.getAll());
export const putShot = (shot) => run('readwrite', (s) => s.put(shot));
/** In one go: either all of it happens or none, so a full disk cannot leave the phone without photos. */
export const replaceShots = (remove, add) => run('readwrite', (s) => { for (const id of remove) s.delete(id); for (const shot of add) s.put(shot); });

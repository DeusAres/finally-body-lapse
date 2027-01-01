// The weight, on a tape that slides under a fixed mark. Native scrolling, so it has the phone's own inertia.
const MIN = 20, MAX = 300, STEP = 10; // kg, kg, px for 100 g (as in style.css)

/** onInput(kg) while it moves, onDone(kg) once it has stopped; both only when a person moves it. */
export function setupDial(el, { onInput, onDone }) {
  const tape = el.firstElementChild;
  tape.style.width = `${(MAX - MIN) * 10 * STEP}px`;
  for (let kg = MIN; kg <= MAX; kg++) {
    const b = document.createElement('b');
    b.textContent = kg;
    b.style.left = `${(kg - MIN) * 10 * STEP}px`;
    if (kg % 10 === 0) b.className = 'ten';
    tape.append(b);
  }
  const value = () => Math.round(Math.max(0, el.scrollLeft) / STEP) / 10 + MIN;
  const rounded = () => Math.round(Math.min(MAX, value()) * 10) / 10;
  let held = false, timer = 0;
  const settle = () => { timer = 0; held = false; set(rounded()); onDone(rounded()); };
  /** Left alone while a finger is on it. */
  function set(kg) { if (held) return; el.scrollLeft = (kg - MIN) * 10 * STEP; el.setAttribute('aria-valuenow', kg); }
  const hold = () => { held = true; };
  for (const e of ['touchstart', 'pointerdown', 'wheel']) el.addEventListener(e, hold, { passive: true });
  // A touch that moves nothing must not leave it held.
  for (const e of ['touchend', 'touchcancel', 'pointerup', 'wheel']) el.addEventListener(e, () => setTimeout(() => { if (!timer) held = false; }, 300), { passive: true });
  el.addEventListener('scroll', () => {
    if (!held) return; // moved by set()
    onInput(rounded());
    clearTimeout(timer);
    timer = setTimeout(settle, 180); // longer than the gap between two scroll events of a dying inertia. By feel, not tuned.
  }, { passive: true });
  el.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const kg = Math.round(Math.min(MAX, Math.max(MIN, rounded() + d)) * 10) / 10;
    set(kg); onDone(kg);
  });
  // A mouse cannot fling a scroller: drag it.
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    el.setPointerCapture(e.pointerId);
    const from = e.clientX + el.scrollLeft, move = (m) => { hold(); el.scrollLeft = from - m.clientX; };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', () => el.removeEventListener('pointermove', move), { once: true });
  });
  /** What is still moving is taken as it is: before changing photo or saving. */
  const flush = () => { if (timer) { clearTimeout(timer); settle(); } held = false; };
  return { set, flush };
}

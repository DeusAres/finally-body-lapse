// The phone's own angle, from gravity. A wrong angle changes the perspective, which no later alignment can undo:
// this is the part that has to be right, the body's place in the frame is not (see LIMITS in align.js).
// Gravity and not `deviceorientation`: its angles are undefined with the phone upright (beta = 90), just where we need them.

const UPRIGHT = { pitch: 0, roll: 0 };
// Degrees. First photo: a phone leaning on something is rarely vertical, so there is room backwards and forwards. Then the
// first photo's own angle is the one to find again. Not tuned on a phone yet.
const FIRST = { pitch: 15, roll: 3 }, NEXT = { pitch: 3, roll: 3 };

let g = null, seen = 0;

/** Gravity in device axes -> degrees. pitch > 0: the screen looks up. roll > 0: turned clockwise, seen from the screen. */
export function angles({ x, y, z }) {
  const s = y < 0 ? -1 : 1; // iOS gives the opposite sign of the standard; the phone is never upside down here
  const deg = 180 / Math.PI;
  return { pitch: Math.atan2(s * z, Math.hypot(x, y)) * deg, roll: Math.atan2(-s * x, s * y) * deg };
}

function listen(e) {
  const a = e.accelerationIncludingGravity;
  if (a?.x == null) return; // computers fire one empty event
  const now = performance.now();
  const k = now - seen > 1000 ? 1 : 0.15; // smooths the hand's shake
  g = k === 1 ? { x: a.x, y: a.y, z: a.z } : { x: g.x + (a.x - g.x) * k, y: g.y + (a.y - g.y) * k, z: g.z + (a.z - g.z) * k };
  seen = now;
}

/** From a tap, before anything is awaited: iOS asks only then. Without the sensor the app works as before, on the picture alone. */
export async function startLevel() {
  if (!window.DeviceMotionEvent) return;
  try { await DeviceMotionEvent.requestPermission?.(); }
  catch (e) { // the frame does not pass the sensor on: on claude.ai the page asks for it, and reloads once allowed
    console.warn('no motion yet', e);
    const late = new Promise((ok) => setTimeout(ok, 3000));
    const permissions = await Promise.race([window.claude?.use?.('permissions'), late]);
    await permissions?.request(['camera', 'motion']).catch((err) => console.warn('motion refused', err));
  }
  window.removeEventListener('devicemotion', listen);
  window.addEventListener('devicemotion', listen);
}

/** null when there is no sensor, no permission, or it has gone quiet. */
export const tilt = () => (g && performance.now() - seen < 1000 ? angles(g) : null);

/** `wanted`: the reference's tilt, or nothing for the first photo. */
export function checkLevel(now, wanted) {
  const to = wanted ?? UPRIGHT, room = wanted ? NEXT : FIRST;
  const pitch = now.pitch - to.pitch, roll = now.roll - to.roll;
  const overPitch = Math.abs(pitch) / room.pitch, overRoll = Math.abs(roll) / room.roll;
  // "You" is whoever is adjusting it, looking at the screen.
  const hint = Math.max(overPitch, overRoll) <= 1 ? null
    : overRoll > overPitch ? `Ruota il telefono in senso ${roll > 0 ? 'antiorario' : 'orario'}`
      : pitch > 0 ? 'Avvicina a te il bordo alto' : 'Allontana da te il bordo alto';
  return { ok: !hint, hint, pitch, roll };
}

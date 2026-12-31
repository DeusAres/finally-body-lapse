// Voice and tones: at three metres from the phone nobody reads the screen.
let audio, said = '', saidAt = 0, pending = '', pendingAt = 0;

/** Must be called from a tap: iOS keeps both muted otherwise. */
export function unlockSound() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));
}

export function say(text) {
  said = text; saidAt = performance.now();
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'it-IT' }));
}

/** Hints change many times a second: speak one only once it lasts, and leave time to act on it. Times by ear, not tuned. */
export function hint(text) {
  const now = performance.now();
  if (text !== pending) { pending = text; pendingAt = now; }
  if (now - pendingAt < 500 || now - saidAt < (text === said ? 6000 : 2500)) return;
  say(text);
}

export function tone(freq, seconds = 0.12) {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.3, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start(); osc.stop(audio.currentTime + seconds);
}

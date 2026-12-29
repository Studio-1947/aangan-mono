import { useSyncExternalStore } from 'react';

/**
 * Sound for the console, kept to one place: a tick on every click, and a different short tone when
 * a change is saved or fails. The browser makes the tones (Web Audio), so there are no files to
 * load and nothing for the admin CSP to allow. The speaker button in the top bar turns it off;
 * the choice stays on this device, like the theme.
 */

const STORAGE_KEY = 'aangan_admin_sound';
/** Loud enough for laptop speakers, still well under a notification. */
const LEVEL = { tap: 0.12, tone: 0.14 };
/** One press can arrive as two events (a label and its checkbox, a dropdown's choice): one tick. */
const TAP_GAP_MS = 60;
/** Several saves in a row (deleting repeats) make one tone, not a run of them. */
const DONE_GAP_MS = 800;

let on = (() => {
  try { return window.localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
})();
const watchers = new Set<() => void>();

let ctx: AudioContext | null = null;
let lastDone = -Infinity;
let lastTap = -Infinity;

/** One note that fades out; `to` slides its pitch. Never throws: sound must not break an action. */
function note(from: number, to: number, after: number, seconds: number, level: number) {
  if (!on || !ctx) return;
  try {
    // The browser pauses audio after a sleep or a call.
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const start = ctx.currentTime + after;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + seconds);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  } catch { /* no sound on this device */ }
}

function playTap() {
  const now = performance.now();
  if (now - lastTap < TAP_GAP_MS) return;
  lastTap = now;
  // High enough for small speakers, which barely play low notes.
  note(1000, 650, 0, 0.06, LEVEL.tap);
}

/** Saved: two notes going up. */
export function playDone() {
  const now = performance.now();
  if (now - lastDone < DONE_GAP_MS) return;
  lastDone = now;
  note(587, 587, 0, 0.12, LEVEL.tone);
  note(880, 880, 0.09, 0.2, LEVEL.tone);
}

/** Did not save: two low notes going down. */
export function playFailed() {
  note(330, 330, 0, 0.16, LEVEL.tone);
  note(220, 220, 0.13, 0.26, LEVEL.tone);
}

/** Listens once for the whole console, so every click is heard and no button has to ask for its own sound. */
export function startSounds() {
  // Browsers allow audio only from a real press, so it is set up on the first one.
  const wake = () => {
    if (ctx || !on) return;
    try { ctx = new AudioContext(); } catch { /* no Web Audio */ }
  };
  // Capture: a menu that stops the click from bubbling is still heard. `isTrusted` leaves out
  // clicks the code makes itself (starting a download).
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    wake();
    playTap();
  }, true);
  document.addEventListener('change', (e) => {
    if (e.isTrusted && e.target instanceof HTMLSelectElement) { wake(); playTap(); }
  }, true);
  document.addEventListener('keydown', wake, true);
}

function setSound(next: boolean) {
  on = next;
  try { window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off'); } catch { /* not saved, still applied */ }
  watchers.forEach((w) => w());
  if (next) {
    // This press came while muted, so audio may not be set up yet. Lets them hear what they turned on.
    try { ctx ??= new AudioContext(); } catch { /* no Web Audio */ }
    playDone();
  }
}

/** Whether sound is on, shared by every speaker button, and how to switch it. */
export function useSound() {
  const sound = useSyncExternalStore((w) => { watchers.add(w); return () => { watchers.delete(w); }; }, () => on);
  return { sound, toggleSound: () => setSound(!on) };
}

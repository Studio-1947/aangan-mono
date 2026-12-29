import { useSyncExternalStore } from 'react';

/**
 * Sound for the console, kept to one place: a soft tick on a press, and a different short tone when
 * a change is saved or fails. The browser makes the tones (Web Audio), so there are no files to
 * load and nothing for the admin CSP to allow. The speaker button in the top bar turns it off;
 * the choice stays on this device, like the theme.
 */

const STORAGE_KEY = 'aangan_admin_sound';
/** Quiet on purpose: heard at a desk, not across the room. */
const LEVEL = { tap: 0.035, tone: 0.06 };
/** Several saves in a row (deleting repeats) make one tone, not a run of them. */
const DONE_GAP_MS = 800;

let on = (() => {
  try { return window.localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
})();
const watchers = new Set<() => void>();

let ctx: AudioContext | null = null;
let lastDone = -Infinity;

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

const playTap = () => note(620, 420, 0, 0.05, LEVEL.tap);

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

const PRESSABLE = 'button, a[href], summary, input[type="checkbox"], input[type="radio"], [role="button"], [role="tab"], [role="switch"], tr.cursor-pointer';

/** Listens once for the whole console, so no button has to ask for its own sound. */
export function startSounds() {
  // Browsers allow audio only from a real press, so it is set up on the first one.
  const wake = () => {
    if (ctx || !on) return;
    try { ctx = new AudioContext(); } catch { /* no Web Audio */ }
  };
  // Capture: a menu that stops the click from bubbling is still heard. `isTrusted` leaves out
  // clicks the code makes itself (starting a download).
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    wake();
    if (e.target.closest(PRESSABLE)) playTap();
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

import api from '@/lib/api';

/** Naming the place is a nicety: past this the button goes back to saying "My location". */
const NAME_TIMEOUT_MS = 5000;

/**
 * The name of where the traveller is ("Gorabazar, Baranagar"), for the My location button, or ''
 * when it cannot be named in time. Never throws. Rounded to about 100 m: enough to name the area.
 */
export async function nameOfSpot(at: { lat: number; lng: number }): Promise<string> {
  try {
    const { data } = await api.get('/geocode/reverse', {
      params: { lat: +at.lat.toFixed(3), lon: +at.lng.toFixed(3) }, timeout: NAME_TIMEOUT_MS,
    });
    return String(data?.name || '').trim();
  } catch {
    return '';
  }
}

/** The town in a spot's name: "Baranagar" from "Gorabazar, Baranagar". */
export function townOfSpot(name: string): string {
  return name.split(',').map((x) => x.trim()).filter(Boolean).pop() ?? '';
}

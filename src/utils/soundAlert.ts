import { Order } from '../types/metjar';
import { safeLocalStorage } from '../services/safeStorage';

/**
 * New-order sound alert: a synthesized two-tone chime (Web Audio, no
 * audio file), a locally persisted on/off preference, and the pure
 * "which of these live orders are genuinely new" detector the orders
 * subscription uses so the chime fires on a live new order — never on
 * the initial snapshot or on old orders reappearing after a refresh.
 */
export const SOUND_ALERT_PREF_KEY = 'metjar_sound_alert_v1';

export function loadSoundAlertPreference(): boolean {
  const raw = safeLocalStorage.get(SOUND_ALERT_PREF_KEY);
  if (raw === 'off') return false;
  if (raw === 'on') return true;
  return true; // default on, as before
}

export function saveSoundAlertPreference(enabled: boolean): void {
  safeLocalStorage.set(SOUND_ALERT_PREF_KEY, enabled ? 'on' : 'off');
}

/**
 * Orders in `orders` that should chime: status 'new', not present in
 * the previous snapshot's id set, and created recently (so a stale
 * cache-then-server double delivery cannot chime for yesterday's
 * orders). A null previous set means "first snapshot": seed silently.
 */
export function detectChimeOrders(
  previousIds: ReadonlySet<string> | null,
  orders: Pick<Order, 'id' | 'status' | 'createdAt'>[],
  nowMs: number = Date.now(),
  maxAgeMs: number = 5 * 60 * 1000
): string[] {
  if (previousIds === null) return [];
  return orders
    .filter((o) => {
      if (o.status !== 'new' || previousIds.has(o.id)) return false;
      const created = new Date(o.createdAt).getTime();
      return Number.isFinite(created) && nowMs - created <= maxAgeMs && created - nowMs <= maxAgeMs;
    })
    .map((o) => o.id);
}

let sharedContext: AudioContext | null = null;

function audioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedContext) sharedContext = new AudioCtx();
    // Autoplay policy: a context created before any user gesture starts
    // suspended; resume on every chime attempt (the toggle click that
    // enables alerts is itself a gesture and unlocks it).
    if (sharedContext.state === 'suspended') void sharedContext.resume();
    return sharedContext;
  } catch {
    return null;
  }
}

function playNotes(notes: number[], step: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * step);
      gain.gain.setValueAtTime(0.001, now + idx * step);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * step + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * step + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * step);
      osc.stop(now + idx * step + 0.3);
    });
  } catch {
    // Ignore audio context autoplay restrictions gracefully
  }
}

/** Two-tone chime for the organization when a new order arrives. */
export function playNewOrderChime(): void {
  playNotes([587.33, 880], 0.14);
}

/** Brighter three-tone ring for the customer: «طلبك جاهز». */
export function playReadyChime(): void {
  playNotes([880, 1174.66, 1567.98], 0.18);
}

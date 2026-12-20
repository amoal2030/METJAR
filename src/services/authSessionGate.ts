import { UserSession } from '../types/metjar';

export interface AuthSessionState {
  ready: boolean;
  session: UserSession | null;
  error?: string;
  /** True when this guest state was emitted by the timeout fallback. */
  timedOut?: boolean;
}

/**
 * Upper bound for the initial auth check. Firebase Auth can hang before
 * its first onAuthStateChanged callback when IndexedDB persistence is
 * blocked or stalled (private/incognito windows, strict tracking
 * prevention in Edge), and resolving a signed-in user's role can hang
 * on an unreachable Firestore. Neither may hold the public storefront
 * (or the landing page) hostage: after this grace period the app
 * proceeds as a guest, and if the real session arrives later it simply
 * replaces the provisional guest state.
 */
export const AUTH_SESSION_TIMEOUT_MS = 4000;

interface GateTimers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

const defaultTimers: GateTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface AuthSessionGate {
  /** Forward a real auth state; always passes through, even after timeout. */
  emit: (state: AuthSessionState) => void;
  /** Auth itself errored: proceed as guest with the error surfaced. */
  fail: (error: string) => void;
  dispose: () => void;
}

export function createAuthSessionGate(
  onUpdate: (state: AuthSessionState) => void,
  timeoutMs: number = AUTH_SESSION_TIMEOUT_MS,
  timers: GateTimers = defaultTimers
): AuthSessionGate {
  let settled = false;
  let emittedSession = false;
  let disposed = false;
  const timer = timers.setTimeout(() => {
    if (disposed || settled) return;
    settled = true;
    onUpdate({ ready: true, session: null, timedOut: true });
  }, timeoutMs);

  return {
    emit(state) {
      if (disposed) return;
      settled = true;
      if (state.session) emittedSession = true;
      timers.clearTimeout(timer);
      onUpdate(state);
    },
    fail(error) {
      // Never downgrade an established signed-in session on a late error.
      if (disposed || emittedSession) return;
      settled = true;
      timers.clearTimeout(timer);
      onUpdate({ ready: true, session: null, error });
    },
    dispose() {
      disposed = true;
      timers.clearTimeout(timer);
    },
  };
}

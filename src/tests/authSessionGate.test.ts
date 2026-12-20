import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSessionState, createAuthSessionGate } from '../services/authSessionGate';
import { UserSession } from '../types/metjar';

function fakeTimers() {
  let pending: (() => void) | null = null;
  return {
    timers: {
      setTimeout: (fn: () => void) => {
        pending = fn;
        return 1;
      },
      clearTimeout: () => {
        pending = null;
      },
    },
    fire: () => {
      const fn = pending;
      pending = null;
      fn?.();
    },
    hasPending: () => pending !== null,
  };
}

const session = { userId: 'u1', role: 'customer' } as UserSession;

test('auth gate proceeds as guest when the first auth callback never arrives', () => {
  const states: AuthSessionState[] = [];
  const clock = fakeTimers();
  createAuthSessionGate((s) => states.push(s), 4000, clock.timers);
  assert.equal(states.length, 0);
  clock.fire();
  assert.deepEqual(states, [{ ready: true, session: null, timedOut: true }]);
});

test('a real session arriving after the guest fallback replaces it', () => {
  const states: AuthSessionState[] = [];
  const clock = fakeTimers();
  const gate = createAuthSessionGate((s) => states.push(s), 4000, clock.timers);
  clock.fire();
  gate.emit({ ready: true, session });
  assert.equal(states.length, 2);
  assert.equal(states[1].session, session);
});

test('a prompt auth callback cancels the timeout', () => {
  const states: AuthSessionState[] = [];
  const clock = fakeTimers();
  const gate = createAuthSessionGate((s) => states.push(s), 4000, clock.timers);
  gate.emit({ ready: true, session: null });
  assert.equal(clock.hasPending(), false);
  clock.fire();
  assert.equal(states.length, 1);
});

test('auth error proceeds as guest, but never downgrades a signed-in session', () => {
  const states: AuthSessionState[] = [];
  const clock = fakeTimers();
  const gate = createAuthSessionGate((s) => states.push(s), 4000, clock.timers);
  gate.fail('persistence unavailable');
  assert.deepEqual(states, [{ ready: true, session: null, error: 'persistence unavailable' }]);
  gate.emit({ ready: true, session });
  gate.fail('late error');
  assert.equal(states.length, 2);
  assert.equal(states[1].session, session);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createSafeStorage, StorageLike } from '../services/safeStorage';

const throwingStorage: StorageLike = {
  getItem() {
    throw new Error('SecurityError: storage blocked');
  },
  setItem() {
    throw new Error('SecurityError: storage blocked');
  },
  removeItem() {
    throw new Error('SecurityError: storage blocked');
  },
};

test('safe storage returns defaults when every operation throws', () => {
  const storage = createSafeStorage(throwingStorage);
  assert.equal(storage.get('metjar_lang'), null);
  assert.doesNotThrow(() => storage.set('metjar_lang', 'ar'));
  assert.doesNotThrow(() => storage.remove('metjar_lang'));
});

test('safe storage survives a throwing storage getter (private mode)', () => {
  const storage = createSafeStorage(() => {
    throw new Error('SecurityError: access denied');
  });
  assert.equal(storage.get('anything'), null);
  assert.doesNotThrow(() => storage.set('anything', 'x'));
  assert.doesNotThrow(() => storage.remove('anything'));
});

test('safe storage handles missing storage', () => {
  for (const source of [null, undefined, () => null]) {
    const storage = createSafeStorage(source);
    assert.equal(storage.get('k'), null);
    assert.doesNotThrow(() => storage.set('k', 'v'));
    assert.doesNotThrow(() => storage.remove('k'));
  }
});

test('safe storage passes through to working storage', () => {
  const backing = new Map<string, string>();
  const storage = createSafeStorage({
    getItem: (k) => backing.get(k) ?? null,
    setItem: (k, v) => void backing.set(k, v),
    removeItem: (k) => void backing.delete(k),
  });
  storage.set('metjar_theme', 'dark');
  assert.equal(storage.get('metjar_theme'), 'dark');
  storage.remove('metjar_theme');
  assert.equal(storage.get('metjar_theme'), null);
});

/**
 * Storage that can never crash rendering.
 *
 * In private/incognito windows and browsers with storage or tracking
 * prevention, merely *accessing* `window.localStorage` (the getter
 * itself) or calling getItem/setItem/removeItem can throw a
 * SecurityError. Preferences and caches must degrade to defaults in
 * that environment instead of blanking the public storefront, so
 * every operation here is guarded and returns a fallback.
 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SafeStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/**
 * Wraps a storage object (or a factory producing one, which is how
 * the throwing `window.localStorage` getter is contained) so no
 * operation ever throws.
 */
export function createSafeStorage(
  source: StorageLike | (() => StorageLike | null | undefined) | null | undefined
): SafeStorage {
  const resolve = (): StorageLike | null => {
    try {
      const storage = typeof source === 'function' ? source() : source;
      return storage ?? null;
    } catch {
      return null;
    }
  };
  return {
    get(key) {
      try {
        return resolve()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        resolve()?.setItem(key, value);
      } catch {
        // Blocked/full storage: the value simply will not persist.
      }
    },
    remove(key) {
      try {
        resolve()?.removeItem(key);
      } catch {
        // Nothing to clean up in a browser that blocks storage.
      }
    },
  };
}

export const safeLocalStorage: SafeStorage = createSafeStorage(() =>
  typeof window !== 'undefined' ? window.localStorage : null
);

export const safeSessionStorage: SafeStorage = createSafeStorage(() =>
  typeof window !== 'undefined' ? window.sessionStorage : null
);

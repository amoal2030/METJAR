/**
 * Stale-bundle guard. GitHub Pages serves index.html with a 10-minute
 * cache, so a browser can keep running yesterday's bundle after a fix
 * is published — which once hid an auth-error fix and made a quota
 * failure look like a generic sign-in failure. Each build embeds its
 * id and emits version.json beside it; on boot we fetch version.json
 * uncached and reload once when a newer build exists.
 */
declare const __METJAR_BUILD_ID__: string;

export const BUILD_ID: string =
  typeof __METJAR_BUILD_ID__ !== 'undefined' ? __METJAR_BUILD_ID__ : 'dev';

export function shouldReloadForBuild(current: string, latest: unknown): boolean {
  return (
    typeof latest === 'string' &&
    latest.length > 0 &&
    current !== 'dev' &&
    latest !== current
  );
}

export async function checkForNewerBuild(): Promise<void> {
  try {
    if (BUILD_ID === 'dev') return;
    const base = import.meta.env.BASE_URL || '/';
    const res = await fetch(`${base}version.json`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as { buildId?: unknown };
    if (!shouldReloadForBuild(BUILD_ID, data.buildId)) return;
    // Reload at most once per build id, so a misconfigured deploy can
    // never loop the page.
    const key = `metjar-reloaded-for-${String(data.buildId)}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    window.location.reload();
  } catch {
    // Offline or blocked storage: keep running the current bundle.
  }
}

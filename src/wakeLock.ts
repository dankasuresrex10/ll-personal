export interface WakeLockController {
  acquire: () => Promise<void>;
  release: () => Promise<void>;
}

export function createWakeLockController(): WakeLockController {
  let sentinel: WakeLockSentinel | null = null;
  let pending: Promise<void> | null = null;
  let active = false;

  const acquire = () => {
    active = true;
    if (sentinel && !sentinel.released) return Promise.resolve();
    if (pending) return pending;
    pending = (async () => {
      try {
        const wl = navigator.wakeLock;
        if (!wl) return;
        const next = await wl.request('screen');
        if (!active) {
          await next.release().catch(() => {});
          return;
        }
        sentinel = next;
        sentinel.addEventListener('release', () => {
          if (sentinel === next) sentinel = null;
        });
      } catch {
        // Ignore if Wake Lock API is unsupported or denied
      } finally {
        pending = null;
      }
    })();
    return pending;
  };

  const release = async () => {
    active = false;
    const current = sentinel;
    sentinel = null;
    if (current && !current.released) {
      await current.release().catch(() => {});
    }
  };

  return { acquire, release };
}

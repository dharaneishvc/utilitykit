// Keeps the screen awake while a timer-style tool is open. Browsers drop the lock whenever the page is
// hidden, so it is requested again when the page becomes visible. Unsupported or refused: a silent no-op.

export function createWakeLock(nav = globalThis.navigator, doc = globalThis.document) {
  const supported = typeof nav?.wakeLock?.request === 'function';
  let wanted = false;
  let pending = false;
  let lock = null;

  async function request() {
    if (!wanted || pending || lock || doc.visibilityState !== 'visible') return;
    pending = true;
    try {
      const sentinel = await nav.wakeLock.request('screen');
      if (wanted) {
        lock = sentinel;
        sentinel.addEventListener('release', () => { if (lock === sentinel) lock = null; });
      } else {
        sentinel.release().catch(() => {}); // switched off while the request was in flight
      }
    } catch { /* refused (battery saver, policy): the tool itself keeps working */ } finally {
      pending = false;
    }
  }
  const onVisible = () => { if (doc.visibilityState === 'visible') request(); };

  return {
    supported,
    get active() { return lock !== null; },
    set(on) {
      if (!supported || on === wanted) return;
      wanted = on;
      if (on) {
        doc.addEventListener('visibilitychange', onVisible);
        request();
      } else {
        doc.removeEventListener('visibilitychange', onVisible);
        lock?.release().catch(() => {});
        lock = null;
      }
    },
  };
}

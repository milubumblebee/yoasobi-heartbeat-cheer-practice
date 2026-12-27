import { onMounted, onUnmounted, ref } from 'vue';

declare const __APP_VERSION__: string;
export const version = __APP_VERSION__;

export function useUpdate(pause: () => void) {
  const available = ref(false);
  const dismissed = ref(false);
  const busy = ref(false);
  const applying = ref(false);
  const status = ref('');
  const supported = import.meta.env.PROD && 'serviceWorker' in navigator;
  let registration: ServiceWorkerRegistration | undefined;
  let changed = false;
  let timer: number;
  let timeout: number;
  let disposed = false;

  function notify() {
    if (!available.value) dismissed.value = false;
    available.value = true;
    status.value = '新版本已就緒';
  }

  function onControllerChange() {
    // An update accepted in a different tab must not interrupt this session.
    changed = true;
    if (applying.value) location.reload();
    else notify();
  }

  function watchInstall() {
    const worker = registration?.installing;
    if (!worker) return;
    const updating = !!registration?.active;
    const onState = () => {
      if (disposed) return;
      if (worker.state === 'installed' && updating) notify();
      if (worker.state === 'redundant' && !registration?.waiting)
        status.value = '新版下載失敗，請稍後再試';
      if (worker.state === 'activated' && !updating)
        status.value = '目前已是最新版本';
      if (
        ['installed', 'activated', 'redundant'].includes(worker.state) &&
        (updating || worker.state !== 'installed')
      )
        worker.removeEventListener('statechange', onState);
    };
    worker.addEventListener('statechange', onState);
    onState();
  }

  async function check(manual = false) {
    if (!supported || busy.value || applying.value || disposed) return;
    if (registration?.waiting || changed) return notify();
    if (!navigator.onLine) {
      if (manual) status.value = '目前離線，請連線後再檢查';
      return;
    }
    busy.value = true;
    if (manual) status.value = '正在檢查更新…';
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.register('./sw.js', {
          scope: './',
          updateViaCache: 'none',
        });
        if (disposed) return;
        registration.addEventListener('updatefound', watchInstall);
        watchInstall();
      }
      // An existing registration can be returned before a network check.
      if (registration.active && !registration.installing && !registration.waiting)
        await registration.update();
      if (registration.waiting || changed) notify();
      else if (!available.value && manual)
        status.value = registration.installing ? '下載中…' : '目前已是最新版本';
    } catch {
      status.value = '無法檢查更新，請稍後再試';
    } finally {
      busy.value = false;
    }
  }

  function apply() {
    if (applying.value) return;
    if (changed) {
      pause();
      location.reload();
      return;
    }
    const worker = registration?.waiting;
    if (!worker) {
      available.value = false;
      void check(true);
      return;
    }
    pause();
    applying.value = true;
    status.value = '正在套用新版…';
    worker.postMessage({ type: 'SKIP_WAITING' });
    timeout = window.setTimeout(() => {
      applying.value = false;
      status.value = '更新逾時，請再試一次';
    }, 15000);
  }

  function checkVisible() {
    if (document.visibilityState === 'visible') void check();
  }
  onMounted(() => {
    if (!supported) return;
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      onControllerChange,
    );
    document.addEventListener('visibilitychange', checkVisible);
    window.addEventListener('online', checkVisible);
    timer = window.setInterval(checkVisible, 5 * 60 * 1000);
    void check();
  });
  onUnmounted(() => {
    disposed = true;
    if (!supported) return;
    clearInterval(timer);
    clearTimeout(timeout);
    registration?.removeEventListener('updatefound', watchInstall);
    navigator.serviceWorker.removeEventListener(
      'controllerchange',
      onControllerChange,
    );
    document.removeEventListener('visibilitychange', checkVisible);
    window.removeEventListener('online', checkVisible);
  });
  return {
    available,
    dismissed,
    busy,
    applying,
    status,
    supported,
    check,
    apply,
  };
}

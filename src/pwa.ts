/**
 * 새 서비스 워커가 넘겨받았을 때의 새로고침 규칙.
 * 이미 SW가 제어 중이던 페이지(hadController)만 새로고침한다(첫 설치에서는 하지 않음).
 * 모델이 열려 있으면 측정 중인 화면을 날리지 않도록 미루고, 모델이 없을 때 화면으로 돌아오면(visible) 한 번만 한다.
 * 미룬 채로 앱을 닫으면 다음 실행에서 새 버전이 열린다.
 * 미룬 동안에는 새 SW가 옛 해시의 워커·WASM을 캐시에서 지웠을 수 있으므로, 파일을 열려 하면(beforeOpen)
 * 먼저 새로고침하고 true를 돌려 열기를 그만두게 한다. 사용자는 새 버전에서 [열기]를 다시 누른다.
 */
export function updatePolicy(hadController: boolean, hasModel: () => boolean, reload: () => void) {
  let pending = false;
  let reloaded = false;
  const tryReload = () => {
    if (!pending || reloaded || hasModel()) return;
    reloaded = true;
    reload();
  };
  return {
    controllerChanged() {
      if (!hadController) return;
      pending = true;
      tryReload();
    },
    visible: tryReload,
    /** 파일을 열기 직전에 부른다. true면 새로고침 중이니 열지 말 것 */
    beforeOpen(): boolean {
      if (!pending) return false;
      if (!reloaded) {
        reloaded = true;
        reload();
      }
      return true;
    },
  };
}

const NOTICE_KEY = 'stp-viewer:updated-before-open';

/** 파일을 열려다 새 버전으로 새로고침했으면 true (한 번만). 저장소를 못 쓰면 false */
export function takeUpdateNotice(): boolean {
  try {
    const v = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
    return v === '1';
  } catch {
    return false;
  }
}

/**
 * 서비스 워커 등록 (빌드 결과에서만). 상대 경로라 하위 경로 배포에서도 동작한다.
 * 돌려준 beforeOpen()은 파일을 열기 전에 부른다 (true면 새로고침 중이니 열지 않는다).
 */
export function registerServiceWorker(hasModel: () => boolean): { beforeOpen(): boolean } {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return { beforeOpen: () => false };
  const policy = updatePolicy(!!navigator.serviceWorker.controller, hasModel, () => location.reload());
  const beforeOpen = () => {
    if (!policy.beforeOpen()) return false;
    try {
      sessionStorage.setItem(NOTICE_KEY, '1');
    } catch {
      /* 알림 없이 새로고침만 한다 */
    }
    return true;
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => policy.controllerChanged());
  let registration: ServiceWorkerRegistration | null = null;
  // 홈 화면 앱은 오래 열려 있으므로 다시 볼 때마다 새 버전을 확인한다
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    registration?.update().catch(() => {});
    policy.visible();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((r) => (registration = r))
      .catch(() => {});
  });
  return { beforeOpen };
}

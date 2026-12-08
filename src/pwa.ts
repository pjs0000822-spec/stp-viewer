/**
 * 새 서비스 워커가 넘겨받았을 때의 새로고침 규칙.
 * 이미 SW가 제어 중이던 페이지(hadController)만 새로고침한다(첫 설치에서는 하지 않음).
 * 모델이 열려 있으면 측정 중인 화면을 날리지 않도록 미루고, 모델이 없을 때 화면으로 돌아오면(visible) 한 번만 한다.
 * 미룬 채로 앱을 닫으면 다음 실행에서 새 버전이 열린다.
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
  };
}

/** 서비스 워커 등록 (빌드 결과에서만). 상대 경로라 하위 경로 배포에서도 동작한다. */
export function registerServiceWorker(hasModel: () => boolean): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const policy = updatePolicy(!!navigator.serviceWorker.controller, hasModel, () => location.reload());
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
}

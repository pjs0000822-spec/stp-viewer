/** 서비스 워커 등록 (빌드 결과에서만). 상대 경로라 하위 경로 배포에서도 동작한다. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // 이미 SW가 제어 중이던 페이지만, 새 SW가 넘겨받을 때 한 번 새로고침한다(첫 설치에서는 하지 않음).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => {});
  });
}

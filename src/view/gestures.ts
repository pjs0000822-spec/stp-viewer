import { Magnifier } from '../ui/magnifier';
import type { Viewer } from './scene';

export interface GestureHandlers {
  onTap(x: number, y: number): void
  onAimMove(x: number, y: number): void // 길게 눌러 끄는 중
  onAimEnd(x: number, y: number): void // 손을 뗌 → 선택
  onAimCancel(): void
}

const MOVE_PX = 8; // 이보다 움직이면 탭·조준이 아니라 끌기
// 탭: 8px 미만 이동, 조준이 시작되기 전(350ms 미만)에 뗌. 300~350ms 사이도 탭으로 본다(빈 구간 없음).
const AIM_MS = 350;

type Mode = 'pending' | 'rotate' | 'aim' | 'pinch' | 'ignore';
type Pt = { x: number; y: number };

/**
 * 한 손가락: 350ms 전에 뗀 탭 → onTap, 측정 중 350ms 유지 → 조준, 그 밖의 끌기 → 회전.
 * 두 손가락: 확대/이동. 측정 중이 아니면 탭·조준 없음. 조준 중에는 확대창을 띄운다.
 * 반환값은 해제 함수.
 */
export function attachGestures(
  canvas: HTMLElement, viewer: Viewer, isMeasuring: () => boolean, h: GestureHandlers,
): () => void {
  const pts = new Map<number, Pt>();
  let mode: Mode = 'ignore';
  let start: Pt = { x: 0, y: 0 };
  let startTime = 0;
  let last: Pt = { x: 0, y: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pinch: { center: Pt; dist: number } | null = null;
  let mag: Magnifier | null = null;
  let magAt: Pt | null = null; // 확대창이 떠 있는 손가락 위치
  const showMag = (p: Pt) => {
    if (!(canvas instanceof HTMLCanvasElement)) return;
    magAt = p;
    (mag ??= new Magnifier()).show(p.x, p.y, canvas);
  };
  const hideMag = () => {
    magAt = null;
    mag?.hide();
  };
  // 강조는 다음 프레임에 그려지므로, 화면을 다시 그린 뒤 확대창도 다시 그린다(한 프레임 늦은 모습 방지)
  const offRender = viewer.onRender(() => {
    if (magAt && mag && canvas instanceof HTMLCanvasElement) mag.show(magAt.x, magAt.y, canvas);
  });

  const local = (e: PointerEvent): Pt => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const clearTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const twoFinger = () => {
    const [a, b] = [...pts.values()] as [Pt, Pt];
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const cancelAim = () => {
    if (mode !== 'aim') return;
    hideMag();
    h.onAimCancel();
  };

  const down = (e: PointerEvent) => {
    canvas.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) {
      start = last = local(e);
      startTime = performance.now();
      mode = 'pending';
      clearTimer();
      if (isMeasuring()) {
        timer = setTimeout(() => {
          timer = undefined;
          if (mode !== 'pending' || !isMeasuring()) return;
          mode = 'aim';
          h.onAimMove(last.x, last.y);
          showMag(last);
        }, AIM_MS);
      }
    } else if (pts.size === 2) {
      clearTimer();
      cancelAim();
      mode = 'pinch';
      pinch = twoFinger();
    } else {
      clearTimer();
      cancelAim();
      mode = 'ignore';
    }
  };

  const move = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    if (mode === 'pending' && Math.hypot(p.x - start.x, p.y - start.y) >= MOVE_PX) {
      clearTimer();
      mode = 'rotate';
      last = start;
    }
    if (mode === 'rotate') {
      viewer.rotateBy(p.x - last.x, p.y - last.y);
      last = p;
    } else if (mode === 'aim') {
      last = p;
      h.onAimMove(p.x, p.y);
      showMag(p);
    } else if (mode === 'pinch' && pts.size === 2 && pinch) {
      const now = twoFinger();
      if (pinch.dist > 0 && now.dist > 0) viewer.zoomBy(now.dist / pinch.dist, now.center.x, now.center.y);
      viewer.panBy(now.center.x - pinch.center.x, now.center.y - pinch.center.y);
      pinch = now;
    } else if (mode === 'pending') {
      last = p;
    }
  };

  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.delete(e.pointerId);
    if (pts.size > 0) {
      // 손가락 하나가 남으면 손을 다 뗄 때까지 무시해 갑작스러운 회전을 막는다
      mode = 'ignore';
      pinch = null;
      return;
    }
    clearTimer();
    if (mode === 'pending' && isMeasuring() && performance.now() - startTime < AIM_MS) h.onTap(p.x, p.y);
    else if (mode === 'aim') {
      hideMag();
      h.onAimEnd(p.x, p.y);
    }
    mode = 'ignore';
  };

  const cancel = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    clearTimer();
    cancelAim();
    mode = 'ignore';
    pinch = null;
  };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    viewer.zoomBy(Math.exp(-e.deltaY * 0.001), e.clientX - r.left, e.clientY - r.top);
  };

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('wheel', wheel, { passive: false });
  return () => {
    clearTimer();
    cancelAim();
    offRender();
    mag?.destroy();
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', cancel);
    canvas.removeEventListener('wheel', wheel);
  };
}

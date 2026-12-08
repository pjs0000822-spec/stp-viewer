import { loadStep } from './io/loadStep';
import { makeContext, type ModelCtx } from './measure/context';
import { attachGestures } from './view/gestures';
import { Viewer } from './view/scene';

export type GestureLogEntry = { type: 'tap' | 'aimMove' | 'aimEnd' | 'aimCancel'; x: number; y: number };

declare global {
  interface Window {
    __stp?: {
      viewer: Viewer;
      ctx: ModelCtx | null;
      setMeasuring(on: boolean): void;
      gestureLog: GestureLogEntry[];
    }
  }
}

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <input type="file" data-testid="file-input" accept=".stp,.step,.STP,.STEP" />
  <div id="msg" role="status"></div>
  <canvas id="view" data-testid="view"></canvas>`;
const input = app.querySelector<HTMLInputElement>('input')!;
const msg = app.querySelector<HTMLDivElement>('#msg')!;
const canvas = app.querySelector<HTMLCanvasElement>('canvas')!;

const viewer = new Viewer(canvas);
let measuring = false;
const gestureLog: GestureLogEntry[] = [];
const hook: NonNullable<Window['__stp']> = {
  viewer,
  ctx: null,
  setMeasuring: (on) => { measuring = on; },
  gestureLog,
};
window.__stp = hook;

// Task 9에서 실제 측정 흐름으로 바꾼다. 지금은 테스트용 기록만 남긴다.
attachGestures(canvas, viewer, () => measuring, {
  onTap: (x, y) => gestureLog.push({ type: 'tap', x, y }),
  onAimMove: (x, y) => gestureLog.push({ type: 'aimMove', x, y }),
  onAimEnd: (x, y) => gestureLog.push({ type: 'aimEnd', x, y }),
  onAimCancel: () => gestureLog.push({ type: 'aimCancel', x: NaN, y: NaN }),
});

input.addEventListener('change', async () => {
  const file = input.files?.[0];
  if (!file) return;
  msg.textContent = '여는 중…';
  try {
    const ctx = makeContext(await loadStep(file));
    viewer.setModel(ctx);
    hook.ctx = ctx;
    msg.textContent = '';
  } catch (err) {
    msg.textContent = err instanceof Error ? err.message : String(err);
  }
});

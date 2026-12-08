import { loadStep } from './io/loadStep';
import { makeContext, type ModelCtx } from './measure/context';
import { Viewer } from './view/scene';

declare global {
  interface Window { __stp?: { viewer: Viewer; ctx: ModelCtx | null } }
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
const hook: NonNullable<Window['__stp']> = { viewer, ctx: null };
window.__stp = hook;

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

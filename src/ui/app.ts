import { bboxOf } from '../geom/mass';
import type { Pick, Vec3 } from '../geom/types';
import { isLoadCancelled, loadStep, SIZE_WARN_BYTES } from '../io/loadStep';
import { measureAngle } from '../measure/angle';
import { makeContext, type ModelCtx } from '../measure/context';
import { measureDiameter } from '../measure/diameter';
import { measureDistance } from '../measure/distance';
import { measureLength } from '../measure/length';
import { measureMass } from '../measure/mass';
import { measureThickness } from '../measure/thickness';
import type { MeasureResult } from '../measure/types';
import { Annotations } from '../view/annotations';
import { attachGestures } from '../view/gestures';
import { pickAt, type PickKinds } from '../view/picking';
import { Viewer } from '../view/scene';
import { createResults, formatResult, formatShort, skippedMessage } from './results';
import { createToolbar, type Tool } from './toolbar';

export type GestureLogEntry = { type: 'tap' | 'aimMove' | 'aimEnd' | 'aimCancel'; x: number; y: number };

/** 탭으로 측정하는 도구: 필요한 pick 수, 안내 문구, 측정 함수 */
const PICK_TOOLS: Record<Exclude<Tool, 'mass'>, { picks: number; hint: string[]; run(ctx: ModelCtx, p: Pick[], view: Vec3): MeasureResult }> = {
  distance: { picks: 2, hint: ['첫 번째 위치를 탭하세요', '두 번째 위치를 탭하세요'], run: (c, p) => measureDistance(c, p[0]!, p[1]!) },
  angle: { picks: 2, hint: ['첫 번째 위치를 탭하세요', '두 번째 위치를 탭하세요'], run: (c, p) => measureAngle(c, p[0]!, p[1]!) },
  diameter: { picks: 1, hint: ['원통 면이나 원 모서리를 탭하세요'], run: (c, p, view) => measureDiameter(c, p[0]!, view) },
  thickness: { picks: 1, hint: ['면을 탭하세요'], run: (c, p) => measureThickness(c, p[0]!) },
  length: { picks: 1, hint: ['모서리를 탭하세요'], run: (c, p) => measureLength(c, p[0]!) },
};

/** 도구별로 붙을 대상 (R13). 중량은 부품만 고르면 된다 */
const PICK_KINDS: Record<Tool, PickKinds> = {
  distance: 'all',
  diameter: 'diameter',
  thickness: 'face',
  length: 'edge',
  angle: 'angle',
  mass: 'face',
};

const MEASURE_FAILED = '측정할 수 없습니다';
const EMPTY_TAP = '형상을 탭하세요';
const EMPTY_TAP_MS = 1500;

const STORE_KEY = 'stp-viewer:material';

function loadMaterial(): { id: string; custom: string } | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.id === 'string' ? { id: v.id, custom: typeof v.custom === 'string' ? v.custom : '' } : null;
  } catch {
    return null;
  }
}

function saveMaterial(id: string, custom: string): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ id, custom }));
  } catch {
    /* 저장할 수 없으면 기억하지 않는다 */
  }
}

export interface AppOptions {
  /** 파일을 열기 전에 부른다. true면 열지 않는다 (서비스 워커 업데이트로 새로고침 중) */
  beforeOpen?(): boolean;
  /** 처음 화면 안내 대신 보일 문구 */
  notice?: string;
}

/** 화면 전체를 만들고 측정 흐름을 잇는다 */
export function createApp(root: HTMLElement, opts: AppOptions = {}) {
  root.classList.add('app');
  const toolbar = createToolbar({
    onFile: (f) => openFile(f),
    beforeOpen: opts.beforeOpen,
    onFit: () => viewer.fit(),
    onView: (v) => viewer.setView(v),
    onTool: (t) => selectTool(t),
  });
  const results = createResults({
    onUndo: () => undo(),
    onClear: () => clearAll(),
    onMaterial: () => {
      const m = results.material();
      saveMaterial(m.id, m.custom);
      showMass();
    },
  });

  const stage = document.createElement('main');
  stage.className = 'stage';
  stage.innerHTML = `
    <canvas data-testid="view"></canvas>
    <div class="overlay"></div>
    <div class="loading" data-testid="loading" role="status" hidden><span class="spinner"></span>여는 중…</div>
    <div class="empty-hint" data-testid="empty-hint">[열기]를 눌러 STP 파일을 고르세요</div>`;
  const canvas = stage.querySelector('canvas')!;
  const overlay = stage.querySelector<HTMLDivElement>('.overlay')!;
  const loading = stage.querySelector<HTMLDivElement>('.loading')!;
  const emptyHint = stage.querySelector<HTMLDivElement>('.empty-hint')!;
  if (opts.notice) emptyHint.textContent = opts.notice;
  stage.appendChild(toolbar.side);

  const banner = document.createElement('div');
  banner.className = 'error-banner';
  banner.dataset.testid = 'error-banner';
  banner.setAttribute('role', 'alert');
  banner.hidden = true;
  banner.innerHTML = '<span class="error-text"></span><button type="button" aria-label="닫기">닫기</button>';
  banner.querySelector('button')!.addEventListener('click', () => (banner.hidden = true));
  const showError = (msg: string | null) => {
    banner.hidden = msg === null;
    banner.querySelector('.error-text')!.textContent = msg ?? '';
  };

  const warn = document.createElement('div');
  warn.className = 'dialog-backdrop';
  warn.hidden = true;
  warn.innerHTML = `
    <div class="dialog" data-testid="size-warning" role="alertdialog" aria-modal="true">
      <p class="dialog-text"></p>
      <div class="dialog-actions">
        <button type="button" data-testid="size-cancel">취소</button>
        <button type="button" class="primary" data-testid="size-continue">계속</button>
      </div>
    </div>`;

  stage.appendChild(banner);
  root.replaceChildren(toolbar.top, stage, results.el, toolbar.tools, warn);

  const viewer = new Viewer(canvas);
  const annotations = new Annotations(viewer, overlay);

  let ctx: ModelCtx | null = null;
  let measuring = false;
  let picks: Pick[] = [];
  let massPart: number | null = null;
  const gestureLog: GestureLogEntry[] = [];

  const stored = loadMaterial();
  if (stored) results.setMaterial(stored.id, stored.custom);

  // ── 측정 흐름 ──────────────────────────────────────────────
  const tool = () => toolbar.tool();
  const setMeasuring = (on: boolean) => {
    measuring = on;
  };
  /** 중량은 부품이 둘 이상일 때만 부품을 탭한다 */
  const toolMeasures = (t: Tool | null) => t !== null && (t !== 'mass' || (ctx?.parts.length ?? 0) >= 2);

  function hint(): string {
    const t = tool();
    if (!t || t === 'mass') return '';
    const pt = PICK_TOOLS[t];
    return pt.hint[Math.min(picks.length, pt.hint.length - 1)]!;
  }

  function showMass(): void {
    if (tool() !== 'mass') return;
    if (!ctx) {
      results.setMeasure('');
      return;
    }
    const { density } = results.material();
    const total = measureMass(ctx, density);
    const lines = [formatResult(total)];
    if (total.ok && massPart !== null && ctx.parts.length >= 2) {
      lines.push(`선택 부품: ${formatResult(measureMass(ctx, density, massPart))}`);
    }
    results.setMeasure(lines);
  }

  function resetPicks(): void {
    picks = [];
    annotations.setPending([]);
    annotations.setHighlight(null, null);
  }

  function selectTool(t: Tool | null): void {
    resetPicks();
    massPart = null;
    setMeasuring(toolMeasures(t));
    results.showMaterial(t === 'mass');
    if (t === 'mass') showMass();
    else results.setMeasure(hint());
  }

  function commit(pick: Pick | null): void {
    annotations.setHighlight(null, null);
    const t = tool();
    if (!ctx || !t) return;
    // 빈 곳: 안내를 잠깐 보이고 원래 문구(진행 안내나 마지막 결과)로 되돌린다
    if (!pick) {
      results.flash(EMPTY_TAP, EMPTY_TAP_MS);
      return;
    }
    if (t === 'mass') {
      massPart = pick.part;
      showMass();
      return;
    }
    const pt = PICK_TOOLS[t];
    picks.push(pick);
    if (picks.length < pt.picks) {
      annotations.setPending(picks.map((p) => p.point));
      results.setMeasure(hint());
      return;
    }
    const r = pt.run(ctx, picks, viewer.rayAt(0, 0).dir);
    resetPicks();
    results.setMeasure(formatResult(r));
    // 지름·R은 글자가 구멍을 가리지 않게 테두리 점(anchors[1]) 옆에
    if (r.ok && r.values[0]) annotations.add(r.anchors, formatShort(r.values[0]), t === 'diameter' ? r.anchors[1] : undefined);
  }

  function undo(): void {
    if (picks.length) {
      picks.pop();
      annotations.setPending(picks.map((p) => p.point));
    } else {
      annotations.removeLast();
    }
    if (tool() === 'mass') showMass();
    else results.setMeasure(hint());
  }

  function clearAll(): void {
    resetPicks();
    annotations.clear();
    massPart = null;
    if (tool() === 'mass') showMass();
    else results.setMeasure(hint());
  }

  const pickScreen = (x: number, y: number): Pick | null =>
    ctx ? pickAt(ctx, viewer.rayAt(x, y), (p) => viewer.project(p), x, y, PICK_KINDS[tool() ?? 'distance']) : null;

  // 조준 중 강조: pickAt은 삼각형 수에 비례하므로 한 프레임에 한 번만
  let aim: { x: number; y: number } | null = null;
  let aimFrame = 0;
  const cancelAimFrame = () => {
    if (aimFrame) cancelAnimationFrame(aimFrame);
    aimFrame = 0;
  };

  const log = (e: GestureLogEntry) => {
    gestureLog.push(e);
    if (gestureLog.length > 500) gestureLog.splice(0, gestureLog.length - 500); // 테스트용 기록이 끝없이 쌓이지 않게
  };
  /** 고르고 측정한다. 계산 중 예외가 나도 조용히 멈추지 않고 이유를 보인다 */
  const commitAt = (x: number, y: number) => {
    try {
      commit(pickScreen(x, y));
    } catch {
      resetPicks();
      results.setMeasure(MEASURE_FAILED);
    }
  };

  attachGestures(canvas, viewer, () => measuring, {
    onTap: (x, y) => {
      log({ type: 'tap', x, y });
      commitAt(x, y);
    },
    onAimMove: (x, y) => {
      log({ type: 'aimMove', x, y });
      aim = { x, y };
      if (aimFrame) return;
      aimFrame = requestAnimationFrame(() => {
        aimFrame = 0;
        try {
          if (aim) annotations.setHighlight(ctx, pickScreen(aim.x, aim.y));
        } catch {
          annotations.setHighlight(null, null); // 강조만 못 할 뿐, 떼면 commitAt이 이유를 보인다
        }
      });
    },
    onAimEnd: (x, y) => {
      log({ type: 'aimEnd', x, y });
      cancelAimFrame();
      aim = null;
      commitAt(x, y);
    },
    onAimCancel: () => {
      log({ type: 'aimCancel', x: NaN, y: NaN });
      cancelAimFrame();
      aim = null;
      annotations.setHighlight(null, null);
    },
  });

  // ── 파일 열기 ──────────────────────────────────────────────
  const askLarge = (file: File) =>
    new Promise<boolean>((resolve) => {
      warn.querySelector('.dialog-text')!.textContent =
        `파일이 큽니다 (${(file.size / 1024 / 1024).toFixed(1)} MB). 여는 데 오래 걸리거나 실패할 수 있습니다. 계속할까요?`;
      warn.hidden = false;
      const done = (ok: boolean) => {
        warn.hidden = true;
        resolve(ok);
      };
      warn.querySelector<HTMLButtonElement>('[data-testid=size-continue]')!.onclick = () => done(true);
      warn.querySelector<HTMLButtonElement>('[data-testid=size-cancel]')!.onclick = () => done(false);
    });

  let loadSeq = 0;
  async function openFile(file: File): Promise<void> {
    if (file.size > SIZE_WARN_BYTES && !(await askLarge(file))) return;
    const seq = ++loadSeq;
    showError(null);
    loading.hidden = false;
    try {
      const next = makeContext(await loadStep(file));
      if (seq !== loadSeq) return;
      ctx = next;
      hook.ctx = next;
      viewer.setModel(next);
      toolbar.setFileName(file.name);
      emptyHint.hidden = true;
      results.setBbox(next.parts.length ? bboxOf(next.parts.map((p) => p.part)).size : null);
      annotations.clear();
      selectTool(tool());
      showError(skippedMessage(next.model.skipped));
    } catch (err) {
      // 새 파일을 열어 이전 읽기를 그만둔 것은 알리지 않는다
      if (seq !== loadSeq || isLoadCancelled(err)) return;
      showError(err instanceof Error ? err.message : String(err)); // 이전 모델은 그대로 둔다
    } finally {
      if (seq === loadSeq) loading.hidden = true;
    }
  }

  const hook = {
    viewer,
    ctx: null as ModelCtx | null,
    annotations,
    setMeasuring,
    isMeasuring: () => measuring,
    gestureLog,
    openFile,
  };
  return hook;
}

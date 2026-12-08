import { formatValue, MATERIALS } from '../measure/format';
import type { MeasureResult, Value } from '../measure/types';

/** 값 하나를 접두와 함께: 지름 → "Ø8.00 mm", R → "R5.00 mm", 그 밖 → "60.00 mm" */
export function formatShort(v: Value): string {
  const text = formatValue(v);
  const prefix = v.label === '지름' ? 'Ø' : v.label === 'R' ? 'R' : '';
  if (!prefix) return text;
  return text.startsWith('약 ') ? `약 ${prefix}${text.slice(2)}` : `${prefix}${text}`;
}

/** "라벨 값"을 " · "로 잇는다. R은 접두가 곧 라벨이라 "R5.00 mm"만. 실패는 이유 그대로. */
export function formatResult(r: MeasureResult): string {
  if (!r.ok) return r.reason;
  return r.values.map((v) => (v.label === 'R' ? formatShort(v) : `${v.label} ${formatShort(v)}`)).join(' · ');
}

/** 읽지 못하고 건너뛴 부품이 있을 때의 안내. 없으면 null */
export function skippedMessage(n: number | undefined): string | null {
  return n ? `일부 부품을 읽지 못했습니다 (${n}개). 전체 크기·중량에서 빠집니다` : null;
}

export function formatBbox(size: readonly number[]): string {
  return `전체 ${size.map((s) => s.toFixed(2)).join(' × ')} mm`;
}

export interface ResultsPanel {
  readonly el: HTMLElement;
  setBbox(size: readonly number[] | null): void;
  /** 한 줄 또는 여러 줄(배열) */
  setMeasure(text: string | string[]): void;
  /** 잠깐(ms) text를 보이고 원래 문구로 되돌린다. 그 사이 setMeasure가 불리면 되돌리지 않는다 */
  flash(text: string, ms: number): void;
  /** 중량 도구에서만 재질·밀도 보이기 */
  showMaterial(on: boolean): void;
  /** density: 직접 입력이 비었거나 숫자가 아니면 NaN. custom: 직접 입력 칸의 글자 */
  material(): { id: string; density: number; custom: string };
  setMaterial(id: string, customDensity: string): void;
}

/** 결과 줄: 전체 크기, 현재 측정, 되돌리기·지우기, 재질·밀도 */
export function createResults(h: { onUndo(): void; onClear(): void; onMaterial(): void }): ResultsPanel {
  const el = document.createElement('section');
  el.className = 'results';
  el.innerHTML = `
    <div class="results-text">
      <div class="result-bbox" data-testid="result-bbox"></div>
      <div class="result-measure" data-testid="result-measure" role="status" aria-live="polite"></div>
      <div class="material" hidden>
        <label>재질
          <select data-testid="material-select">
            ${MATERIALS.map((m) => `<option value="${m.id}">${m.name}${m.density ? ` (${m.density.toFixed(2)})` : ''}</option>`).join('')}
          </select>
        </label>
        <label>밀도
          <input data-testid="density-input" type="number" inputmode="decimal" min="0" step="any" />
          <span class="unit">g/cm³</span>
        </label>
      </div>
    </div>
    <div class="results-actions">
      <button type="button" data-testid="btn-undo">되돌리기</button>
      <button type="button" data-testid="btn-clear">지우기</button>
    </div>`;
  const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const bbox = q<HTMLDivElement>('[data-testid=result-bbox]');
  const measure = q<HTMLDivElement>('[data-testid=result-measure]');
  const box = q<HTMLDivElement>('.material');
  const select = q<HTMLSelectElement>('select');
  const density = q<HTMLInputElement>('input');
  let custom = '';
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  let flashSaved: Node[] | null = null; // 잠깐 보이기 전의 문구
  const stopFlash = () => {
    if (flashTimer !== undefined) clearTimeout(flashTimer);
    flashTimer = undefined;
    flashSaved = null;
  };
  const render = (lines: string[]) =>
    measure.replaceChildren(...lines.map((t) => Object.assign(document.createElement('div'), { textContent: t })));

  const syncDensity = () => {
    const m = MATERIALS.find((x) => x.id === select.value);
    const fixed = m?.density ?? null;
    density.disabled = fixed !== null;
    density.value = fixed !== null ? fixed.toFixed(2) : custom;
  };
  syncDensity();

  q('[data-testid=btn-undo]').addEventListener('click', () => h.onUndo());
  q('[data-testid=btn-clear]').addEventListener('click', () => h.onClear());
  select.addEventListener('change', () => {
    syncDensity();
    h.onMaterial();
  });
  density.addEventListener('input', () => {
    if (density.disabled) return;
    custom = density.value;
    h.onMaterial();
  });

  return {
    el,
    setBbox(size) {
      bbox.textContent = size ? formatBbox(size) : '';
    },
    setMeasure(text) {
      stopFlash();
      render(Array.isArray(text) ? text : [text]);
    },
    flash(text, ms) {
      const saved = flashSaved ?? [...measure.childNodes];
      stopFlash();
      flashSaved = saved;
      render([text]);
      flashTimer = setTimeout(() => {
        measure.replaceChildren(...saved);
        stopFlash();
      }, ms);
    },
    showMaterial(on) {
      box.hidden = !on;
    },
    material() {
      const m = MATERIALS.find((x) => x.id === select.value);
      return { id: select.value, density: m?.density ?? (custom.trim() === '' ? NaN : Number(custom)), custom };
    },
    setMaterial(id, customDensity) {
      if (MATERIALS.some((m) => m.id === id)) select.value = id;
      custom = customDensity;
      syncDensity();
    },
  };
}

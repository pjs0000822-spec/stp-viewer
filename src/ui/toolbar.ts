import type { StdView } from '../view/scene';

export type Tool = 'distance' | 'diameter' | 'thickness' | 'length' | 'angle' | 'mass';

export const TOOLS: { id: Tool; name: string }[] = [
  { id: 'distance', name: '거리' },
  { id: 'diameter', name: '지름·R' },
  { id: 'thickness', name: '두께' },
  { id: 'length', name: '길이' },
  { id: 'angle', name: '각도' },
  { id: 'mass', name: '중량' },
];

const VIEWS: { id: StdView; name: string }[] = [
  { id: 'front', name: '정면' },
  { id: 'top', name: '윗면' },
  { id: 'right', name: '우측면' },
  { id: 'iso', name: '입체' },
];

export interface ToolbarHandlers {
  onFile(file: File): void;
  /** 파일 고르기 전·고른 뒤 부른다. true면 (새 버전으로 새로고침 중이라) 열지 않는다 */
  beforeOpen?(): boolean;
  onFit(): void;
  onView(v: StdView): void;
  onTool(t: Tool | null): void;
}

/** 위: 파일 이름과 [열기]. 3D 화면 오른쪽: [맞춤] [방향]. 맨 아래: 측정 도구. */
export function createToolbar(h: ToolbarHandlers) {
  const top = document.createElement('header');
  top.className = 'topbar';
  top.innerHTML = `
    <span class="file-name" data-testid="file-name"></span>
    <button type="button" class="primary" data-testid="btn-open">열기</button>
    <input type="file" data-testid="file-input" accept=".stp,.step,.STP,.STEP" hidden />`;
  const fileName = top.querySelector<HTMLSpanElement>('.file-name')!;
  const input = top.querySelector<HTMLInputElement>('input')!;
  top.querySelector('button')!.addEventListener('click', () => {
    if (h.beforeOpen?.()) return;
    input.click();
  });
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    input.value = ''; // 같은 파일을 다시 골라도 change가 오도록
    // 고르는 동안 새 버전이 들어왔으면 옛 워커를 만들지 않고 새로고침한다 (다시 열어 달라고 알린다)
    if (f && !h.beforeOpen?.()) h.onFile(f);
  });

  const side = document.createElement('div');
  side.className = 'side-buttons';
  side.innerHTML = `
    <button type="button" data-testid="btn-fit">맞춤</button>
    <button type="button" data-testid="btn-views" aria-haspopup="true" aria-expanded="false">방향</button>
    <div class="views-menu" role="menu" hidden>
      ${VIEWS.map((v) => `<button type="button" role="menuitem" data-testid="view-${v.id}" data-view="${v.id}">${v.name}</button>`).join('')}
    </div>`;
  const viewsBtn = side.querySelector<HTMLButtonElement>('[data-testid=btn-views]')!;
  const menu = side.querySelector<HTMLDivElement>('.views-menu')!;
  const setMenu = (open: boolean) => {
    menu.hidden = !open;
    viewsBtn.setAttribute('aria-expanded', String(open));
  };
  side.querySelector('[data-testid=btn-fit]')!.addEventListener('click', () => h.onFit());
  viewsBtn.addEventListener('click', () => setMenu(menu.hidden === true));
  menu.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-view]');
    if (!b) return;
    setMenu(false);
    h.onView(b.dataset.view as StdView);
  });

  const tools = document.createElement('nav');
  tools.className = 'tools';
  tools.innerHTML = TOOLS.map(
    (t) => `<button type="button" data-testid="tool-${t.id}" data-tool="${t.id}" aria-pressed="false">${t.name}</button>`,
  ).join('');
  let current: Tool | null = null;
  const setTool = (t: Tool | null) => {
    current = t;
    for (const b of tools.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
  };
  tools.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tool]');
    if (!b) return;
    const t = b.dataset.tool as Tool;
    setTool(current === t ? null : t); // 다시 누르면 해제
    h.onTool(current);
  });

  return {
    top,
    side,
    tools,
    setFileName(name: string) {
      fileName.textContent = name;
    },
    tool: () => current,
  };
}

const SIZE = 120; // 지름(px)
const ZOOM = 2;
const OFFSET = 80; // 손가락 위쪽 거리(px)

/** 길게 눌러 조준할 때 손가락 위에 뜨는 2배 확대창 */
export class Magnifier {
  private readonly el: HTMLCanvasElement;

  constructor(parent: HTMLElement = document.body) {
    const el = document.createElement('canvas');
    el.dataset.testid = 'magnifier';
    Object.assign(el.style, {
      position: 'fixed',
      width: `${SIZE}px`,
      height: `${SIZE}px`,
      borderRadius: '50%',
      border: '2px solid #1b2430',
      boxSizing: 'border-box',
      boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      pointerEvents: 'none',
      zIndex: '10',
      display: 'none',
    });
    parent.appendChild(el);
    this.el = el;
  }

  /** (x, y)는 source 캔버스 기준 CSS 좌표 */
  show(x: number, y: number, source: HTMLCanvasElement): void {
    const rect = source.getBoundingClientRect();
    const el = this.el;
    // 기본은 손가락 위. 위쪽 끝에 가까우면 손가락 아래로 뒤집고, 화면 안으로 가둔다.
    const fx = rect.left + x;
    const fy = rect.top + y;
    let top = fy - OFFSET - SIZE / 2;
    if (top < 0) top = fy + OFFSET - SIZE / 2;
    const clamp = (v: number, hi: number) => Math.min(Math.max(v, 0), Math.max(0, hi));
    el.style.left = `${clamp(fx - SIZE / 2, window.innerWidth - SIZE)}px`;
    el.style.top = `${clamp(top, window.innerHeight - SIZE)}px`;
    el.style.display = 'block';

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(SIZE * dpr);
    if (el.width !== px) el.width = el.height = px;
    const g = el.getContext('2d');
    if (!g) return;
    const sx = source.width / Math.max(1, rect.width);
    const sy = source.height / Math.max(1, rect.height);
    const half = SIZE / ZOOM / 2; // 원본에서 잘라 올 영역의 절반(CSS px)
    g.fillStyle = '#eceff3';
    g.fillRect(0, 0, px, px);
    g.drawImage(source, (x - half) * sx, (y - half) * sy, 2 * half * sx, 2 * half * sy, 0, 0, px, px);
    // 가운데 십자선
    const c = px / 2;
    g.strokeStyle = '#d0342c';
    g.lineWidth = Math.max(1, dpr);
    g.beginPath();
    g.moveTo(c - 10 * dpr, c);
    g.lineTo(c + 10 * dpr, c);
    g.moveTo(c, c - 10 * dpr);
    g.lineTo(c, c + 10 * dpr);
    g.stroke();
  }

  hide(): void {
    this.el.style.display = 'none';
  }

  destroy(): void {
    this.el.remove();
  }
}

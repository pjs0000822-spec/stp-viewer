import * as THREE from 'three';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from '../measure/context';
import type { Viewer } from './scene';

const MEASURE_COLOR = 0xd0342c;
const PENDING_COLOR = 0x1f6feb;
const SNAP_COLOR = 0xff8c00;

let dotTexture: THREE.Texture | null = null;
/** 둥근 점 모양 (Points 기본은 네모) */
function dot(): THREE.Texture {
  if (dotTexture) return dotTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#000';
  g.lineWidth = 6;
  g.stroke();
  return (dotTexture = new THREE.CanvasTexture(c));
}

/** 화면 위에 늘 보이게(깊이 무시) 그리는 점들 */
function points(pts: Vec3[], color: number, size: number): THREE.Points {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
  const mat = new THREE.PointsMaterial({
    color, size, sizeAttenuation: false, map: dot(), alphaTest: 0.5, depthTest: false, transparent: true,
  });
  const p = new THREE.Points(geo, mat);
  p.renderOrder = 20;
  return p;
}

function segments(pts: Vec3[], color: number): THREE.LineSegments {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
  const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
  l.renderOrder = 10;
  return l;
}

function dispose(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    m.geometry?.dispose();
    (m.material as THREE.Material | undefined)?.dispose();
  });
}

interface Item { obj: THREE.Object3D; label: HTMLDivElement | null; at: Vec3 }

/**
 * 측정 표시: anchors(2개씩 한 선)를 선으로, 대표값을 글자로.
 * 진행 중인 pick 점과 조준 중 붙을 대상 강조도 여기서 그린다.
 * 글자는 HTML(overlay)에 두고 다시 그릴 때마다 위치를 옮긴다.
 */
export class Annotations {
  private readonly root = new THREE.Group();
  private readonly items: Item[] = [];
  private pending: THREE.Object3D | null = null;
  private highlight: THREE.Object3D | null = null;

  constructor(private readonly viewer: Viewer, private readonly overlay: HTMLElement) {
    viewer.scene.add(this.root);
    viewer.onRender(() => this.layout());
  }

  /** 측정 하나 추가. 글자는 labelAt(없으면 첫 선의 가운데) 오른쪽 위에 */
  add(anchors: Vec3[], text: string, labelAt?: Vec3): void {
    const g = new THREE.Group();
    const pairs = anchors.length - (anchors.length % 2);
    if (pairs >= 2) g.add(segments(anchors.slice(0, pairs), MEASURE_COLOR));
    if (anchors.length) g.add(points(anchors, MEASURE_COLOR, 8));
    this.root.add(g);
    let at: Vec3 = labelAt ?? anchors[0] ?? [0, 0, 0];
    if (!labelAt && anchors.length >= 2) {
      const [a, b] = anchors as [Vec3, Vec3];
      at = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    }
    let label: HTMLDivElement | null = null;
    if (anchors.length) {
      label = document.createElement('div');
      label.className = 'annotation-label';
      label.dataset.testid = 'annotation-label';
      label.textContent = text;
      this.overlay.appendChild(label);
    }
    this.items.push({ obj: g, label, at });
    this.viewer.requestRender();
  }

  removeLast(): void {
    const it = this.items.pop();
    if (!it) return;
    this.root.remove(it.obj);
    dispose(it.obj);
    it.label?.remove();
    this.viewer.requestRender();
  }

  clear(): void {
    while (this.items.length) this.removeLast();
    this.setPending([]);
    this.setHighlight(null, null);
  }

  count(): number {
    return this.items.length;
  }

  /** 측정이 끝나기 전에 고른 점들 */
  setPending(pts: Vec3[]): void {
    if (this.pending) {
      this.root.remove(this.pending);
      dispose(this.pending);
      this.pending = null;
    }
    if (pts.length) this.root.add((this.pending = points(pts, PENDING_COLOR, 12)));
    this.viewer.requestRender();
  }

  /** 조준 중 붙을 대상: 꼭짓점은 점, 모서리는 선, 면은 면 전체를 칠한다 */
  setHighlight(ctx: ModelCtx | null, pick: Pick | null): void {
    if (this.highlight) {
      this.root.remove(this.highlight);
      dispose(this.highlight);
      this.highlight = null;
    }
    if (ctx && pick) {
      const g = new THREE.Group();
      const pc = ctx.parts[pick.part];
      if (pc && pick.type === 'edge') {
        const e = pc.topo.edges[pick.edge];
        if (e) {
          const pts = e.closed ? [...e.points, e.points[0]!] : e.points;
          const seg: Vec3[] = [];
          for (let i = 0; i + 1 < pts.length; i++) seg.push(pts[i]!, pts[i + 1]!);
          g.add(segments(seg, SNAP_COLOR));
        }
      } else if (pc && pick.type === 'face') {
        const range = pc.part.faces[pick.face];
        if (range) {
          const { positions: P, indices: I } = pc.part;
          const tri: number[] = [];
          for (let t = range.first; t <= range.last; t++) {
            for (let k = 0; k < 3; k++) {
              const i = I[3 * t + k]!;
              tri.push(P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!);
            }
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3));
          const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: SNAP_COLOR, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
          }));
          m.renderOrder = 5;
          g.add(m);
        }
      }
      g.add(points([pick.point], SNAP_COLOR, 14));
      this.root.add((this.highlight = g));
    }
    this.viewer.requestRender();
  }

  private layout(): void {
    const w = this.overlay.clientWidth;
    const h = this.overlay.clientHeight;
    for (const it of this.items) {
      if (!it.label) continue;
      const s = this.viewer.project(it.at);
      const inside = s.x >= 0 && s.y >= 0 && s.x <= w && s.y <= h;
      it.label.style.display = inside ? '' : 'none';
      it.label.style.transform = `translate(${s.x}px, ${s.y}px) translate(6px, calc(-100% - 6px))`;
    }
  }
}

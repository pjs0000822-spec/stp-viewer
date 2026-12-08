import * as THREE from 'three';
import type { ModelCtx } from '../measure/context';
import type { Vec3 } from '../geom/types';

export type StdView = 'front' | 'top' | 'right' | 'iso';

const BACKGROUND = 0xeceff3;
const DEFAULT_GRAY: [number, number, number] = [0.72, 0.74, 0.78];
const FIT_MARGIN = 1.12;
const ASPECT_REFIT = 1.3; // 화면 비율이 이만큼 바뀌면 다시 맞춤

/** 직교 투영 3D 화면. Z가 위쪽. 변화가 있을 때만 다시 그린다. */
export class Viewer {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly model = new THREE.Group();
  private readonly canvas: HTMLCanvasElement;
  private target = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private halfHeight = 100; // 화면 세로 절반에 해당하는 월드 길이(mm)
  private radius = 100;
  private box = new THREE.Box3();
  private width = 1;
  private height = 1;
  private pending = false;
  private readonly renderListeners: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(BACKGROUND, 1);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    this.scene.add(this.camera);
    this.scene.add(this.model);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const light = new THREE.DirectionalLight(0xffffff, 2.2);
    light.position.set(0.4, 0.6, 1); // 카메라 기준: 카메라와 함께 움직인다
    this.camera.add(light);
    // target이 장면에 없으면 방향이 갱신되지 않는다: 카메라 앞(0,0,-1)에 붙여 함께 움직인다
    light.target.position.set(0, 0, -1);
    this.camera.add(light.target);
    this.setOrientation('iso');
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  setModel(ctx: ModelCtx): void {
    for (const child of [...this.model.children]) {
      this.model.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose();
      });
    }
    const edgePts: number[] = [];
    this.box.makeEmpty();
    for (const pc of ctx.parts) {
      const part = pc.part;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(part.positions);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      this.box.union(geo.boundingBox!);
      const [r, g, b] = part.color ?? DEFAULT_GRAY;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
        flatShading: true,
        roughness: 0.8,
        metalness: 0.05,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      this.model.add(new THREE.Mesh(geo, mat));
      for (const e of pc.topo.edges) {
        const pts = e.closed ? [...e.points, e.points[0]!] : e.points;
        for (let i = 0; i + 1 < pts.length; i++) edgePts.push(...pts[i]!, ...pts[i + 1]!);
      }
    }
    if (edgePts.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgePts), 3));
      this.model.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1b2430 })));
    }
    this.fit();
  }

  fit(): void {
    if (this.box.isEmpty()) {
      this.target.set(0, 0, 0);
      this.radius = 100;
      this.halfHeight = 100;
      this.updateCamera();
      return;
    }
    this.box.getCenter(this.target);
    this.radius = Math.max(this.box.getSize(new THREE.Vector3()).length() / 2, 1e-3);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    let halfW = 0;
    let halfH = 0;
    const { min, max } = this.box;
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).sub(this.target);
      halfW = Math.max(halfW, Math.abs(d.dot(right)));
      halfH = Math.max(halfH, Math.abs(d.dot(up)));
    }
    const aspect = this.width / this.height;
    this.halfHeight = Math.max(halfH, halfW / aspect, 1e-3) * FIT_MARGIN;
    this.updateCamera();
  }

  setView(v: StdView): void {
    this.setOrientation(v);
    this.fit();
  }

  project(p: Vec3): { x: number; y: number } {
    const v = new THREE.Vector3(...p).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  rayAt(x: number, y: number): { origin: Vec3; dir: Vec3 } {
    const ndcX = (x / this.width) * 2 - 1;
    const ndcY = 1 - (y / this.height) * 2;
    const o = new THREE.Vector3(ndcX, ndcY, -1).unproject(this.camera);
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat);
    return { origin: [o.x, o.y, o.z], dir: [d.x, d.y, d.z] };
  }

  requestRender(): void {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      this.renderer.render(this.scene, this.camera);
      for (const f of this.renderListeners) f();
    });
  }

  /** 다시 그릴 때마다(카메라가 바뀌었을 수 있음) 불린다. 화면 위 글자·확대창 갱신용. 반환값은 해제 함수 */
  onRender(f: () => void): () => void {
    this.renderListeners.push(f);
    return () => {
      const i = this.renderListeners.indexOf(f);
      if (i >= 0) this.renderListeners.splice(i, 1);
    };
  }

  rotateBy(dx: number, dy: number): void {
    const k = 0.008;
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -dx * k);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const pitch = new THREE.Quaternion().setFromAxisAngle(right, -dy * k);
    this.quat.premultiply(pitch).premultiply(yaw).normalize();
    this.updateCamera();
  }

  panBy(dx: number, dy: number): void {
    const perPx = (2 * this.halfHeight) / this.height;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    this.target.addScaledVector(right, -dx * perPx).addScaledVector(up, dy * perPx);
    this.updateCamera();
  }

  /** 커서(cx, cy) 아래의 점이 움직이지 않도록 확대/축소 */
  zoomBy(factor: number, cx: number, cy: number): void {
    if (!(factor > 0)) return;
    const before = this.rayAt(cx, cy).origin;
    const lo = this.radius * 1e-3;
    const hi = this.radius * 20;
    this.halfHeight = Math.min(hi, Math.max(lo, this.halfHeight / factor));
    this.updateCamera();
    const after = this.rayAt(cx, cy).origin;
    // 두 원점은 깊이가 다른 near 평면 위에 있으므로 보는 방향 성분은 버린다: target의 깊이는 그대로
    const delta = new THREE.Vector3(before[0] - after[0], before[1] - after[1], before[2] - after[2]);
    const view = new THREE.Vector3(0, 0, -1).applyQuaternion(this.quat);
    delta.addScaledVector(view, -delta.dot(view));
    this.target.add(delta);
    this.updateCamera();
  }

  private setOrientation(v: StdView): void {
    const dirs: Record<StdView, [Vec3, Vec3]> = {
      // [카메라가 있는 방향(바라보는 점에서), 화면 위쪽]
      front: [[0, -1, 0], [0, 0, 1]],
      top: [[0, 0, 1], [0, 1, 0]],
      right: [[1, 0, 0], [0, 0, 1]],
      iso: [[1, -1, 1], [0, 0, 1]],
    };
    const [from, up] = dirs[v];
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...from), new THREE.Vector3(), new THREE.Vector3(...up));
    this.quat.setFromRotationMatrix(m);
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const oldAspect = this.width / this.height;
    this.width = Math.max(1, this.canvas.clientWidth);
    this.height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    const ratio = this.width / this.height / oldAspect;
    // 핸드폰을 돌리는 것처럼 비율이 크게 바뀌면 형상이 화면 밖으로 나가지 않게 다시 맞춘다
    if (this.width > 1 && this.height > 1 && (ratio > ASPECT_REFIT || ratio < 1 / ASPECT_REFIT)) this.fit();
    else this.updateCamera();
  }

  private updateCamera(): void {
    const aspect = this.width / this.height;
    const c = this.camera;
    c.left = -this.halfHeight * aspect;
    c.right = this.halfHeight * aspect;
    c.top = this.halfHeight;
    c.bottom = -this.halfHeight;
    const dist = this.radius * 4 + this.halfHeight;
    c.near = Math.max(dist - this.radius * 25, 0.01);
    c.far = dist + this.radius * 25;
    c.quaternion.copy(this.quat);
    c.position.copy(this.target).add(new THREE.Vector3(0, 0, dist).applyQuaternion(this.quat));
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    this.requestRender();
  }
}

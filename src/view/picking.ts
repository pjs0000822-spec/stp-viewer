import { raycastPart } from '../geom/ray';
import type { Pick, Vec3 } from '../geom/types';
import { dot, sub } from '../geom/vec';
import type { ModelCtx } from '../measure/context';

/** 꼭짓점·모서리에 자동으로 붙는 화면 거리(px) */
export const SNAP_PX = 24;
/** 각도 도구: 평면을 더 자주 고르므로 직선 모서리에는 이만큼 가까울 때만 붙는다(px). 확대창으로 조준하면 닿는 거리 */
export const ANGLE_EDGE_PX = 8;

type Ray = { origin: Vec3; dir: Vec3 };
type Project = (p: Vec3) => { x: number; y: number };

/** 모든 부품 중 광선이 가장 먼저 맞힌 삼각형 */
function firstHit(ctx: ModelCtx, ray: Ray, tMin: number) {
  let best: { part: number; t: number; triangle: number; point: Vec3 } | null = null;
  ctx.parts.forEach((pc, part) => {
    const h = raycastPart(pc.part, ray.origin, ray.dir, tMin);
    if (h && (!best || h.t < best.t)) best = { part, ...h };
  });
  return best as { part: number; t: number; triangle: number; point: Vec3 } | null;
}

/**
 * 도구별로 붙을 수 있는 대상 (R13).
 * all: 꼭짓점 → 모서리 → 면 (거리). face: 면만 (두께·중량). edge: 모서리, 없으면 면 (길이).
 * diameter: 맞은 면이 원통이면 그 면, 아니면 원 모서리, 없으면 면.
 * angle: ANGLE_EDGE_PX 안의 직선 모서리, 없으면 면 (맞춤 배율에서 좁은 평면도 고를 수 있게).
 * 붙을 대상이 없을 때 면을 돌려주는 것은 측정 도구가 이유("모서리를 선택하세요" 등)를 보이게 하려는 것.
 */
export type PickKinds = 'all' | 'face' | 'edge' | 'diameter' | 'angle';

const diagonals = new WeakMap<ModelCtx, number>();
function diagonal(ctx: ModelCtx): number {
  let d = diagonals.get(ctx);
  if (d === undefined) diagonals.set(ctx, (d = computeDiagonal(ctx)));
  return d;
}

function computeDiagonal(ctx: ModelCtx): number {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const pc of ctx.parts) {
    const P = pc.part.positions;
    for (let i = 0; i < P.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, P[i + k]!);
        hi[k] = Math.max(hi[k]!, P[i + k]!);
      }
    }
  }
  return Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) || 1;
}

/**
 * 화면 (x, y)를 탭했을 때 고를 대상. 꼭짓점 → 모서리 → 면 순서 (kinds로 도구에 맞게 거른다).
 * ray.dir은 단위 벡터여야 한다(직교 카메라: 모든 광선이 평행).
 */
export function pickAt(ctx: ModelCtx, ray: Ray, project: Project, x: number, y: number, kinds: PickKinds = 'all'): Pick | null {
  const hit = firstHit(ctx, ray, 0);
  if (!hit) return null;
  const pc = ctx.parts[hit.part]!;
  const facePick: Pick = {
    part: hit.part,
    type: 'face',
    face: pc.topo.faceOfTriangle[hit.triangle]!,
    triangle: hit.triangle,
    point: hit.point,
  };
  if (kinds === 'face') return facePick;
  if (kinds === 'diameter' && facePick.face >= 0 && pc.faceClass(facePick.face).kind === 'cylinder') return facePick;
  const edgeOk = (edge: number): boolean => {
    if (kinds === 'diameter') return pc.edgeClass(edge).kind === 'circle';
    if (kinds === 'angle') return pc.edgeClass(edge).kind === 'line';
    return true;
  };
  const edgePx = kinds === 'angle' ? ANGLE_EDGE_PX : SNAP_PX;
  const tol = 1e-4 * diagonal(ctx);

  /** 카메라에서 p까지 가는 동안 다른 삼각형에 먼저 막히지 않는가 */
  const visible = (p: Vec3): boolean => {
    const L = dot(sub(p, ray.origin), ray.dir);
    if (L < 0) return false;
    const o: Vec3 = [p[0] - ray.dir[0] * L, p[1] - ray.dir[1] * L, p[2] - ray.dir[2] * L];
    const h = firstHit(ctx, { origin: o, dir: ray.dir }, 0);
    return !h || h.t >= L - tol;
  };

  // (2) 꼭짓점 (거리 도구만)
  const verts: { d: number; p: Vec3 }[] = [];
  if (kinds === 'all') for (const v of pc.topo.vertices) {
    const s = project(v);
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= SNAP_PX) verts.push({ d, p: v });
  }
  verts.sort((a, b) => a.d - b.d);
  for (const c of verts) if (visible(c.p)) return { part: hit.part, type: 'vertex', point: [...c.p] };

  // (3) 모서리: 폴리라인의 화면상 최근접점 (직교 투영은 선형이라 같은 비율로 3D 점을 얻는다)
  const edges: { d: number; edge: number; p: Vec3 }[] = [];
  pc.topo.edges.forEach((e, edge) => {
    const pts = e.closed ? [...e.points, e.points[0]!] : e.points;
    let best: { d: number; p: Vec3 } | null = null;
    let sa = pts.length ? project(pts[0]!) : null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      const sb = project(b);
      const ex = sb.x - sa!.x, ey = sb.y - sa!.y;
      const ll = ex * ex + ey * ey;
      const t = ll > 0 ? Math.min(1, Math.max(0, ((x - sa!.x) * ex + (y - sa!.y) * ey) / ll)) : 0;
      const d = Math.hypot(sa!.x + ex * t - x, sa!.y + ey * t - y);
      if (!best || d < best.d) best = { d, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] };
      sa = sb;
    }
    if (best && best.d <= edgePx) edges.push({ ...best, edge });
  });
  edges.sort((a, b) => a.d - b.d);
  for (const c of edges) if (edgeOk(c.edge) && visible(c.p)) return { part: hit.part, type: 'edge', edge: c.edge, point: c.p };

  // (4) 면
  return facePick;
}

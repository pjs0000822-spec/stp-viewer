import { raycastPart } from '../geom/ray';
import type { Pick, Vec3 } from '../geom/types';
import { dot, sub } from '../geom/vec';
import type { ModelCtx } from '../measure/context';

/** 꼭짓점·모서리에 자동으로 붙는 화면 거리(px) */
export const SNAP_PX = 24;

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

function diagonal(ctx: ModelCtx): number {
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
 * 화면 (x, y)를 탭했을 때 고를 대상. 꼭짓점 → 모서리 → 면 순서.
 * ray.dir은 단위 벡터여야 한다(직교 카메라: 모든 광선이 평행).
 */
export function pickAt(ctx: ModelCtx, ray: Ray, project: Project, x: number, y: number): Pick | null {
  const hit = firstHit(ctx, ray, 0);
  if (!hit) return null;
  const pc = ctx.parts[hit.part]!;
  const tol = 1e-4 * diagonal(ctx);

  /** 카메라에서 p까지 가는 동안 다른 삼각형에 먼저 막히지 않는가 */
  const visible = (p: Vec3): boolean => {
    const L = dot(sub(p, ray.origin), ray.dir);
    if (L < 0) return false;
    const o: Vec3 = [p[0] - ray.dir[0] * L, p[1] - ray.dir[1] * L, p[2] - ray.dir[2] * L];
    const h = firstHit(ctx, { origin: o, dir: ray.dir }, 0);
    return !h || h.t >= L - tol;
  };

  // (2) 꼭짓점
  const verts: { d: number; p: Vec3 }[] = [];
  for (const v of pc.topo.vertices) {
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
    if (best && best.d <= SNAP_PX) edges.push({ ...best, edge });
  });
  edges.sort((a, b) => a.d - b.d);
  for (const c of edges) if (visible(c.p)) return { part: hit.part, type: 'edge', edge: c.edge, point: c.p };

  // (4) 면
  return {
    part: hit.part,
    type: 'face',
    face: pc.topo.faceOfTriangle[hit.triangle]!,
    triangle: hit.triangle,
    point: hit.point,
  };
}

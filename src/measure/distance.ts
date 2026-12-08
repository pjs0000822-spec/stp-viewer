import { add, distance, dot, normalize, scale, sub } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { PARALLEL_COS, type MeasureResult } from './types';

type Ref =
  | { kind: 'point'; point: Vec3; approx: boolean }
  | { kind: 'plane'; point: Vec3; normal: Vec3; at: Vec3 } // at: 찍은 점
  | { kind: 'axis'; point: Vec3; dir: Vec3 }; // point: 찍은 점을 축에 내린 발

/** 기준: vertex·평면 면·직선/기타 모서리 = 찍은 점, 원 모서리 = 원 중심, 원통 면 = 찍은 점을 축에 내린 발 */
function reference(ctx: ModelCtx, p: Pick): Ref {
  const pc = ctx.parts[p.part];
  if (pc && p.type === 'face') {
    const c = pc.faceClass(p.face);
    if (c.kind === 'plane') return { kind: 'plane', point: c.point, normal: normalize(c.normal), at: p.point };
    if (c.kind === 'cylinder') {
      const dir = normalize(c.axisDir);
      return { kind: 'axis', point: add(c.axisPoint, scale(dir, dot(sub(p.point, c.axisPoint), dir))), dir };
    }
    return { kind: 'point', point: p.point, approx: true };
  }
  if (pc && p.type === 'edge') {
    const c = pc.edgeClass(p.edge);
    if (c.kind === 'circle') return { kind: 'point', point: c.center, approx: false };
    return { kind: 'point', point: p.point, approx: c.kind === 'other' };
  }
  return { kind: 'point', point: p.point, approx: false };
}

const anchorOf = (r: Ref): Vec3 => (r.kind === 'plane' ? r.at : r.point);

function result(from: Vec3, to: Vec3, approx: boolean): MeasureResult {
  const d = sub(to, from);
  return {
    ok: true,
    values: [
      { label: '거리', value: distance(from, to), unit: 'mm', approx },
      { label: 'ΔX', value: Math.abs(d[0]), unit: 'mm', approx },
      { label: 'ΔY', value: Math.abs(d[1]), unit: 'mm', approx },
      { label: 'ΔZ', value: Math.abs(d[2]), unit: 'mm', approx },
    ],
    anchors: [from, to],
  };
}

/**
 * 두 기준 사이 거리. 평행한 두 평면 → 평면 사이 수직 거리, 평행한 두 원통 축 → 축 사이 수직 거리,
 * 그 밖에는 두 기준점 사이 거리. ΔX/ΔY/ΔZ는 그린 선의 방향별 차이(절댓값).
 */
export function measureDistance(ctx: ModelCtx, a: Pick, b: Pick): MeasureResult {
  const ra = reference(ctx, a), rb = reference(ctx, b);
  if (ra.kind === 'plane' && rb.kind === 'plane' && Math.abs(dot(ra.normal, rb.normal)) >= PARALLEL_COS) {
    const s = dot(sub(rb.point, ra.at), ra.normal);
    return result(ra.at, add(ra.at, scale(ra.normal, s)), false);
  }
  if (ra.kind === 'axis' && rb.kind === 'axis' && Math.abs(dot(ra.dir, rb.dir)) >= PARALLEL_COS) {
    // a의 축 위 점에서 b의 축에 내린 발
    const foot = add(rb.point, scale(rb.dir, dot(sub(ra.point, rb.point), rb.dir)));
    return result(ra.point, foot, false);
  }
  const approx = (ra.kind === 'point' && ra.approx) || (rb.kind === 'point' && rb.approx);
  return result(anchorOf(ra), anchorOf(rb), approx);
}

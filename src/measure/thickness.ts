import { bboxOf } from '../geom/mass';
import { raycastPart } from '../geom/ray';
import { cross, dot, length, normalize, scale, sub } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { fail, PARALLEL_COS, type MeasureResult } from './types';

/**
 * 고른 삼각형의 법선 반대 방향(재료 안쪽)으로 같은 부품에 광선을 쏜다.
 * 맞은 면과 출발 면이 평행한 평면이면 평면 사이 거리(정확), 아니면 광선 거리(approx).
 */
export function measureThickness(ctx: ModelCtx, p: Pick): MeasureResult {
  if (p.type !== 'face') return fail('면을 선택하세요');
  const pc = ctx.parts[p.part];
  if (!pc) return fail('면을 선택하세요');
  const { positions: P, indices: I } = pc.part;
  const at = (k: number): Vec3 => {
    const i = I[3 * p.triangle + k];
    return [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  };
  const a = at(0);
  const n = cross(sub(at(1), a), sub(at(2), a));
  if (!(length(n) > 0)) return fail('반대편 면을 찾지 못했습니다');
  const dir = normalize(scale(n, -1));
  const bb = bboxOf([pc.part]);
  const hit = raycastPart(pc.part, p.point, dir, 1e-6 * length(bb.size));
  if (!hit) return fail('반대편 면을 찾지 못했습니다');

  let value = hit.t;
  let approx = true;
  const start = pc.faceClass(p.face);
  const hitFace = pc.topo.faceOfTriangle[hit.triangle];
  if (start.kind === 'plane' && hitFace >= 0) {
    const end = pc.faceClass(hitFace);
    if (end.kind === 'plane' && Math.abs(dot(normalize(start.normal), normalize(end.normal))) >= PARALLEL_COS) {
      value = Math.abs(dot(sub(end.point, start.point), normalize(start.normal)));
      approx = false;
    }
  }
  return {
    ok: true,
    values: [{ label: '두께', value, unit: 'mm', approx }],
    anchors: [p.point, hit.point],
  };
}

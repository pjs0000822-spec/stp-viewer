import { FULL_SWEEP } from '../geom/fit';
import { add, cross, dot, length, normalize, scale, sub } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { fail, type MeasureResult, type Value } from './types';

/** point에서 축(axis 단위벡터)에 수직으로 나가는 단위 방향. point가 축 위면 아무 수직 방향 */
function radial(point: Vec3, center: Vec3, axis: Vec3): Vec3 {
  const d = sub(point, center);
  const r = sub(d, scale(axis, dot(d, axis)));
  if (length(r) > 0) return normalize(r);
  return normalize(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
}

/** 축이 시선과 거의 수직이면(옆에서 봄) 끝을 고르지 않고 찍은 높이에 긋는다 */
const SIDE_VIEW = 1e-3;

/**
 * 원통 면 또는 원 모서리만. 한 바퀴면 지름(2r), 아니면 R(r). 원통 면이면 원통 길이도.
 * view(카메라가 보는 방향)를 주면 원통 면의 지름·R 선은 카메라 쪽 끝(테두리)에 긋는다.
 */
export function measureDiameter(ctx: ModelCtx, p: Pick, view?: Vec3): MeasureResult {
  const pc = ctx.parts[p.part];
  let center: Vec3, axis: Vec3, radius: number, sweep: number;
  let cylLength: number | null = null;
  let axisStart: Vec3 | null = null;
  if (pc && p.type === 'face') {
    const c = pc.faceClass(p.face);
    if (c.kind !== 'cylinder') return fail('원통 면이 아닙니다');
    axis = normalize(c.axisDir);
    let h = dot(sub(p.point, c.axisPoint), axis); // 고른 높이
    if (view) {
      const toward = dot(normalize(view), axis); // < 0 이면 축 끝(length 쪽)이 카메라에 가깝다
      if (toward <= -SIDE_VIEW) h = c.length;
      else if (toward >= SIDE_VIEW) h = 0;
    }
    center = add(c.axisPoint, scale(axis, h));
    ({ radius, sweep } = c);
    cylLength = c.length;
    axisStart = c.axisPoint;
  } else if (pc && p.type === 'edge') {
    const c = pc.edgeClass(p.edge);
    if (c.kind !== 'circle') return fail('원통 면이 아닙니다');
    axis = normalize(c.normal);
    center = c.center;
    ({ radius, sweep } = c);
  } else {
    return fail('원통 면이 아닙니다');
  }

  const u = radial(p.point, center, axis);
  const rim = add(center, scale(u, radius));
  const values: Value[] = [];
  const anchors: Vec3[] = [];
  if (sweep >= FULL_SWEEP) {
    values.push({ label: '지름', value: 2 * radius, unit: 'mm', approx: false });
    anchors.push(add(center, scale(u, -radius)), rim);
  } else {
    values.push({ label: 'R', value: radius, unit: 'mm', approx: false });
    anchors.push(center, rim);
  }
  if (cylLength !== null && axisStart) {
    values.push({ label: '원통 길이', value: cylLength, unit: 'mm', approx: false });
    const s = add(axisStart, scale(u, radius));
    anchors.push(s, add(s, scale(axis, cylLength)));
  }
  return { ok: true, values, anchors };
}

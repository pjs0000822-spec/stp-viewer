import { dot, normalize, sub } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { fail, type MeasureResult } from './types';

type Dir = { kind: 'plane' | 'line'; dir: Vec3; at: Vec3 };

function direction(ctx: ModelCtx, p: Pick): Dir | null {
  const pc = ctx.parts[p.part];
  if (!pc) return null;
  if (p.type === 'face') {
    const c = pc.faceClass(p.face);
    return c.kind === 'plane' ? { kind: 'plane', dir: normalize(c.normal), at: p.point } : null;
  }
  if (p.type === 'edge') {
    const c = pc.edgeClass(p.edge);
    return c.kind === 'line' ? { kind: 'line', dir: normalize(sub(c.b, c.a)), at: p.point } : null;
  }
  return null;
}

/**
 * 평면 면 둘 또는 직선 모서리 둘(섞어도 됨). 방향 벡터(평면은 법선) 사이 각을 0–90°로 접은 값.
 * 평면과 직선을 섞으면 직선과 평면 사이 각(= 90° − 법선과 직선 사이 각)으로 본다:
 * 평면 위에 놓인 직선이 0°.
 */
export function measureAngle(ctx: ModelCtx, a: Pick, b: Pick): MeasureResult {
  const da = direction(ctx, a), db = direction(ctx, b);
  if (!da || !db) return fail('평면이나 직선 모서리를 선택하세요');
  const c = Math.min(1, Math.abs(dot(da.dir, db.dir)));
  let deg = (Math.acos(c) * 180) / Math.PI;
  if (da.kind !== db.kind) deg = 90 - deg;
  return {
    ok: true,
    values: [{ label: '각도', value: deg, unit: '°', approx: false }],
    anchors: [da.at, db.at],
  };
}

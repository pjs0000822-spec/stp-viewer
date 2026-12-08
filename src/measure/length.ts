import { distance } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { fail, type MeasureResult } from './types';

/** 직선은 끝점 거리(정확), 원은 r × sweep(정확), 기타는 폴리라인 합(approx) */
export function measureLength(ctx: ModelCtx, p: Pick): MeasureResult {
  if (p.type !== 'edge') return fail('모서리를 선택하세요');
  const pc = ctx.parts[p.part];
  const edge = pc?.topo.edges[p.edge];
  if (!edge) return fail('모서리를 선택하세요');
  const pts = edge.points;
  const anchors: Vec3[] = [];
  let poly = 0;
  const n = edge.closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    anchors.push(a, b);
    poly += distance(a, b);
  }
  const c = pc.edgeClass(p.edge);
  if (c.kind === 'line') {
    return { ok: true, values: [{ label: '길이', value: distance(c.a, c.b), unit: 'mm', approx: false }], anchors: [c.a, c.b] };
  }
  if (c.kind === 'circle') {
    return { ok: true, values: [{ label: '길이', value: c.radius * c.sweep, unit: 'mm', approx: false }], anchors };
  }
  return { ok: true, values: [{ label: '길이', value: poly, unit: 'mm', approx: true }], anchors };
}

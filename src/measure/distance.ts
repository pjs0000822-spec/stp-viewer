import { add, distance, dot, normalize, scale, sub } from '../geom/vec';
import type { Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { PARALLEL_COS, type MeasureResult } from './types';

/**
 * 거리 측정의 기준 대상.
 * - point: 꼭짓점·원 모서리 중심(exact), 곡면·기타 모서리 위 찍은 점(exact=false)
 * - line: 직선 모서리, 원통 면의 축. p는 찍은 점을 그 직선에 내린 발(되돌아갈 때 쓰는 점)
 * - plane: 평면 면. at은 찍은 점
 */
type Ent =
  | { kind: 'point'; p: Vec3; exact: boolean }
  | { kind: 'line'; p: Vec3; dir: Vec3 }
  | { kind: 'plane'; p: Vec3; n: Vec3; at: Vec3 };

const footOnLine = (q: Vec3, l: { p: Vec3; dir: Vec3 }): Vec3 => add(l.p, scale(l.dir, dot(sub(q, l.p), l.dir)));
const footOnPlane = (q: Vec3, pl: { p: Vec3; n: Vec3 }): Vec3 => sub(q, scale(pl.n, dot(sub(q, pl.p), pl.n)));

/** 직선과 평면이 평행으로 볼 만큼: |방향·법선| ≤ sin(평행 각도 한계) */
const PERP_SIN = Math.sqrt(1 - PARALLEL_COS * PARALLEL_COS);
const parallelDirs = (a: Vec3, b: Vec3) => Math.abs(dot(a, b)) >= PARALLEL_COS;

/** R12: 원통 면의 축은 직선, 원 모서리는 중심점으로 본다 */
function entity(ctx: ModelCtx, p: Pick): Ent {
  const pc = ctx.parts[p.part];
  if (pc && p.type === 'face') {
    const c = pc.faceClass(p.face);
    if (c.kind === 'plane') return { kind: 'plane', p: c.point, n: normalize(c.normal), at: p.point };
    if (c.kind === 'cylinder') {
      const dir = normalize(c.axisDir);
      return { kind: 'line', p: footOnLine(p.point, { p: c.axisPoint, dir }), dir };
    }
    return { kind: 'point', p: p.point, exact: false };
  }
  if (pc && p.type === 'edge') {
    const c = pc.edgeClass(p.edge);
    if (c.kind === 'circle') return { kind: 'point', p: c.center, exact: true };
    if (c.kind === 'line') {
      const dir = normalize(sub(c.b, c.a));
      return { kind: 'line', p: footOnLine(p.point, { p: c.a, dir }), dir };
    }
    return { kind: 'point', p: p.point, exact: false };
  }
  return { kind: 'point', p: p.point, exact: true };
}

/** 손가락이 닿은 곳에 따라 달라지는 기준점 (수직 거리를 쓸 수 없을 때) */
const fallback = (e: Ent): Vec3 => (e.kind === 'plane' ? e.at : e.p);

/** a에서 b로 가는 가장 짧은 선 [a 쪽 점, b 쪽 점, 정확한가]. 이 순서의 규칙이 없으면 null (점 ↔ 직선은 pointLine) */
function rule(a: Ent, b: Ent): [Vec3, Vec3, boolean] | null {
  if (a.kind === 'point' && b.kind === 'point') return [a.p, b.p, a.exact && b.exact];
  if (a.kind === 'point' && b.kind === 'plane') return [a.p, footOnPlane(a.p, b), a.exact];
  if (a.kind === 'line' && b.kind === 'line' && parallelDirs(a.dir, b.dir)) return [a.p, footOnLine(a.p, b), true];
  if (a.kind === 'line' && b.kind === 'plane' && Math.abs(dot(a.dir, b.n)) <= PERP_SIN) return [a.p, footOnPlane(a.p, b), true];
  if (a.kind === 'plane' && b.kind === 'plane' && parallelDirs(a.n, b.n)) return [a.at, footOnPlane(a.at, b), true];
  return null;
}

/**
 * 점 ↔ 직선: 원통 축이면 축까지 수직 거리(점이 정확하면 정확).
 * 직선 모서리는 그 직선 위 어디를 뜻하는지 알 수 없으므로 찍은 점 기준, 약.
 */
function pointLine(pick: Pick, pt: Ent & { kind: 'point' }, l: Ent & { kind: 'line' }): [Vec3, Vec3, boolean] {
  if (pick.type === 'face') return [pt.p, footOnLine(pt.p, l), pt.exact];
  return [pt.p, l.p, false];
}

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
 * 두 대상 사이 거리 (R12). 수직 거리: 점↔평면, 점↔원통 축, 평행한 직선(축·직선 모서리)끼리,
 * 직선↔평행한 평면, 평행한 평면끼리. 둘 다 정확한 종류(꼭짓점·원 중심·직선 모서리·평면·원통 축)일 때만 정확값.
 * 그 밖에는 찍은 두 점 사이 거리이며 손가락 위치에 따라 달라지므로 약.
 * 그린 선(anchors)은 실제로 잰 두 점이고 ΔX/ΔY/ΔZ도 그 두 점의 차이다.
 */
export function measureDistance(ctx: ModelCtx, a: Pick, b: Pick): MeasureResult {
  const ea = entity(ctx, a), eb = entity(ctx, b);
  if (ea.kind === 'point' && eb.kind === 'line') {
    const [p, q, exact] = pointLine(b, ea, eb);
    return result(p, q, !exact);
  }
  if (ea.kind === 'line' && eb.kind === 'point') {
    const [p, q, exact] = pointLine(a, eb, ea);
    return result(q, p, !exact);
  }
  const fwd = rule(ea, eb);
  if (fwd) return result(fwd[0], fwd[1], !fwd[2]);
  const back = rule(eb, ea);
  if (back) return result(back[1], back[0], !back[2]);
  return result(fallback(ea), fallback(eb), true);
}

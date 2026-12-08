import { describe, expect, test } from 'vitest';
import { ANGLE_EDGE_PX, pickAt, SNAP_PX, type PickKinds } from '../../src/view/picking';
import { makeContext } from '../../src/measure/context';
import { add, cross, dot, normalize, scale } from '../../src/geom/vec';
import type { Vec3 } from '../../src/geom/types';
import { makeBox, makeCylinder } from '../helpers/shapes';

/** 단순 직교 카메라: 시선 방향 d, 화면 픽셀당 1/S mm, 화면 중심 (CX, CY) */
const S = 20;
const CX = 200;
const CY = 300;
const d = normalize([0.3, 0.2, -1]); // 위에서 살짝 +X,+Y 쪽으로 기울여 내려다봄
const r = normalize(cross(d, [0, 0, 1]));
const u = cross(r, d);
const project = (p: Vec3) => ({ x: CX + S * dot(p, r), y: CY - S * dot(p, u) });
const rayAt = (x: number, y: number) => ({
  origin: add(add(scale(r, (x - CX) / S), scale(u, (CY - y) / S)), scale(d, -1000)),
  dir: d,
});

const ctx = makeContext({ parts: [makeBox(10, 10, 10)] });
const pick = (x: number, y: number) => pickAt(ctx, rayAt(x, y), project, x, y);
const pickWith = (c: typeof ctx, x: number, y: number, kinds: PickKinds) => pickAt(c, rayAt(x, y), project, x, y, kinds);
/** 월드 점 p에서 q 쪽으로 화면상 px 만큼 */
function toward(p: Vec3, q: Vec3, px: number) {
  const a = project(p), b = project(q);
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: a.x + ((b.x - a.x) / l) * px, y: a.y + ((b.y - a.y) / l) * px };
}

describe('pickAt', () => {
  test('SNAP_PX = 24', () => expect(SNAP_PX).toBe(24));

  test('꼭짓점에서 10px 떨어진 곳 → vertex pick, 그 꼭짓점 좌표', () => {
    // 윗면 모서리 꼭짓점 (0,0,10)에서 윗면 안쪽으로 10px
    const c = project([0, 0, 10]);
    const inward = project([1, 1, 10]);
    const len = Math.hypot(inward.x - c.x, inward.y - c.y);
    const x = c.x + ((inward.x - c.x) / len) * 10;
    const y = c.y + ((inward.y - c.y) / len) * 10;
    const p = pick(x, y);
    expect(p?.type).toBe('vertex');
    expect(p!.part).toBe(0);
    expect(p!.point[0]).toBeCloseTo(0, 9);
    expect(p!.point[1]).toBeCloseTo(0, 9);
    expect(p!.point[2]).toBeCloseTo(10, 9);
  });

  test('모서리 중간에서 10px → edge pick, point가 모서리 위', () => {
    // 윗면 앞 모서리 (x, 0, 10)의 중간에서 윗면 안쪽(+Y)으로 10px
    const m = project([5, 0, 10]);
    const inward = project([5, 1, 10]);
    const len = Math.hypot(inward.x - m.x, inward.y - m.y);
    const x = m.x + ((inward.x - m.x) / len) * 10;
    const y = m.y + ((inward.y - m.y) / len) * 10;
    const p = pick(x, y);
    expect(p?.type).toBe('edge');
    if (p?.type !== 'edge') return;
    expect(p.point[1]).toBeCloseTo(0, 6);
    expect(p.point[2]).toBeCloseTo(10, 6);
    expect(p.point[0]).toBeGreaterThan(4);
    expect(p.point[0]).toBeLessThan(6);
    const e = ctx.parts[0]!.topo.edges[p.edge]!;
    for (const q of e.points) {
      expect(q[1]).toBeCloseTo(0, 6);
      expect(q[2]).toBeCloseTo(10, 6);
    }
  });

  test('면 한가운데 → face pick', () => {
    const c = project([5, 5, 10]);
    const p = pick(c.x, c.y);
    expect(p?.type).toBe('face');
    if (p?.type !== 'face') return;
    expect(p.point[0]).toBeCloseTo(5, 6);
    expect(p.point[1]).toBeCloseTo(5, 6);
    expect(p.point[2]).toBeCloseTo(10, 6);
    expect(ctx.parts[0]!.topo.faceOfTriangle[p.triangle]).toBe(p.face);
    expect(p.face).toBe(5); // +Z 면
  });

  test('tap on empty space: 형상 밖 → null', () => {
    const c = project([-20, -20, 0]);
    expect(pick(c.x, c.y)).toBeNull();
  });

  test('뒷면에 가려진 꼭짓점에는 붙지 않는다', () => {
    // 바닥 꼭짓점 (10,10,0)은 이 시점에서 윗면 뒤에 숨어 있다
    const c = project([10, 10, 0]);
    const p = pick(c.x, c.y);
    expect(p).not.toBeNull();
    expect(p!.type).toBe('face');
    expect(p!.point[2]).toBeCloseTo(10, 6);
  });

  describe('도구별로 붙을 대상 (R13)', () => {
    test("'face'(두께·중량): 모서리·꼭짓점 가까이도 면", () => {
      const nearEdge = toward([5, 0, 10], [5, 1, 10], 6);
      expect(pickWith(ctx, nearEdge.x, nearEdge.y, 'all')?.type).toBe('edge');
      const p = pickWith(ctx, nearEdge.x, nearEdge.y, 'face');
      expect(p?.type).toBe('face');
      if (p?.type === 'face') expect(p.face).toBe(5);
      const nearVertex = toward([0, 0, 10], [1, 1, 10], 5);
      expect(pickWith(ctx, nearVertex.x, nearVertex.y, 'face')?.type).toBe('face');
    });

    test("'edge'(길이): 모서리 끝 꼭짓점 가까이도 모서리, 멀면 면", () => {
      const nearVertex = toward([0, 0, 10], [3, 0.3, 10], 8);
      expect(pickWith(ctx, nearVertex.x, nearVertex.y, 'all')?.type).toBe('vertex');
      const p = pickWith(ctx, nearVertex.x, nearVertex.y, 'edge');
      expect(p?.type).toBe('edge');
      if (p?.type === 'edge') for (const q of ctx.parts[0]!.topo.edges[p.edge]!.points) expect(q[1]).toBeCloseTo(0, 6);
      const c = project([5, 5, 10]);
      expect(pickWith(ctx, c.x, c.y, 'edge')?.type).toBe('face');
    });

    test("'angle': 꼭짓점 대신 직선 모서리, 원 모서리에는 붙지 않는다", () => {
      const nearVertex = toward([0, 0, 10], [3, 0.3, 10], 8);
      expect(pickWith(ctx, nearVertex.x, nearVertex.y, 'angle')?.type).toBe('edge');
      // 평면 위, 직선 모서리에서 ANGLE_EDGE_PX보다 멀면 (SNAP_PX 안이라도) 면
      const n = toward([5, 0, 10], [5, 1, 10], ANGLE_EDGE_PX + 6);
      expect(pickWith(ctx, n.x, n.y, 'all')?.type).toBe('edge');
      expect(pickWith(ctx, n.x, n.y, 'angle')?.type).toBe('face');
      const cyl = makeContext({ parts: [makeCylinder(4, 25, 48)] });
      // 위 원판(평면), 원 모서리에서 안쪽으로 5px
      const q = toward([-4, 0, 25], [0, 0, 25], 5);
      expect(pickAt(cyl, rayAt(q.x, q.y), project, q.x, q.y, 'all')?.type).toBe('edge');
      const p = pickAt(cyl, rayAt(q.x, q.y), project, q.x, q.y, 'angle');
      expect(p?.type).toBe('face');
    });

    test("'diameter': 원통 면이면 면, 평면 위에서는 원 모서리, 직선 모서리 근처면 면", () => {
      const cyl = makeContext({ parts: [makeCylinder(4, 25, 48)] });
      const a = (5 * Math.PI) / 4; // 카메라 쪽 옆면
      const side: Vec3 = [4 * Math.cos(a), 4 * Math.sin(a), 24.6];
      const s = project(side);
      const pAll = pickAt(cyl, rayAt(s.x, s.y), project, s.x, s.y, 'all');
      expect(pAll?.type).not.toBe('face');
      const p = pickAt(cyl, rayAt(s.x, s.y), project, s.x, s.y, 'diameter');
      expect(p?.type).toBe('face');
      if (p?.type === 'face') expect(p.face).toBe(0);
      // 위 원판에서 원 모서리 가까이 → 원 모서리
      const q = toward([-4, 0, 25], [0, 0, 25], 5);
      const e = pickAt(cyl, rayAt(q.x, q.y), project, q.x, q.y, 'diameter');
      expect(e?.type).toBe('edge');
      if (e?.type === 'edge') expect(cyl.parts[0]!.edgeClass(e.edge).kind).toBe('circle');
      // 상자 윗면 직선 모서리 근처 → 면 (이유가 보이도록)
      const n = toward([5, 0, 10], [5, 1, 10], 6);
      expect(pickWith(ctx, n.x, n.y, 'diameter')?.type).toBe('face');
    });
  });
});

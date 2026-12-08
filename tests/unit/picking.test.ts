import { describe, expect, test } from 'vitest';
import { pickAt, SNAP_PX } from '../../src/view/picking';
import { makeContext } from '../../src/measure/context';
import { add, cross, dot, normalize, scale } from '../../src/geom/vec';
import type { Vec3 } from '../../src/geom/types';
import { makeBox } from '../helpers/shapes';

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
});

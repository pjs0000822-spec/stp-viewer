import { describe, expect, test } from 'vitest';
import type { Model, Part, Pick, Vec3 } from '../../src/geom/types';
import { makeContext, type ModelCtx } from '../../src/measure/context';
import type { MeasureResult, Value } from '../../src/measure/types';
import { measureDistance } from '../../src/measure/distance';
import { measureDiameter } from '../../src/measure/diameter';
import { measureThickness } from '../../src/measure/thickness';
import { measureLength } from '../../src/measure/length';
import { measureAngle } from '../../src/measure/angle';
import { measureMass } from '../../src/measure/mass';
import { makeBox, makeCylinder, makeOpenSquare, makeTube } from '../helpers/shapes';
import { makeCylinderPatch, transformPart } from '../helpers/patches';

const ctxOf = (...parts: Part[]): ModelCtx => makeContext({ parts } as Model);

function values(r: MeasureResult): Value[] {
  if (!r.ok) throw new Error(`측정 실패: ${r.reason}`);
  return r.values;
}
function val(r: MeasureResult, label: string): Value {
  const v = values(r).find((x) => x.label === label);
  if (!v) throw new Error(`라벨 없음: ${label}`);
  return v;
}
function reason(r: MeasureResult): string {
  if (r.ok) throw new Error('성공하면 안 됨');
  return r.reason;
}

/** 삼각형 무게중심 */
function triCenter(part: Part, t: number): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const i = part.indices[3 * t + k];
    for (let j = 0; j < 3; j++) c[j] += part.positions[3 * i + j] / 3;
  }
  return c;
}
/** 상자 면 순서: -X, +X, -Y, +Y, -Z, +Z (면 f = 삼각형 2f, 2f+1) */
const facePick = (ctx: ModelCtx, part: number, face: number, point?: Vec3): Pick => {
  const p = ctx.parts[part].part;
  const triangle = p.faces[face].first;
  return { part, type: 'face', face, triangle, point: point ?? triCenter(p, triangle) };
};
const edgeBetween = (ctx: ModelCtx, part: number, f1: number, f2: number): Pick => {
  const edges = ctx.parts[part].topo.edges;
  const i = edges.findIndex((e) => e.faces[0] === Math.min(f1, f2) && e.faces[1] === Math.max(f1, f2));
  if (i < 0) throw new Error('모서리 없음');
  const e = edges[i];
  return { part, type: 'edge', edge: i, point: e.points[0] };
};
/** 여러 Part를 면 하나하나 그대로 이어 붙인 Part 하나로 */
function mergeParts(...parts: Part[]): Part {
  const pos: number[] = [], idx: number[] = [];
  const faces: { first: number; last: number }[] = [];
  for (const p of parts) {
    const v0 = pos.length / 3, t0 = idx.length / 3;
    pos.push(...p.positions);
    idx.push(...Array.from(p.indices, (i) => i + v0));
    for (const f of p.faces) faces.push({ first: f.first + t0, last: f.last + t0 });
  }
  return { name: 'merged', positions: new Float64Array(pos), indices: new Uint32Array(idx), faces, color: null };
}
const vertexPick = (part: number, point: Vec3): Pick => ({ part, type: 'vertex', point });

describe('거리', () => {
  test('거리: 상자 2×3×4의 대각 꼭짓점 → √29, ΔX 2, ΔY 3, ΔZ 4, approx false', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const r = measureDistance(ctx, vertexPick(0, [0, 0, 0]), vertexPick(0, [2, 3, 4]));
    expect(val(r, '거리').value).toBeCloseTo(Math.sqrt(29), 9);
    expect(val(r, 'ΔX').value).toBeCloseTo(2, 9);
    expect(val(r, 'ΔY').value).toBeCloseTo(3, 9);
    expect(val(r, 'ΔZ').value).toBeCloseTo(4, 9);
    expect(values(r).every((v) => v.approx === false && v.unit === 'mm')).toBe(true);
    if (r.ok) expect(r.anchors).toEqual([[0, 0, 0], [2, 3, 4]]);
  });

  test('거리: 상자의 -X 면과 +X 면 → 2 (면 위 어디를 찍든)', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const r = measureDistance(ctx, facePick(ctx, 0, 0, [0, 0.5, 0.5]), facePick(ctx, 0, 1, [2, 2.5, 3.5]));
    expect(val(r, '거리').value).toBeCloseTo(2, 9);
    expect(val(r, '거리').approx).toBe(false);
    expect(val(r, 'ΔX').value).toBeCloseTo(2, 9);
    expect(val(r, 'ΔY').value).toBeCloseTo(0, 9);
    expect(val(r, 'ΔZ').value).toBeCloseTo(0, 9);
  });

  test('거리: 60 떨어진 두 원통의 옆면 → 60 (축 간 거리)', () => {
    const a = makeCylinder(4, 25, 48);
    const b = transformPart(makeCylinder(4, 25, 48), [0, 0, 1], 0, [60, 0, 0]);
    const ctx = ctxOf(a, b);
    const r = measureDistance(ctx, facePick(ctx, 0, 0, [4, 0, 10]), facePick(ctx, 1, 0, [56, 0, 3]));
    expect(val(r, '거리').value).toBeCloseTo(60, 6);
    expect(val(r, '거리').approx).toBe(false);
  });

  test('거리: 원 모서리는 중심 기준 (원 모서리 ↔ 꼭짓점)', () => {
    const ctx = ctxOf(makeCylinder(4, 25, 48));
    const r = measureDistance(ctx, edgeBetween(ctx, 0, 0, 1), vertexPick(0, [0, 0, 10]));
    expect(val(r, '거리').value).toBeCloseTo(10, 6);
    expect(val(r, '거리').approx).toBe(false);
  });

  test('same pick twice: 같은 꼭짓점 두 번 → ok, 거리 0', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const p = vertexPick(0, [2, 3, 4]);
    const r = measureDistance(ctx, p, p);
    expect(r.ok).toBe(true);
    expect(val(r, '거리').value).toBe(0);
  });
});

describe('지름·R', () => {
  test('지름: makeCylinder(4,25,48) 옆면 → 지름 8.00, 원통 길이 25', () => {
    const ctx = ctxOf(makeCylinder(4, 25, 48));
    const r = measureDiameter(ctx, facePick(ctx, 0, 0));
    expect(val(r, '지름').value).toBeCloseTo(8, 2);
    expect(val(r, '지름').approx).toBe(false);
    expect(val(r, '원통 길이').value).toBeCloseTo(25, 2);
    expect(values(r).some((v) => v.label === 'R')).toBe(false);
  });

  test('지름: 원 모서리 → 지름 8, 원통 길이 없음', () => {
    const ctx = ctxOf(makeCylinder(4, 25, 48));
    const r = measureDiameter(ctx, edgeBetween(ctx, 0, 0, 2));
    expect(val(r, '지름').value).toBeCloseTo(8, 6);
    expect(values(r).some((v) => v.label === '원통 길이')).toBe(false);
  });

  test('지름: 1/4 원통 R5 → R 5.00, 지름 라벨 없음', () => {
    const ctx = ctxOf(makeCylinderPatch(5, 10, 0, Math.PI / 2, 24));
    const r = measureDiameter(ctx, facePick(ctx, 0, 0));
    expect(val(r, 'R').value).toBeCloseTo(5, 2);
    expect(values(r).some((v) => v.label === '지름')).toBe(false);
  });

  test('지름: 상자 면 → ok false, "원통 면이 아닙니다"', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    expect(reason(measureDiameter(ctx, facePick(ctx, 0, 5)))).toBe('원통 면이 아닙니다');
    expect(reason(measureDiameter(ctx, vertexPick(0, [0, 0, 0])))).toBe('원통 면이 아닙니다');
  });
});

describe('두께', () => {
  test('두께: 상자 +Z 면 → 4, approx false', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const r = measureThickness(ctx, facePick(ctx, 0, 5, [1, 1, 4]));
    expect(val(r, '두께').value).toBeCloseTo(4, 9);
    expect(val(r, '두께').approx).toBe(false);
  });

  test('두께: makeTube(20,15,100,256) 바깥 면 → 5 ± 0.1%, approx true', () => {
    const ctx = ctxOf(makeTube(20, 15, 100, 256));
    const r = measureThickness(ctx, facePick(ctx, 0, 0));
    const v = val(r, '두께');
    expect(Math.abs(v.value - 5) / 5).toBeLessThan(1e-3);
    expect(v.approx).toBe(true);
  });

  test('두께: 열린 사각형 → "반대편 면을 찾지 못했습니다"', () => {
    const ctx = ctxOf(makeOpenSquare(10));
    expect(reason(measureThickness(ctx, facePick(ctx, 0, 0)))).toBe('반대편 면을 찾지 못했습니다');
  });

  test('두께: makeTube 안쪽 면(안쪽으로 감긴 면) → 5 (approx), 구멍 폭 30이 아님', () => {
    const ctx = ctxOf(makeTube(20, 15, 100, 256));
    const v = val(measureThickness(ctx, facePick(ctx, 0, 1)), '두께');
    expect(Math.abs(v.value - 5) / 5).toBeLessThan(1e-3);
    expect(v.approx).toBe(true);
  });

  test('두께: 벽 둘 사이 틈, 한 벽의 틈 쪽 면이 반대로 감김 → 벽 두께 2, 틈 8이 아님', () => {
    // 벽 A: x 0..2, 벽 B: x 10..12. A의 +X 면(틈 쪽, 면 1)을 반대로 감는다.
    const a = makeBox(2, 3, 4);
    const b = transformPart(makeBox(2, 3, 4), [0, 0, 1], 0, [10, 0, 0]);
    const part = mergeParts(a, b);
    for (let t = part.faces[1].first; t <= part.faces[1].last; t++) {
      const i = part.indices;
      [i[3 * t + 1], i[3 * t + 2]] = [i[3 * t + 2], i[3 * t + 1]];
    }
    const ctx = ctxOf(part);
    const r = measureThickness(ctx, facePick(ctx, 0, 1, [2, 1, 1]));
    expect(val(r, '두께').value).toBeCloseTo(2, 9);
    expect(val(r, '두께').approx).toBe(false);
    // 바르게 감긴 B의 틈 쪽 면(-X, 면 6)도 벽 두께
    expect(val(measureThickness(ctx, facePick(ctx, 0, 6, [10, 1, 1])), '두께').value).toBeCloseTo(2, 9);
  });

  test('두께: 면이 아닌 것 → "면을 선택하세요"', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    expect(reason(measureThickness(ctx, vertexPick(0, [0, 0, 0])))).toBe('면을 선택하세요');
  });
});

describe('길이', () => {
  test('길이: 상자 모서리 → 정확, 원 모서리(r=4) → 2π·4 ± 1e-6, approx false', () => {
    const box = ctxOf(makeBox(2, 3, 4));
    // -X(0)과 -Y(2) 면이 만나는 모서리 = Z 방향, 길이 4
    const r1 = measureLength(box, edgeBetween(box, 0, 0, 2));
    expect(val(r1, '길이').value).toBeCloseTo(4, 9);
    expect(val(r1, '길이').approx).toBe(false);

    const cyl = ctxOf(makeCylinder(4, 25, 48));
    const r2 = measureLength(cyl, edgeBetween(cyl, 0, 0, 1));
    expect(Math.abs(val(r2, '길이').value - 2 * Math.PI * 4)).toBeLessThan(1e-6);
    expect(val(r2, '길이').approx).toBe(false);
  });

  test('길이: 모서리가 아닌 것 → "모서리를 선택하세요"', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    expect(reason(measureLength(ctx, facePick(ctx, 0, 0)))).toBe('모서리를 선택하세요');
  });
});

describe('각도', () => {
  test('각도: 상자의 이웃한 두 면 → 90, 마주보는 두 면 → 0', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const r1 = measureAngle(ctx, facePick(ctx, 0, 0), facePick(ctx, 0, 5));
    expect(val(r1, '각도').value).toBeCloseTo(90, 9);
    expect(val(r1, '각도').unit).toBe('°');
    expect(val(r1, '각도').approx).toBe(false);
    const r2 = measureAngle(ctx, facePick(ctx, 0, 0), facePick(ctx, 0, 1));
    expect(val(r2, '각도').value).toBeCloseTo(0, 9);
  });

  test('각도: 직선 모서리 둘 → 90', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const r = measureAngle(ctx, edgeBetween(ctx, 0, 0, 2), edgeBetween(ctx, 0, 0, 4));
    expect(val(r, '각도').value).toBeCloseTo(90, 9);
  });

  test('각도: 평면과 직선 → 직선과 평면 사이 각 (평면 위 직선 0, 법선 방향 직선 90)', () => {
    const ctx = ctxOf(makeBox(2, 3, 4));
    const zEdge = edgeBetween(ctx, 0, 0, 2); // -X ∩ -Y, Z 방향
    expect(val(measureAngle(ctx, facePick(ctx, 0, 0), zEdge), '각도').value).toBeCloseTo(0, 9);
    expect(val(measureAngle(ctx, zEdge, facePick(ctx, 0, 5)), '각도').value).toBeCloseTo(90, 9);
  });

  test('각도: 원통 면 → "평면이나 직선 모서리를 선택하세요"', () => {
    const ctx = ctxOf(makeCylinder(4, 25, 48));
    expect(reason(measureAngle(ctx, facePick(ctx, 0, 0), facePick(ctx, 0, 1)))).toBe(
      '평면이나 직선 모서리를 선택하세요',
    );
  });
});

describe('중량', () => {
  test('중량: 상자 10×10×10, 밀도 7.85 → 부피 1000, 중량 7.85 g', () => {
    const ctx = ctxOf(makeBox(10, 10, 10));
    const r = measureMass(ctx, 7.85);
    expect(val(r, '부피').value).toBeCloseTo(1000, 9);
    expect(val(r, '부피').unit).toBe('mm³');
    expect(val(r, '표면적').value).toBeCloseTo(600, 9);
    expect(val(r, '표면적').unit).toBe('mm²');
    expect(val(r, '중량').value).toBeCloseTo(7.85, 9);
    expect(val(r, '중량').unit).toBe('g');
    expect(values(r).every((v) => v.approx)).toBe(true);
  });

  test('중량: partIndex가 있으면 그 부품만, 없으면 합계', () => {
    const ctx = ctxOf(makeBox(10, 10, 10), makeBox(1, 2, 3));
    expect(val(measureMass(ctx, 1), '부피').value).toBeCloseTo(1006, 9);
    expect(val(measureMass(ctx, 1, 1), '부피').value).toBeCloseTo(6, 9);
  });

  test('중량: 열린 사각형 포함 → "닫힌 형상이 아니라 부피를 계산할 수 없습니다"', () => {
    const ctx = ctxOf(makeBox(10, 10, 10), makeOpenSquare(10));
    expect(reason(measureMass(ctx, 7.85))).toBe('닫힌 형상이 아니라 부피를 계산할 수 없습니다');
    // 닫힌 부품만 고르면 계산된다
    expect(val(measureMass(ctx, 7.85, 0), '부피').value).toBeCloseTo(1000, 9);
  });

  test('중량: 밀도 0 → "밀도를 입력하세요"', () => {
    const ctx = ctxOf(makeBox(10, 10, 10));
    expect(reason(measureMass(ctx, 0))).toBe('밀도를 입력하세요');
    expect(reason(measureMass(ctx, NaN))).toBe('밀도를 입력하세요');
    expect(reason(measureMass(ctx, -1))).toBe('밀도를 입력하세요');
  });
});

import { expect, test } from 'vitest';
import { classifyEdge, classifyFace, fitCircle, FULL_SWEEP } from '../../src/geom/fit';
import { buildTopology } from '../../src/geom/topology';
import { dot } from '../../src/geom/vec';
import type { Vec3 } from '../../src/geom/types';
import type { Part } from '../../src/geom/types';
import { makeBox, makeCylinder } from '../helpers/shapes';
import {
  makeConePatch, makeCylinderPatch, makeDraftCone, makeSpherePatch, makeStaggeredCylinder, makeTorusFillet, transformPart,
} from '../helpers/patches';

test('상자의 +Z 면: plane, normal ≈ (0,0,1)', () => {
  const c = classifyFace(makeBox(10, 20, 30), 5);
  expect(c.kind).toBe('plane');
  if (c.kind !== 'plane') return;
  expect(c.normal[0]).toBeCloseTo(0, 9);
  expect(c.normal[1]).toBeCloseTo(0, 9);
  expect(c.normal[2]).toBeCloseTo(1, 9);
  expect(c.point[2]).toBeCloseTo(30, 9);
});

test('makeCylinder(4, 25, 48) 옆면: cylinder, radius 4 ± 1e-6, sweep ≥ FULL_SWEEP, length 25, axisDir ≈ ±Z', () => {
  const c = classifyFace(makeCylinder(4, 25, 48), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind !== 'cylinder') return;
  expect(Math.abs(c.radius - 4)).toBeLessThan(1e-6);
  expect(c.sweep).toBeGreaterThanOrEqual(FULL_SWEEP);
  expect(c.sweep).toBeLessThanOrEqual(2 * Math.PI);
  expect(c.length).toBeCloseTo(25, 6);
  expect(Math.abs(c.axisDir[2])).toBeCloseTo(1, 9);
  expect(Math.hypot(c.axisPoint[0], c.axisPoint[1])).toBeLessThan(1e-6);
});

test('원통의 뚜껑 면은 plane', () => {
  const part = makeCylinder(4, 25, 48);
  expect(classifyFace(part, 1).kind).toBe('plane');
  expect(classifyFace(part, 2).kind).toBe('plane');
});

test('기울어진 축(임의 회전)의 원통도 radius가 1e-6 이내', () => {
  const part = transformPart(makeCylinder(7.5, 40, 64), [0.3, -0.8, 0.5], 1.1, [12.5, -3, 100]);
  const c = classifyFace(part, 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind !== 'cylinder') return;
  expect(Math.abs(c.radius - 7.5)).toBeLessThan(1e-6);
  expect(c.length).toBeCloseTo(40, 6);
  expect(c.sweep).toBeGreaterThanOrEqual(FULL_SWEEP);
  // 축은 원래 Z축을 회전한 방향
  const z = transformPart(
    { name: '', positions: new Float64Array([0, 0, 1]), indices: new Uint32Array(), faces: [], color: null },
    [0.3, -0.8, 0.5], 1.1, [0, 0, 0],
  ).positions;
  expect(Math.abs(dot(c.axisDir, [z[0], z[1], z[2]]))).toBeCloseTo(1, 9);
});

test('1/4 원통 조각(R5): cylinder, sweep ≈ π/2 ± 0.05', () => {
  for (const rows of [2, 4]) { // 12×2 (거친 메쉬), 12×4 (실제 블록 필렛 66점과 비슷)
    const c = classifyFace(makeCylinderPatch(5, 10, 0, Math.PI / 2, 12, rows), 0);
    expect(c.kind).toBe('cylinder');
    if (c.kind !== 'cylinder') return;
    expect(Math.abs(c.radius - 5)).toBeLessThan(1e-6);
    expect(Math.abs(c.sweep - Math.PI / 2)).toBeLessThan(0.05);
    expect(c.length).toBeCloseTo(10, 6);
  }
});

test('구 조각, 원뿔 조각: other', () => {
  expect(classifyFace(makeSpherePatch(10, Math.PI / 2, -0.5, 0.5, 12), 0).kind).toBe('other');
  expect(classifyFace(makeConePatch(5, 3, 10, Math.PI, 16), 0).kind).toBe('other');
});

test('원통 뚜껑 모서리: circle, radius 4, sweep ≥ FULL_SWEEP', () => {
  const t = buildTopology(makeCylinder(4, 25, 48));
  expect(t.edges).toHaveLength(2);
  for (const e of t.edges) {
    const c = classifyEdge(e);
    expect(c.kind).toBe('circle');
    if (c.kind !== 'circle') continue;
    expect(Math.abs(c.radius - 4)).toBeLessThan(1e-6);
    expect(c.sweep).toBeGreaterThanOrEqual(FULL_SWEEP);
    expect(Math.abs(c.normal[2])).toBeCloseTo(1, 9);
    expect(Math.hypot(c.center[0], c.center[1])).toBeLessThan(1e-6);
  }
});

test('열린 원호 모서리: circle, sweep ≈ 원호 각도', () => {
  const pts: Vec3[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = 0.2 + (Math.PI * i) / 10;
    pts.push([3 + 6 * Math.cos(a), 6 * Math.sin(a), 2]);
  }
  const c = classifyEdge({ faces: [0, 1], points: pts, closed: false });
  expect(c.kind).toBe('circle');
  if (c.kind !== 'circle') return;
  expect(Math.abs(c.radius - 6)).toBeLessThan(1e-6);
  expect(Math.abs(c.sweep - Math.PI)).toBeLessThan(1e-9);
});

test('상자 모서리: line', () => {
  const t = buildTopology(makeBox(10, 20, 30));
  for (const e of t.edges) expect(classifyEdge(e).kind).toBe('line');
});

test('점 3개 미만 / 일직선 점들의 원 맞춤: other', () => {
  expect(fitCircle([]).kind).toBe('other');
  expect(fitCircle([[0, 0, 0], [1, 1, 1]]).kind).toBe('other');
  expect(fitCircle([[0, 0, 0], [1, 2, 3], [2, 4, 6], [3, 6, 9]]).kind).toBe('other');
});

test('float32로 반올림된 꼭짓점(실제 메쉬 수준)도 원통·평면으로 판정, radius 0.01mm 이내', () => {
  const p = transformPart(makeCylinder(3.2, 18, 40), [1, 2, -0.7], 0.9, [150, -80, 42]);
  const part = { ...p, positions: new Float64Array(Float32Array.from(p.positions)) };
  const c = classifyFace(part, 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind === 'cylinder') {
    expect(Math.abs(c.radius - 3.2)).toBeLessThan(0.01);
    expect(c.sweep).toBeGreaterThanOrEqual(FULL_SWEEP);
  }
  expect(classifyFace(part, 1).kind).toBe('plane');
  for (const e of buildTopology(part).edges) {
    const k = classifyEdge(e);
    expect(k.kind).toBe('circle');
    if (k.kind === 'circle') expect(Math.abs(k.radius - 3.2)).toBeLessThan(0.01);
  }
});

test('R50 원통 끝을 1.5° 비스듬히 자른 모서리(타원): other', () => {
  const t = (1.5 * Math.PI) / 180;
  const pts: Vec3[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (2 * Math.PI * i) / 96;
    pts.push([50 * Math.cos(a), 50 * Math.sin(a), 50 * Math.sin(a) * Math.tan(t)]);
  }
  expect(classifyEdge({ faces: [0, 1], points: pts, closed: true }).kind).toBe('other');
});

test('세 각도에 걸친 삼각형의 정확한 원통(엇갈린 띠): cylinder, radius 1e-6 이내', () => {
  const c = classifyFace(makeStaggeredCylinder(5, 48, () => 10), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind !== 'cylinder') return;
  expect(Math.abs(c.radius - 5)).toBeLessThan(1e-6);
  expect(Math.abs(c.axisDir[2])).toBeCloseTo(1, 9);
  expect(c.length).toBeCloseTo(10, 6);
});

test('안장 모양 위 경계(R4 구멍이 R20 가로 원통과 만남): cylinder radius 4 ± 1e-6', () => {
  const part = makeStaggeredCylinder(4, 48, (a) => Math.sqrt(400 - (4 * Math.sin(a)) ** 2));
  const c = classifyFace(transformPart(part, [0.2, 1, 0.4], 0.7, [10, 20, -5]), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind !== 'cylinder') return;
  expect(Math.abs(c.radius - 4)).toBeLessThan(1e-6);
  expect(c.sweep).toBeGreaterThanOrEqual(FULL_SWEEP);
  // 더 심한 안장(z = 10 + 1.5·cos 2a): 법선의 축 방향 성분이 커서 초기 축이 어긋난다
  const s = classifyFace(makeStaggeredCylinder(5, 48, (a) => 10 + 1.5 * Math.cos(2 * a)), 0);
  expect(s.kind).toBe('cylinder');
  if (s.kind === 'cylinder') expect(Math.abs(s.radius - 5)).toBeLessThan(1e-6);
});

test('원뿔 R10 L30, 드래프트 1°, 0.2°, 0.05°: other', () => {
  for (const d of [1, 0.2, 0.05]) expect(classifyFace(makeDraftCone(10, 30, d, 48), 0).kind).toBe('other');
});

test('토러스 필렛: other', () => {
  expect(classifyFace(makeTorusFillet(20, 3, 48, 8), 0).kind).toBe('other');
});

/** R50 원통 조각: 각도 −S/2..S/2 를 6분할, 높이 20 (3행). dev(i) = 반지름 편차, f32 = float32 반올림 */
function narrowR50(deg: number, dev: (i: number) => number, offset = 0, f32 = false): Part {
  const S = (deg * Math.PI) / 180;
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= 2; j++)
    for (let i = 0; i <= 6; i++) {
      const a = (S * i) / 6 - S / 2, rr = 50 + dev(i);
      const p = [offset + rr * Math.cos(a), offset + rr * Math.sin(a), offset + 10 * j];
      pos.push(...p.map((x) => (f32 ? Math.fround(x) : x)));
    }
  const id = (i: number, j: number) => j * 7 + i;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 6; i++) idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  return { name: 'narrow', positions: new Float64Array(pos), indices: new Uint32Array(idx), faces: [{ first: 0, last: 23 }], color: null };
}

test('좁은 R50 조각(5°, 10°, 20°)에 0.003mm 반지름 편차: 반지름이 정해지지 않으므로 other', () => {
  for (const deg of [5, 10, 20])
    expect(classifyFace(narrowR50(deg, (i) => 0.003 * Math.cos((Math.PI * i) / 3)), 0).kind).toBe('other');
});

test('정확한 R50 float32 조각(오프셋 300, 5°): other 이거나 반지름 0.005 이내', () => {
  const c = classifyFace(narrowR50(5, () => 0, 300, true), 0);
  if (c.kind === 'cylinder') expect(Math.abs(c.radius - 50)).toBeLessThan(0.005);
  else expect(c.kind).toBe('other');
});

test('Ø8 구멍(한 바퀴)은 그대로 cylinder', () => {
  const c = classifyFace(makeCylinder(4, 12, 32), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind === 'cylinder') expect(Math.abs(c.radius - 4)).toBeLessThan(1e-6);
});

test('짧은 원호 모서리(R50, 8°)에 0.003mm 편차: other', () => {
  const pts: Vec3[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = ((8 * Math.PI) / 180) * (i / 8), rr = 50 + 0.003 * Math.cos((Math.PI * i) / 4);
    pts.push([rr * Math.cos(a), rr * Math.sin(a), 0]);
  }
  expect(classifyEdge({ faces: [0, 1], points: pts, closed: false }).kind).toBe('other');
});

test('정확한 R50 조각(20°, float64): cylinder, 반지름 1e-6 이내', () => {
  const c = classifyFace(narrowR50(20, () => 0), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind === 'cylinder') expect(Math.abs(c.radius - 50)).toBeLessThan(1e-6);
});

test('삼각형이 아주 많은 면(20만 개)도 스택 넘침 없이 평면으로 판정', () => {
  const n = 320;
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(i, j, 5);
  const id = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  const part = { name: 'big', positions: new Float64Array(pos), indices: new Uint32Array(idx), faces: [{ first: 0, last: idx.length / 3 - 1 }], color: null };
  expect(idx.length / 3).toBeGreaterThan(200000);
  expect(classifyFace(part, 0).kind).toBe('plane');
});

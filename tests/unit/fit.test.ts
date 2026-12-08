import { expect, test } from 'vitest';
import { classifyEdge, classifyFace, fitCircle, FULL_SWEEP } from '../../src/geom/fit';
import { buildTopology } from '../../src/geom/topology';
import { dot } from '../../src/geom/vec';
import type { Vec3 } from '../../src/geom/types';
import { makeBox, makeCylinder } from '../helpers/shapes';
import { makeConePatch, makeCylinderPatch, makeSpherePatch, transformPart } from '../helpers/patches';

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
  const c = classifyFace(makeCylinderPatch(5, 10, 0, Math.PI / 2, 12), 0);
  expect(c.kind).toBe('cylinder');
  if (c.kind !== 'cylinder') return;
  expect(Math.abs(c.radius - 5)).toBeLessThan(1e-6);
  expect(Math.abs(c.sweep - Math.PI / 2)).toBeLessThan(0.05);
  expect(c.length).toBeCloseTo(10, 6);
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

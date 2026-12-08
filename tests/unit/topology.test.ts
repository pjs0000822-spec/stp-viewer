import { expect, test } from 'vitest';
import { buildTopology } from '../../src/geom/topology';
import { distance } from '../../src/geom/vec';
import { makeBox, makeCylinder, makeOpenSquare, makeTube } from '../helpers/shapes';

test('상자: 모서리 12개, 꼭짓점 8개, closed=true', () => {
  const t = buildTopology(makeBox(10, 20, 30));
  expect(t.edges).toHaveLength(12);
  expect(t.vertices).toHaveLength(8);
  expect(t.closed).toBe(true);
  expect(t.faceOfTriangle).toHaveLength(12);
  expect(Array.from(t.faceOfTriangle)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
});

test('상자: 각 모서리 길이는 w, d, h 중 하나', () => {
  const t = buildTopology(makeBox(10, 20, 30));
  const lens = t.edges.map((e) => distance(e.points[0], e.points[e.points.length - 1]));
  for (const l of lens) expect([10, 20, 30].some((x) => Math.abs(x - l) < 1e-9)).toBe(true);
  for (const x of [10, 20, 30]) expect(lens.filter((l) => Math.abs(l - x) < 1e-9)).toHaveLength(4);
});

test('원통(32분할): 모서리 2개 모두 closed, 점 32개, 이음선(seam)은 모서리가 아님', () => {
  const t = buildTopology(makeCylinder(5, 12, 32));
  expect(t.edges).toHaveLength(2);
  for (const e of t.edges) {
    expect(e.closed).toBe(true);
    expect(e.points).toHaveLength(32);
  }
  expect(t.vertices).toHaveLength(0);
  expect(t.closed).toBe(true);
});

test('파이프: 모서리 4개 모두 closed', () => {
  const t = buildTopology(makeTube(10, 8, 20, 24));
  expect(t.edges).toHaveLength(4);
  expect(t.edges.every((e) => e.closed && e.points.length === 24)).toBe(true);
});

test('열린 사각형: closed=false, 모서리 0개', () => {
  const t = buildTopology(makeOpenSquare(10));
  expect(t.closed).toBe(false);
  expect(t.edges).toHaveLength(0);
});

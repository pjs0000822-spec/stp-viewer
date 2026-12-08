import { describe, expect, test } from 'vitest';
import { areaOf, bboxOf, volumeOf } from '../../src/geom/mass';
import { buildTopology } from '../../src/geom/topology';
import { makeBox, makeCylinder, makeOpenSquare } from '../helpers/shapes';

describe('mass', () => {
  test('상자 2×3×4: 부피 24, 표면적 52, bbox size [2,3,4]', () => {
    const b = makeBox(2, 3, 4);
    expect(volumeOf(b)).toBeCloseTo(24, 9);
    expect(areaOf(b)).toBeCloseTo(52, 9);
    const bb = bboxOf([b]);
    expect(bb.min).toEqual([0, 0, 0]);
    expect(bb.max).toEqual([2, 3, 4]);
    expect(bb.size).toEqual([2, 3, 4]);
  });

  test('원점에서 멀리 옮긴 상자도 부피 24 (1e-6)', () => {
    const b = makeBox(2, 3, 4);
    for (let i = 0; i < b.positions.length; i += 3) {
      b.positions[i] += 1e5;
      b.positions[i + 1] -= 2e5;
      b.positions[i + 2] += 3e5;
    }
    expect(Math.abs(volumeOf(b) - 24)).toBeLessThan(1e-6);
    expect(bboxOf([b]).size[0]).toBeCloseTo(2, 6);
  });

  test('makeCylinder(10, 5, 256): 부피가 π·100·5의 0.1% 이내', () => {
    const v = volumeOf(makeCylinder(10, 5, 256));
    expect(Math.abs(v - Math.PI * 100 * 5) / (Math.PI * 100 * 5)).toBeLessThan(0.001);
  });

  test('open shell: makeOpenSquare의 areaOf는 size², buildTopology(...).closed는 false', () => {
    const s = makeOpenSquare(7);
    expect(areaOf(s)).toBeCloseTo(49, 9);
    expect(buildTopology(s).closed).toBe(false);
  });

  test('bboxOf는 여러 부품을 합친다', () => {
    const a = makeBox(1, 1, 1);
    const b = makeBox(1, 1, 1);
    for (let i = 0; i < b.positions.length; i += 3) b.positions[i] += 5;
    expect(bboxOf([a, b]).size).toEqual([6, 1, 1]);
  });
});

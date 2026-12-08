import { describe, expect, test } from 'vitest';
import { raycastPart } from '../../src/geom/ray';
import { makeBox } from '../helpers/shapes';

describe('raycastPart', () => {
  const box = makeBox(2, 3, 4);

  test('상자 +Z 면 중심에서 -Z로 쏘면 t = h, 반대편 면의 삼각형', () => {
    const hit = raycastPart(box, [1, 1.5, 4], [0, 0, -1], 1e-6);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeCloseTo(4, 9);
    expect(hit!.point[2]).toBeCloseTo(0, 9);
    // -Z 면은 다섯 번째 면(삼각형 8, 9)
    expect([8, 9]).toContain(hit!.triangle);
  });

  test('밖에서 안쪽으로도 양면 판정', () => {
    const hit = raycastPart(box, [1, 1.5, 10], [0, 0, -1], 0);
    expect(hit!.t).toBeCloseTo(6, 9);
    expect([10, 11]).toContain(hit!.triangle);
  });

  test('빗나가는 광선: null', () => {
    expect(raycastPart(box, [10, 10, 10], [0, 0, -1], 0)).toBeNull();
    expect(raycastPart(box, [1, 1, 10], [0, 0, 1], 0)).toBeNull();
  });
});

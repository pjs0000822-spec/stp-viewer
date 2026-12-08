import { expect, test } from 'vitest';
import { eigenSym3 } from '../../src/geom/vec';

test('eigenSym3: diag(3,1,2) → values [1,2,3]', () => {
  const { values } = eigenSym3([[3, 0, 0], [0, 1, 0], [0, 0, 2]]);
  expect(values[0]).toBeCloseTo(1, 12);
  expect(values[1]).toBeCloseTo(2, 12);
  expect(values[2]).toBeCloseTo(3, 12);
});

test('eigenSym3: 회전시킨 대칭행렬의 고유벡터가 M·v = λ·v를 1e-9로 만족', () => {
  const R = (ax: number, ay: number) => {
    const [cx, sx, cy, sy] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
    const rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
    const ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
    return rx.map((row) => [0, 1, 2].map((j) => row[0] * ry[0][j] + row[1] * ry[1][j] + row[2] * ry[2][j]));
  };
  const r = R(0.7, 1.1);
  const d = [5, 2, 11];
  const M = [0, 1, 2].map((i) => [0, 1, 2].map((j) => d[0] * r[i][0] * r[j][0] + d[1] * r[i][1] * r[j][1] + d[2] * r[i][2] * r[j][2]));
  const { values, vectors } = eigenSym3(M);
  expect(values[0]).toBeCloseTo(2, 9);
  expect(values[1]).toBeCloseTo(5, 9);
  expect(values[2]).toBeCloseTo(11, 9);
  for (let k = 0; k < 3; k++) {
    const v = vectors[k];
    for (let i = 0; i < 3; i++) {
      const mv = M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2];
      expect(Math.abs(mv - values[k] * v[i])).toBeLessThan(1e-9);
    }
  }
});

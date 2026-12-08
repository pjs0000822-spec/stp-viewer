import type { Part, Vec3 } from './types';

export interface Hit { t: number; triangle: number; point: Vec3 }

/** Möller–Trumbore, 양면 판정. t > tMin 중 가장 가까운 교점. 삼각형 전수 검사. */
export function raycastPart(part: Part, origin: Vec3, dir: Vec3, tMin: number): Hit | null {
  const { positions: P, indices: I } = part;
  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = dir;
  let bestT = Infinity;
  let bestTri = -1;
  for (let t = 0; t < I.length / 3; t++) {
    const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue; // 평행 또는 퇴화
    const inv = 1 / det;
    const sx = ox - P[a], sy = oy - P[a + 1], sz = oz - P[a + 2];
    const u = (sx * px + sy * py + sz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (dist > tMin && dist < bestT) {
      bestT = dist;
      bestTri = t;
    }
  }
  if (bestTri < 0) return null;
  return {
    t: bestT,
    triangle: bestTri,
    point: [ox + dx * bestT, oy + dy * bestT, oz + dz * bestT],
  };
}

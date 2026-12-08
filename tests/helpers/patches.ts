import type { Part, Vec3 } from '../../src/geom/types';

/** (u,v) 격자로 면 하나짜리 Part를 만든다. f(i,j)가 꼭짓점 좌표. */
function gridPart(name: string, nu: number, nv: number, f: (i: number, j: number) => Vec3): Part {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...f(i, j));
  const id = (i: number, j: number) => j * (nu + 1) + i;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1));
      idx.push(id(i, j), id(i + 1, j + 1), id(i, j + 1));
    }
  return {
    name,
    positions: new Float64Array(pos),
    indices: new Uint32Array(idx),
    faces: [{ first: 0, last: idx.length / 3 - 1 }],
    color: null,
  };
}

/** 반지름 r, 높이 h, 각도 a0..a1 의 원통 조각 (축 = Z) */
export function makeCylinderPatch(r: number, h: number, a0: number, a1: number, nu: number, nv = 2): Part {
  return gridPart('cylinder-patch', nu, nv, (i, j) => {
    const a = a0 + ((a1 - a0) * i) / nu;
    return [r * Math.cos(a), r * Math.sin(a), (h * j) / nv];
  });
}

/** 반지름 r 구의 일부: 경도 0..lon, 위도 lat0..lat1 */
export function makeSpherePatch(r: number, lon: number, lat0: number, lat1: number, n: number): Part {
  return gridPart('sphere-patch', n, n, (i, j) => {
    const a = (lon * i) / n;
    const b = lat0 + ((lat1 - lat0) * j) / n;
    return [r * Math.cos(b) * Math.cos(a), r * Math.cos(b) * Math.sin(a), r * Math.sin(b)];
  });
}

/** 원뿔 조각: z=0에서 반지름 r0, z=h에서 반지름 r1, 각도 0..sweep */
export function makeConePatch(r0: number, r1: number, h: number, sweep: number, n: number): Part {
  return gridPart('cone-patch', n, 2, (i, j) => {
    const a = (sweep * i) / n;
    const r = r0 + ((r1 - r0) * j) / 2;
    return [r * Math.cos(a), r * Math.sin(a), (h * j) / 2];
  });
}

/** 모든 꼭짓점을 회전(축 axis, 각 angle) 후 평행이동 */
export function transformPart(part: Part, axis: Vec3, angle: number, offset: Vec3): Part {
  const l = Math.hypot(...axis);
  const [x, y, z] = [axis[0] / l, axis[1] / l, axis[2] / l];
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const R = [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
  const p = part.positions;
  const out = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++)
      out[i + k] = R[k][0] * p[i] + R[k][1] * p[i + 1] + R[k][2] * p[i + 2] + offset[k];
  }
  return { ...part, positions: out };
}

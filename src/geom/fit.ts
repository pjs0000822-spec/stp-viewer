import type { Edge, Part, Vec3 } from './types';
import { add, cross, dot, eigenSym3, length, normalize, scale, sub } from './vec';

export type FaceClass =
  | { kind: 'plane'; point: Vec3; normal: Vec3 }
  | { kind: 'cylinder'; axisPoint: Vec3; axisDir: Vec3; radius: number; sweep: number; length: number } // sweep: 라디안, length: 축 방향 범위
  | { kind: 'other' };
export type EdgeClass =
  | { kind: 'line'; a: Vec3; b: Vec3 }
  | { kind: 'circle'; center: Vec3; normal: Vec3; radius: number; sweep: number }
  | { kind: 'other' };

/** 이 이상이면 한 바퀴로 본다 */
export const FULL_SWEEP = 2 * Math.PI - 0.02;

const TWO_PI = 2 * Math.PI;
/** 3·σr 가 이보다 크면 반지름을 정확값으로 볼 수 없다 (mm). σr 은 radiusUncertain 참고 */
const MAX_RADIUS_3SIGMA = 0.005;
const OTHER = { kind: 'other' } as const;

/**
 * 잔차 허용 오차(mm) = 0.004 + 4·2^-24·(맞추는 점들의 최대 |좌표|).
 * 둘째 항은 큰 좌표에서의 float32 반올림을 흡수한다. 크기에 비례하는 항을 두지 않아야
 * 비스듬히 잘린 큰 원통(타원)이나 원뿔이 정확값으로 통과하지 않는다.
 */
function tolerance(points: Vec3[]): number {
  return 0.004 + float32Noise(points);
}

/** 큰 좌표에서의 float32 반올림 크기 = 4·2^-24·(최대 |좌표|) */
function float32Noise(points: Vec3[]): number {
  let m = 0;
  for (const p of points) m = Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2]));
  return 4 * 2 ** -24 * m;
}

/**
 * 반지름이 잘 정해지지 않았는가 (좁은 원호 등).
 * σ_point = max(실제 잔차 RMS, float32 반올림, 1e-5 mm), σr = σ_point·√C[r,r] (C = (JᵀJ)⁻¹), 3·σr > 0.005 mm 이면 true.
 */
function radiusUncertain(points: Vec3[], sumSq: number, crr: number): boolean {
  const sigmaPoint = Math.max(Math.sqrt(sumSq / points.length), float32Noise(points), 1e-5);
  return !(3 * sigmaPoint * Math.sqrt(crr) <= MAX_RADIUS_3SIGMA);
}

function centroid(points: Vec3[]): Vec3 {
  let c: Vec3 = [0, 0, 0];
  for (const p of points) c = add(c, p);
  return scale(c, 1 / points.length);
}

/** n에 수직인 단위 기저 두 개 */
function basis(n: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize(cross(n, helper));
  return [u, cross(n, u)];
}

/** 3x3 선형계 (부분 피벗 가우스 소거). 특이하면 null */
function solve3(A: number[][], b: number[]): Vec3 | null {
  const m = A.map((r, i) => [...r, b[i]]);
  const big = Math.max(...A.flat().map(Math.abs));
  if (!(big > 0)) return null;
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-12 * big) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = c + 1; r < 3; r++) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = m[r][3];
    for (let k = r + 1; k < 3; k++) s -= m[r][k] * x[k];
    x[r] = s / m[r][r];
  }
  return x as Vec3;
}

interface Circle2 { cx: number; cy: number; r: number }

/** 대수적 원 맞춤(Kåsa). 중심을 빼고 크기를 맞춘 뒤 푼다. 일직선이면 null */
function kasa(pts: [number, number][]): Circle2 | null {
  const n = pts.length;
  if (n < 3) return null;
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= n; my /= n;
  let s = 0;
  for (const [x, y] of pts) s += (x - mx) ** 2 + (y - my) ** 2;
  s = Math.sqrt(s / n);
  if (!(s > 0)) return null;
  // 2D 분산의 짧은 축이 거의 0이면 일직선
  let sxx = 0, sxy = 0, syy = 0;
  for (const [x0, y0] of pts) {
    const x = (x0 - mx) / s, y = (y0 - my) / s;
    sxx += x * x; sxy += x * y; syy += y * y;
  }
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const minor = tr / 2 - Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  if (minor < 1e-10 * tr) return null;
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (const [x0, y0] of pts) {
    const x = (x0 - mx) / s, y = (y0 - my) / s;
    const row = [x, y, 1];
    const z = x * x + y * y;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) A[i][j] += row[i] * row[j];
      b[i] -= row[i] * z;
    }
  }
  const sol = solve3(A, b);
  if (!sol) return null;
  const [D, E, F] = sol;
  const r2 = (D * D + E * E) / 4 - F;
  if (!(r2 > 0) || !Number.isFinite(r2)) return null;
  return { cx: mx + (-D / 2) * s, cy: my + (-E / 2) * s, r: Math.sqrt(r2) * s };
}

/** 정렬한 각도에서 가장 큰 빈틈과 그 다음 빈틈 */
function gaps(angles: number[]): { max: number; second: number; distinct: number } {
  const a = angles.slice().sort((x, y) => x - y);
  const u: number[] = [];
  for (const x of a) if (!u.length || x - u[u.length - 1] > 1e-9) u.push(x);
  if (u.length > 1 && u[0] + TWO_PI - u[u.length - 1] <= 1e-9) u.pop();
  if (u.length < 2) return { max: TWO_PI, second: 0, distinct: u.length };
  let max = 0, second = 0;
  for (let i = 0; i < u.length; i++) {
    const g = i + 1 < u.length ? u[i + 1] - u[i] : u[0] + TWO_PI - u[i];
    if (g > max) { second = max; max = g; } else if (g > second) second = g;
  }
  return { max, second, distinct: u.length };
}

/**
 * 원통 면의 sweep. 가장 큰 빈틈이 분할 간격 하나 정도(다음 빈틈의 1.5배 이하)면 한 바퀴로 보고
 * 분할 간격 하나를 더해 2π. 그렇지 않으면 그 빈틈은 실제로 비어 있는 구간이므로 2π − 빈틈.
 */
function faceSweep(angles: number[]): number {
  const g = gaps(angles);
  if (g.distinct >= 3 && g.max <= 1.5 * g.second) return TWO_PI; // = 2π − 빈틈 + 분할 간격(= 빈틈)
  return TWO_PI - g.max;
}

function faceData(part: Part, face: number) {
  const { positions: P, indices: I } = part;
  const f = part.faces[face];
  const nTri = I.length / 3;
  const ids = new Set<number>();
  const tris: { n: Vec3; area: number }[] = [];
  const at = (i: number): Vec3 => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  if (f)
    for (let t = f.first; t <= f.last && t < nTri; t++) {
      const a = I[3 * t], b = I[3 * t + 1], c = I[3 * t + 2];
      ids.add(a); ids.add(b); ids.add(c);
      const cr = cross(sub(at(b), at(a)), sub(at(c), at(a)));
      const l = length(cr);
      if (l > 0) tris.push({ n: scale(cr, 1 / l), area: l / 2 });
    }
  return { verts: [...ids].map(at), tris };
}

export function classifyFace(part: Part, face: number): FaceClass {
  const { verts, tris } = faceData(part, face);
  if (verts.length < 3 || tris.length === 0) return OTHER;
  const tol = tolerance(verts);
  const maxArea = Math.max(...tris.map((t) => t.area));
  // 크기에 비해 너무 가는 삼각형은 법선이 불안정하므로 방향 판정에서 뺀다
  const good = tris.filter((t) => t.area > 1e-12 * maxArea);

  // 평면
  let sum: Vec3 = [0, 0, 0];
  for (const t of good) sum = add(sum, scale(t.n, t.area));
  const normal = normalize(sum);
  if (length(normal) > 0 && good.every((t) => dot(t.n, normal) >= 1 - 1e-6)) {
    const point = centroid(verts);
    if (verts.every((v) => Math.abs(dot(sub(v, point), normal)) < tol)) return { kind: 'plane', point, normal };
  }

  // 원통: 법선 공분산의 최소 고유벡터를 축의 초기값으로 (느슨한 관문), 그 뒤 반지름 잔차 최소제곱으로 다듬는다
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const t of good)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += t.area * t.n[i] * t.n[j];
  const { values, vectors } = eigenSym3(M);
  if (!(values[2] > 0) || values[0] / values[2] >= 1e-2) return OTHER;
  const fit = fitCylinder(verts, vectors[0]);
  if (!fit) return OTHER;
  const { axis, center, r, crr } = fit;
  const [u, v] = basis(axis);
  let lo = Infinity, hi = -Infinity, sumSq = 0;
  const angles: number[] = [];
  for (const p of verts) {
    const d = sub(p, center);
    const h = dot(d, axis);
    const x = dot(d, u), y = dot(d, v);
    const res = Math.hypot(x, y) - r;
    if (Math.abs(res) >= tol) return OTHER;
    sumSq += res * res;
    angles.push(Math.atan2(y, x));
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  // 좁은 원호에서는 잔차가 작아도 반지름이 잘 정해지지 않는다
  if (radiusUncertain(verts, sumSq, crr)) return OTHER;
  return {
    kind: 'cylinder',
    axisPoint: add(center, scale(axis, lo)), // 면의 축 방향 시작점
    axisDir: axis,
    radius: r,
    sweep: faceSweep(angles),
    length: hi - lo,
  };
}

/** n×n 선형계 (부분 피벗 가우스 소거). 특이하면 null */
function solveN(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((r, i) => [...r, b[i]]);
  const big = Math.max(...A.flat().map(Math.abs));
  if (!(big > 0)) return null;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-14 * big) return null;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = c + 1; r < n; r++) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let k = r + 1; k < n; k++) s -= m[r][k] * x[k];
    x[r] = s / m[r][r];
  }
  return x;
}

/**
 * 원통 맞춤: 초기 축 a0 에 수직인 평면에서 Kåsa로 중심·반지름을 잡고,
 * 축 방향(2) + 축 위치(2) + 반지름(1)을 반지름 잔차 |(p−c)×a| − r 의 Gauss–Newton으로 다듬는다.
 * 축 위치 c는 매 단계 꼭짓점들의 축 방향 평균 위치로 옮겨 둔다.
 */
function fitCylinder(verts: Vec3[], a0: Vec3): { axis: Vec3; center: Vec3; r: number; crr: number } | null {
  const o = centroid(verts);
  const [u0, v0] = basis(a0);
  const c0 = kasa(verts.map((p): [number, number] => [dot(sub(p, o), u0), dot(sub(p, o), v0)]));
  if (!c0) return null;
  let axis = a0;
  let center = add(o, add(scale(u0, c0.cx), scale(v0, c0.cy)));
  let r = c0.r;
  const residuals = (ax: Vec3, ce: Vec3, rr: number) => {
    let s = 0;
    for (const p of verts) {
      const d = sub(p, ce);
      s += (length(sub(d, scale(ax, dot(d, ax)))) - rr) ** 2;
    }
    return s;
  };
  let err = residuals(axis, center, r);
  for (let it = 0; it < 30 && err > 0; it++) {
    const [u, v] = basis(axis);
    const { JTJ, JTr } = cylinderNormalEq(verts, axis, center, r);
    const step = solveN(JTJ, JTr.map((x) => -x));
    if (!step) break;
    const nAxis = normalize(add(axis, add(scale(u, step[0]), scale(v, step[1]))));
    let nCenter = add(center, add(scale(u, step[2]), scale(v, step[3])));
    let mean = 0;
    for (const p of verts) mean += dot(sub(p, nCenter), nAxis);
    nCenter = add(nCenter, scale(nAxis, mean / verts.length));
    const nR = r + step[4];
    const nErr = residuals(nAxis, nCenter, nR);
    if (!(nErr <= err)) break;
    const small = Math.hypot(...step) < 1e-15 * (1 + r);
    axis = nAxis; center = nCenter; r = nR;
    const done = small || err - nErr <= 1e-30 + 1e-16 * err;
    err = nErr;
    if (done) break;
  }
  if (!(r > 0) || !Number.isFinite(r)) return null;
  return { axis, center, r, crr: radiusVariance(cylinderNormalEq(verts, axis, center, r).JTJ) };
}

/** 원통 5변수(축 기울기 2, 축 위치 2, 반지름)의 JᵀJ, Jᵀr. 잔차 = |(p−c)×a| − r */
function cylinderNormalEq(verts: Vec3[], axis: Vec3, center: Vec3, r: number) {
  const [u, v] = basis(axis);
  const JTJ = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  const JTr = [0, 0, 0, 0, 0];
  for (const p of verts) {
    const d = sub(p, center);
    const h = dot(d, axis);
    const w = sub(d, scale(axis, h));
    const rho = length(w);
    if (rho === 0) continue;
    const wh = scale(w, 1 / rho);
    const wu = dot(wh, u), wv = dot(wh, v);
    const J = [-h * wu, -h * wv, -wu, -wv, -1];
    const res = rho - r;
    for (let i = 0; i < 5; i++) {
      JTr[i] += J[i] * res;
      for (let j = 0; j < 5; j++) JTJ[i][j] += J[i] * J[j];
    }
  }
  return { JTJ, JTr };
}

/** C = (JᵀJ)⁻¹ 의 마지막(반지름) 대각 성분. 특이하면 Infinity */
function radiusVariance(JTJ: number[][]): number {
  const n = JTJ.length;
  const e = new Array(n).fill(0);
  e[n - 1] = 1;
  const x = solveN(JTJ, e);
  return x && x[n - 1] > 0 && Number.isFinite(x[n - 1]) ? x[n - 1] : Infinity;
}

/**
 * 3D 점들에 평면을 맞추고 그 평면에서 원을 맞춘다. 점 3개 미만·일직선·평면 밖·잔차 초과면 other.
 * closed=true면 한 바퀴(2π), 아니면 양 끝점이 포함된 원호로 보고 2π − 가장 큰 빈틈.
 */
export function fitCircle(points: Vec3[], closed = false): EdgeClass {
  if (points.length < 3) return OTHER;
  const tol = tolerance(points);
  const o = centroid(points);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of points) {
    const d = sub(p, o);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j];
  }
  const { values, vectors } = eigenSym3(C);
  if (!(values[2] > 0) || values[1] < 1e-12 * values[2]) return OTHER; // 일직선
  const normal = vectors[0];
  const [u, v] = basis(normal);
  const pts2: [number, number][] = [];
  for (const p of points) {
    const d = sub(p, o);
    if (Math.abs(dot(d, normal)) >= tol) return OTHER;
    pts2.push([dot(d, u), dot(d, v)]);
  }
  const c = kasa(pts2);
  if (!c) return OTHER;
  const angles: number[] = [];
  const JTJ = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let sumSq = 0;
  for (const [x, y] of pts2) {
    const rho = Math.hypot(x - c.cx, y - c.cy);
    if (Math.abs(rho - c.r) >= tol || rho === 0) return OTHER;
    sumSq += (rho - c.r) ** 2;
    angles.push(Math.atan2(y - c.cy, x - c.cx));
    const J = [-(x - c.cx) / rho, -(y - c.cy) / rho, -1]; // 변수: 중심 x, y, 반지름
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) JTJ[i][j] += J[i] * J[j];
  }
  if (radiusUncertain(points, sumSq, radiusVariance(JTJ))) return OTHER; // 짧은 원호
  return {
    kind: 'circle',
    center: add(o, add(scale(u, c.cx), scale(v, c.cy))),
    normal,
    radius: c.r,
    sweep: closed ? TWO_PI : TWO_PI - gaps(angles).max,
  };
}

export function classifyEdge(edge: Edge): EdgeClass {
  const pts = edge.points;
  if (pts.length < 2) return OTHER;
  const tol = tolerance(pts);
  if (!edge.closed) {
    const a = pts[0], b = pts[pts.length - 1];
    const ab = sub(b, a);
    const L = length(ab);
    if (L > 0) {
      const dir = scale(ab, 1 / L);
      const onLine = pts.every((p) => {
        const d = sub(p, a);
        return length(sub(d, scale(dir, dot(d, dir)))) < tol;
      });
      if (onLine) return { kind: 'line', a, b };
    }
  }
  return fitCircle(pts, edge.closed);
}

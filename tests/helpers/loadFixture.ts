// node 전용: occt-import-js를 직접 불러 fixture를 Model/ModelCtx로 만든다. 브라우저 코드는 쓰지 않는다.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { READ_PARAMS, toModel } from '../../src/io/convert';
import { add, dot, scale, sub } from '../../src/geom/vec';
import type { Pick, Vec3 } from '../../src/geom/types';
import { makeContext, type ModelCtx } from '../../src/measure/context';

const require = createRequire(import.meta.url);
export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');

interface Occt { ReadStepFile(content: Uint8Array, params: object | null): unknown }
let occtP: Promise<Occt> | null = null;

export function getOcct(): Promise<Occt> {
  if (!occtP) {
    const factory = require('occt-import-js') as (opts?: object) => Promise<Occt>;
    const wasmPath = require.resolve('occt-import-js/dist/occt-import-js.wasm');
    occtP = factory({ locateFile: () => wasmPath });
  }
  return occtP;
}

/** 바이트를 READ_PARAMS로 읽은 occt 원본 결과 */
export async function readStepBytes(bytes: Uint8Array): Promise<unknown> {
  return (await getOcct()).ReadStepFile(bytes, READ_PARAMS);
}

const cache = new Map<string, Promise<ModelCtx>>();
export function loadFixture(name: string): Promise<ModelCtx> {
  let p = cache.get(name);
  if (!p) {
    p = readStepBytes(new Uint8Array(readFileSync(join(FIXTURES, name)))).then((r) => makeContext(toModel(r)));
    cache.set(name, p);
  }
  return p;
}

/** 점 p에서 삼각형 abc 위 가장 가까운 점 (Ericson, Real-Time Collision Detection 5.1.5) */
function closestOnTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, scale(ab, d1 / (d1 - d3)));
  const cp = sub(p, c);
  const d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, scale(ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, scale(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const denom = 1 / (va + vb + vc);
  return add(a, add(scale(ab, vb * denom), scale(ac, vc * denom)));
}

const dist2 = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** point에 가장 가까운 삼각형의 face pick (point는 그 삼각형 위 가장 가까운 점) */
export function pickFaceNear(ctx: ModelCtx, point: Vec3): Pick {
  let best: Pick | null = null;
  let bestD = Infinity;
  ctx.parts.forEach((pc, part) => {
    const { positions: P, indices: I } = pc.part;
    const at = (i: number): Vec3 => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    for (let t = 0; t < I.length / 3; t++) {
      const q = closestOnTriangle(point, at(I[3 * t]), at(I[3 * t + 1]), at(I[3 * t + 2]));
      const d = dist2(q, point);
      if (d < bestD) {
        bestD = d;
        best = { part, type: 'face', face: pc.topo.faceOfTriangle[t], triangle: t, point: q };
      }
    }
  });
  if (!best) throw new Error('삼각형이 없습니다');
  return best;
}

/** point에 가장 가까운 모서리의 edge pick (point는 그 폴리라인 위 가장 가까운 점) */
export function pickEdgeNear(ctx: ModelCtx, point: Vec3): Pick {
  let best: Pick | null = null;
  let bestD = Infinity;
  ctx.parts.forEach((pc, part) => {
    pc.topo.edges.forEach((e, ei) => {
      const pts = e.points;
      const n = e.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < Math.max(n, 1); i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const ab = sub(b, a);
        const L2 = dot(ab, ab);
        const s = L2 > 0 ? Math.min(1, Math.max(0, dot(sub(point, a), ab) / L2)) : 0;
        const q = add(a, scale(ab, s));
        const d = dist2(q, point);
        if (d < bestD) {
          bestD = d;
          best = { part, type: 'edge', edge: ei, point: q };
        }
      }
    });
  });
  if (!best) throw new Error('모서리가 없습니다');
  return best;
}

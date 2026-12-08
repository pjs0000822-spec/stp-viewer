// 스펙 12장 위험 확인: occt-import-js를 node에서 직접 불러 fixture를 읽는다.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const fixtures = join(root, 'fixtures');

const READ_PARAMS = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.001,
  angularDeflection: 0.1,
};

interface OcctMesh {
  name: string;
  color?: [number, number, number];
  brep_faces: { first: number; last: number; color: [number, number, number] | null }[];
  attributes: { position: { array: number[] }; normal?: { array: number[] } };
  index: { array: number[] };
}
interface OcctResult {
  success: boolean;
  meshes: OcctMesh[];
}
interface Occt {
  ReadStepFile(content: Uint8Array, params: object | null): OcctResult;
}

type Expected = Record<string, { volume: number; area: number; bbox: [number, number, number] }>;
const expected: Expected = JSON.parse(readFileSync(join(fixtures, 'expected.json'), 'utf8'));

let occt: Occt;
const cache = new Map<string, OcctResult>();

function read(name: string): OcctResult {
  let r = cache.get(name);
  if (!r) {
    r = occt.ReadStepFile(new Uint8Array(readFileSync(join(fixtures, name))), READ_PARAMS);
    cache.set(name, r);
  }
  expect(r.success).toBe(true);
  return r;
}

function bbox(r: OcctResult) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const m of r.meshes) {
    const p = m.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[i + k]);
        max[k] = Math.max(max[k], p[i + k]);
      }
    }
  }
  return { min, max, size: [0, 1, 2].map((k) => max[k] - min[k]) };
}

/** 닫힌 메시의 부피 (원점 기준 사면체 부호 부피 합). */
function volume(r: OcctResult): number {
  let v = 0;
  for (const m of r.meshes) {
    const p = m.attributes.position.array;
    const idx = m.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      v +=
        (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) -
          p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) +
          p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6;
    }
  }
  return v;
}

beforeAll(async () => {
  const factory = require('occt-import-js') as (opts?: object) => Promise<Occt>;
  const wasmPath = require.resolve('occt-import-js/dist/occt-import-js.wasm');
  occt = await factory({ locateFile: () => wasmPath });
});

describe('occt-import-js spike', () => {
  test('면별 삼각형 범위가 온다', () => {
    for (const name of ['block.step', 'tube.step', 'assembly.step']) {
      const r = read(name);
      expect(r.meshes.length).toBeGreaterThan(0);
      for (const m of r.meshes) {
        const triCount = m.index.array.length / 3;
        expect(Array.isArray(m.brep_faces)).toBe(true);
        expect(m.brep_faces.length).toBeGreaterThan(0);
        // 범위는 [first, last] 포함, 이어 붙이면 0..triCount-1 을 빈틈·겹침 없이 덮는다
        let next = 0;
        for (const f of m.brep_faces) {
          expect(f.first).toBe(next);
          expect(f.last).toBeGreaterThanOrEqual(f.first);
          next = f.last + 1;
        }
        expect(next).toBe(triCount);
      }
    }
    // block: 면 개수 = 평면 6 + 필렛 4 + 관통 구멍 2 + 막힌 구멍 벽 1 + 바닥 1 = 14
    expect(read('block.step').meshes[0].brep_faces.length).toBe(14);
  });

  test('Ø8 구멍 면의 꼭짓점은 반지름 4.000 ± 0.001 위에 있다', () => {
    const m = read('block.step').meshes[0];
    const p = m.attributes.position.array;
    const idx = m.index.array;
    let found = 0;
    for (const [cx, cy] of [[30, 40], [90, 40]]) {
      // 축 (cx,cy,z) 근처(반지름 < 4.5)의 꼭짓점만 쓰는 면을 찾는다
      for (const f of m.brep_faces) {
        const radii: number[] = [];
        for (let t = f.first; t <= f.last; t++) {
          for (let k = 0; k < 3; k++) {
            const v = idx[t * 3 + k] * 3;
            radii.push(Math.hypot(p[v] - cx, p[v + 1] - cy));
          }
        }
        if (Math.max(...radii) > 4.5) continue;
        found++;
        for (const rad of radii) expect(Math.abs(rad - 4)).toBeLessThanOrEqual(0.001);
      }
    }
    expect(found).toBeGreaterThanOrEqual(2);
  });

  test('메시 부피가 expected.json의 0.5% 이내', () => {
    for (const name of ['block', 'tube']) {
      const v = volume(read(`${name}.step`));
      const e = expected[name].volume;
      expect(Math.abs(v - e) / e).toBeLessThanOrEqual(0.005);
    }
  });

  test('assembly placement: 전체 bbox가 expected와 0.01 이내', () => {
    const b = bbox(read('assembly.step'));
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(b.size[k] - expected.assembly.bbox[k])).toBeLessThanOrEqual(0.01);
    }
    // 원통은 (100,0,0)으로 옮기고 Y축으로 90° 돌린 것: x 100..120, y/z -5..5
    expect(b.min[0]).toBeCloseTo(0, 2);
    expect(b.max[0]).toBeCloseTo(120, 2);
    expect(b.min[1]).toBeCloseTo(-5, 2);
    expect(b.min[2]).toBeCloseTo(-5, 2);
  });

  test('block_m: bbox가 120000 × 80000 × 25000', () => {
    const b = bbox(read('block_m.step'));
    const want = [120000, 80000, 25000];
    for (let k = 0; k < 3; k++) expect(Math.abs(b.size[k] - want[k])).toBeLessThanOrEqual(0.01);
  });
});

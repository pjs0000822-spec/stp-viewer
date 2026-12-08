// 실제 fixture STEP 파일을 occt-import-js로 읽어 toModel → 측정 도구까지 끝에서 끝으로 확인한다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { bboxOf } from '../../src/geom/mass';
import type { Vec3 } from '../../src/geom/types';
import { toModel } from '../../src/io/convert';
import { measureAngle } from '../../src/measure/angle';
import type { ModelCtx } from '../../src/measure/context';
import { measureDiameter } from '../../src/measure/diameter';
import { measureDistance } from '../../src/measure/distance';
import { measureLength } from '../../src/measure/length';
import { measureMass } from '../../src/measure/mass';
import { measureThickness } from '../../src/measure/thickness';
import type { MeasureResult } from '../../src/measure/types';
import { FIXTURES, loadFixture, pickEdgeNear, pickFaceNear, readStepBytes } from '../helpers/loadFixture';

type Expected = Record<string, { volume: number; area: number; bbox: Vec3 }>;
const expected: Expected = JSON.parse(readFileSync(join(FIXTURES, 'expected.json'), 'utf8'));

function values(r: MeasureResult): Record<string, { value: number; approx: boolean }> {
  if (!r.ok) throw new Error(`측정 실패: ${r.reason}`);
  return Object.fromEntries(r.values.map((v) => [v.label, { value: v.value, approx: v.approx }]));
}

function expectBbox(ctx: ModelCtx, want: Vec3) {
  const b = bboxOf(ctx.model.parts);
  for (let k = 0; k < 3; k++) expect(Math.abs(b.size[k] - want[k])).toBeLessThanOrEqual(0.01);
}

const within = (got: number, want: number, rel: number) => expect(Math.abs(got - want) / want).toBeLessThanOrEqual(rel);

describe('block.step', () => {
  test('block: bbox 120 × 80 × 25 (0.01)', async () => {
    const ctx = await loadFixture('block.step');
    expect(ctx.model.parts.length).toBe(1);
    expect(ctx.model.parts[0].faces.length).toBe(14);
    expectBbox(ctx, [120, 80, 25]);
  });

  test('block: 구멍 (30,40) 옆면 → 지름 8.00 (0.01), 원통 길이 25', async () => {
    const ctx = await loadFixture('block.step');
    const v = values(measureDiameter(ctx, pickFaceNear(ctx, [34, 40, 12.5])));
    expect(Math.abs(v['지름'].value - 8)).toBeLessThanOrEqual(0.01);
    expect(v['지름'].approx).toBe(false);
    expect(Math.abs(v['원통 길이'].value - 25)).toBeLessThanOrEqual(0.01);
  });

  test('block: 막힌 구멍 (60,20) 옆면 → 지름 12.00, 원통 길이 10', async () => {
    const ctx = await loadFixture('block.step');
    const v = values(measureDiameter(ctx, pickFaceNear(ctx, [66, 20, 20])));
    expect(Math.abs(v['지름'].value - 12)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(v['원통 길이'].value - 10)).toBeLessThanOrEqual(0.01);
  });

  test('block: 필렛 면 → R 5.00, 지름 라벨 없음', async () => {
    const ctx = await loadFixture('block.step');
    const s = 5 * Math.SQRT1_2;
    // 네 모서리 필렛 모두
    for (const [cx, cy, sx, sy] of [[5, 5, -1, -1], [115, 5, 1, -1], [115, 75, 1, 1], [5, 75, -1, 1]]) {
      const v = values(measureDiameter(ctx, pickFaceNear(ctx, [cx + sx * s, cy + sy * s, 12.5])));
      expect(v['지름']).toBeUndefined();
      expect(Math.abs(v['R'].value - 5)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(v['원통 길이'].value - 25)).toBeLessThanOrEqual(0.01);
    }
  });

  test('block: 두 Ø8 구멍 옆면 사이 거리 → 60.00', async () => {
    const ctx = await loadFixture('block.step');
    const a = pickFaceNear(ctx, [34, 40, 12.5]);
    const b = pickFaceNear(ctx, [94, 40, 12.5]);
    const v = values(measureDistance(ctx, a, b));
    expect(Math.abs(v['거리'].value - 60)).toBeLessThanOrEqual(0.01);
    expect(v['거리'].approx).toBe(false);
  });

  test('block: 구멍 (30,40) 위 가장자리(원 모서리) + 구멍 (90,40) 벽 z=10 → 60.00, 정확', async () => {
    const ctx = await loadFixture('block.step');
    const rim = pickEdgeNear(ctx, [34, 40, 25]);
    const wall = pickFaceNear(ctx, [94, 40, 10]);
    expect(rim.type).toBe('edge');
    expect(wall.type).toBe('face');
    for (const r of [measureDistance(ctx, rim, wall), measureDistance(ctx, wall, rim)]) {
      const v = values(r);
      expect(Math.abs(v['거리'].value - 60)).toBeLessThanOrEqual(0.01);
      expect(v['거리'].approx).toBe(false);
      expect(Math.abs(v['ΔZ'].value)).toBeLessThanOrEqual(0.01);
    }
  });

  test('block: 구멍 (30,40) 위 가장자리(원 중심) ↔ 윗면 바깥 직선 모서리 (y=0, z=25) → 40.00, 정확', async () => {
    const ctx = await loadFixture('block.step');
    const rim = pickEdgeNear(ctx, [34, 40, 25]);
    const edge = pickEdgeNear(ctx, [80, 0, 25]); // 찍은 곳은 구멍과 X가 다름
    expect(edge.type).toBe('edge');
    for (const r of [measureDistance(ctx, rim, edge), measureDistance(ctx, edge, rim)]) {
      const v = values(r);
      expect(Math.abs(v['거리'].value - 40)).toBeLessThanOrEqual(0.01);
      expect(v['거리'].approx).toBe(false);
      expect(Math.abs(v['ΔX'].value)).toBeLessThanOrEqual(0.01);
    }
  });

  test('block: 구멍 (30,40) 벽 + 옆면 X=0 → 30.00, 정확', async () => {
    const ctx = await loadFixture('block.step');
    const v = values(measureDistance(ctx, pickFaceNear(ctx, [34, 40, 12.5]), pickFaceNear(ctx, [0, 20, 5])));
    expect(Math.abs(v['거리'].value - 30)).toBeLessThanOrEqual(0.01);
    expect(v['거리'].approx).toBe(false);
  });

  test('block: 꼭짓점 (0,5,25) + 반대편 면 X=120 → 120.00, 정확', async () => {
    const ctx = await loadFixture('block.step');
    const vertex = { part: 0, type: 'vertex' as const, point: [0, 5, 25] as Vec3 };
    const v = values(measureDistance(ctx, vertex, pickFaceNear(ctx, [120, 40, 3])));
    expect(Math.abs(v['거리'].value - 120)).toBeLessThanOrEqual(0.01);
    expect(v['거리'].approx).toBe(false);
  });

  test('block: 윗면 (10,10,25)에서 두께 → 25.00, approx false', async () => {
    const ctx = await loadFixture('block.step');
    const v = values(measureThickness(ctx, pickFaceNear(ctx, [10, 10, 25])));
    expect(Math.abs(v['두께'].value - 25)).toBeLessThanOrEqual(0.01);
    expect(v['두께'].approx).toBe(false);
  });

  test('block: 길이 120 쪽의 직선 모서리 길이 → 110.00 (필렛 R5 두 개 제외)', async () => {
    const ctx = await loadFixture('block.step');
    for (const p of [[60, 0, 25], [60, 0, 0], [60, 80, 25], [60, 80, 0]] as Vec3[]) {
      const v = values(measureLength(ctx, pickEdgeNear(ctx, p)));
      expect(Math.abs(v['길이'].value - 110)).toBeLessThanOrEqual(0.01);
      expect(v['길이'].approx).toBe(false);
    }
  });

  test('block: 부피·표면적이 expected의 0.5% 이내, 강 7.85 중량 = 부피/1000×7.85', async () => {
    const ctx = await loadFixture('block.step');
    const v = values(measureMass(ctx, 7.85));
    within(v['부피'].value, expected.block.volume, 0.005);
    within(v['표면적'].value, expected.block.area, 0.005);
    expect(v['중량'].value).toBeCloseTo((v['부피'].value / 1000) * 7.85, 9);
    within(v['중량'].value, (expected.block.volume / 1000) * 7.85, 0.005);
  });
});

describe('다른 fixture', () => {
  test('wedge: 빗면과 Y=0 면의 각도 → 30.00 (0.01)', async () => {
    const ctx = await loadFixture('wedge.step');
    const h = 50 * Math.tan(Math.PI / 6);
    const hyp = pickFaceNear(ctx, [25, h / 2, 10]);
    const bottom = pickFaceNear(ctx, [25, 0, 10]);
    expect(hyp.type === 'face' && bottom.type === 'face' && hyp.face !== bottom.face).toBe(true);
    const v = values(measureAngle(ctx, hyp, bottom));
    expect(Math.abs(v['각도'].value - 30)).toBeLessThanOrEqual(0.01);
    expectBbox(ctx, expected.wedge.bbox);
  });

  test('tube: 바깥 면 두께 → 5 ± 0.1%, approx true; 부피 0.5% 이내', async () => {
    const ctx = await loadFixture('tube.step');
    for (const p of [[20, 0, 50], [0, 20, 30], [-20 * Math.SQRT1_2, -20 * Math.SQRT1_2, 70]] as Vec3[]) {
      const v = values(measureThickness(ctx, pickFaceNear(ctx, p)));
      within(v['두께'].value, 5, 0.001);
      expect(v['두께'].approx).toBe(true);
    }
    // 안쪽 면에서도 바깥쪽(재료 쪽)으로 5
    const inner = values(measureThickness(ctx, pickFaceNear(ctx, [15, 0, 50])));
    within(inner['두께'].value, 5, 0.001);
    const m = values(measureMass(ctx, 7.85));
    within(m['부피'].value, expected.tube.volume, 0.005);
  });

  test('assembly placement: 부품 2개, bbox가 expected와 0.01 이내, 원통 지름 10.00', async () => {
    const ctx = await loadFixture('assembly.step');
    expect(ctx.model.parts.length).toBe(2);
    expectBbox(ctx, expected.assembly.bbox);
    const pick = pickFaceNear(ctx, [110, 0, 5]);
    expect(ctx.model.parts[pick.part].name).toBe('cylinder');
    const v = values(measureDiameter(ctx, pick));
    expect(Math.abs(v['지름'].value - 10)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(v['원통 길이'].value - 20)).toBeLessThanOrEqual(0.01);
    const m = values(measureMass(ctx, 7.85));
    within(m['부피'].value, expected.assembly.volume, 0.005);
  });

  test('open shell: surface.step은 열리고 bbox 50×50×0, 중량은 ok false', async () => {
    const ctx = await loadFixture('surface.step');
    expect(ctx.model.parts.length).toBe(1);
    expectBbox(ctx, [50, 50, 0]);
    const r = measureMass(ctx, 7.85);
    expect(r).toEqual({ ok: false, reason: '닫힌 형상이 아니라 부피를 계산할 수 없습니다' });
  });

  test('metre unit: block_m.step의 bbox 120000 × 80000 × 25000', async () => {
    const ctx = await loadFixture('block_m.step');
    expectBbox(ctx, [120000, 80000, 25000]);
  });

  test('garbage input: "hello" 바이트와 빈 바이트 → toModel이 "파일을 읽을 수 없습니다"로 throw', async () => {
    for (const bytes of [new TextEncoder().encode('hello'), new Uint8Array(0)]) {
      const r = await readStepBytes(bytes);
      expect(() => toModel(r)).toThrow('파일을 읽을 수 없습니다');
    }
    expect(() => toModel(null)).toThrow('파일을 읽을 수 없습니다');
    expect(() => toModel({ success: true, meshes: [] })).toThrow('파일을 읽을 수 없습니다');
  });

  test('깨진 mesh는 건너뛰고 그 수를 skipped로 알린다', () => {
    const good = { attributes: { position: { array: [0, 0, 0, 1, 0, 0, 0, 1, 0] } }, index: { array: [0, 1, 2] } };
    const nan = { attributes: { position: { array: [0, 0, 0, 1, 0, 0, NaN, 1, 0] } }, index: { array: [0, 1, 2] } };
    const badIndex = { attributes: { position: { array: [0, 0, 0, 1, 0, 0, 0, 1, 0] } }, index: { array: [0, 1, 7] } };
    const m = toModel({ success: true, meshes: [good, nan, 'x', badIndex] });
    expect(m.parts.length).toBe(1);
    expect(m.skipped).toBe(3);
    expect(toModel({ success: true, meshes: [good] }).skipped).toBe(0);
  });
});

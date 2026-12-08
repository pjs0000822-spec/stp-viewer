import { areaOf, volumeOf } from '../geom/mass';
import type { ModelCtx } from './context';
import { fail, type MeasureResult } from './types';

/** partIndex가 있으면 그 부품만, 없으면 전체 합. 부피 mm³ ÷ 1000 × 밀도 = g. 모두 approx. */
export function measureMass(ctx: ModelCtx, densityGPerCm3: number, partIndex?: number): MeasureResult {
  if (!(densityGPerCm3 > 0) || !Number.isFinite(densityGPerCm3)) return fail('밀도를 입력하세요');
  const parts = partIndex === undefined ? ctx.parts : ctx.parts.slice(partIndex, partIndex + 1);
  if (parts.length === 0 || parts.some((p) => !p.topo.closed)) return fail('닫힌 형상이 아니라 부피를 계산할 수 없습니다');
  let volume = 0, area = 0;
  for (const p of parts) {
    volume += volumeOf(p.part);
    area += areaOf(p.part);
  }
  return {
    ok: true,
    values: [
      { label: '부피', value: volume, unit: 'mm³', approx: true },
      { label: '표면적', value: area, unit: 'mm²', approx: true },
      { label: '중량', value: (volume / 1000) * densityGPerCm3, unit: 'g', approx: true },
    ],
    anchors: [],
  };
}

import type { Value } from './types';

/** 숫자+단위만 ("12.35 mm", "약 1.23 kg", "30.00°"). Ø·R 같은 접두는 화면에서 붙인다. */
export function formatValue(v: Value): string {
  let value = v.value;
  let unit: string = v.unit;
  if (v.unit === 'g' && Math.abs(Number(value.toFixed(2))) >= 1000) {
    value /= 1000;
    unit = 'kg';
  }
  const num = value.toFixed(2);
  const text = unit === '°' ? `${num}°` : `${num} ${unit}`;
  return v.approx ? `약 ${text}` : text;
}

/** 밀도 g/cm³. 직접 입력은 null */
export const MATERIALS: { id: string; name: string; density: number | null }[] = [
  { id: 'steel', name: '강', density: 7.85 },
  { id: 'stainless', name: '스테인리스', density: 7.93 },
  { id: 'aluminum', name: '알루미늄', density: 2.7 },
  { id: 'brass', name: '황동', density: 8.5 },
  { id: 'copper', name: '구리', density: 8.96 },
  { id: 'abs', name: 'ABS', density: 1.05 },
  { id: 'custom', name: '직접 입력', density: null },
];

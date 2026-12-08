import { describe, expect, test } from 'vitest';
import { formatValue, MATERIALS } from '../../src/measure/format';

const v = (value: number, unit: '°' | 'mm' | 'mm²' | 'mm³' | 'g', approx = false) => ({ label: 'x', value, unit, approx });

describe('formatValue', () => {
  test('{12.3456, mm, approx:false} → "12.35 mm"', () => {
    expect(formatValue(v(12.3456, 'mm'))).toBe('12.35 mm');
  });
  test('{12.3456, mm, approx:true} → "약 12.35 mm"', () => {
    expect(formatValue(v(12.3456, 'mm', true))).toBe('약 12.35 mm');
  });
  test('{1234.5, g} → "1.23 kg" (approx면 "약 1.23 kg"), {999.4, g} → "999.40 g"', () => {
    expect(formatValue(v(1234.5, 'g'))).toBe('1.23 kg');
    expect(formatValue(v(1234.5, 'g', true))).toBe('약 1.23 kg');
    expect(formatValue(v(999.4, 'g'))).toBe('999.40 g');
    expect(formatValue(v(999.999, 'g'))).toBe('1.00 kg');
  });
  test('{30, °} → "30.00°"', () => {
    expect(formatValue(v(30, '°'))).toBe('30.00°');
  });
  test('면적·부피 단위', () => {
    expect(formatValue(v(600, 'mm²', true))).toBe('약 600.00 mm²');
    expect(formatValue(v(1000, 'mm³'))).toBe('1000.00 mm³');
  });
});

describe('MATERIALS', () => {
  test('7개 재질과 밀도', () => {
    expect(MATERIALS.map((m) => [m.id, m.name, m.density])).toEqual([
      ['steel', '강', 7.85],
      ['stainless', '스테인리스', 7.93],
      ['aluminum', '알루미늄', 2.7],
      ['brass', '황동', 8.5],
      ['copper', '구리', 8.96],
      ['abs', 'ABS', 1.05],
      ['custom', '직접 입력', null],
    ]);
  });
});

import { describe, expect, test } from 'vitest';
import { formatBbox, formatResult, formatShort, skippedMessage } from '../../src/ui/results';
import type { Value } from '../../src/measure/types';

const v = (label: string, value: number, unit: Value['unit'] = 'mm', approx = false): Value => ({ label, value, unit, approx });

describe('결과 문구', () => {
  test('지름은 Ø, R은 R 접두, 나머지는 "라벨 값", " · "로 잇는다', () => {
    expect(formatResult({ ok: true, values: [v('지름', 8), v('원통 길이', 25)], anchors: [] })).toBe('지름 Ø8.00 mm · 원통 길이 25.00 mm');
    expect(formatResult({ ok: true, values: [v('R', 5), v('원통 길이', 25)], anchors: [] })).toBe('R5.00 mm · 원통 길이 25.00 mm');
    expect(formatResult({ ok: true, values: [v('두께', 12.345, 'mm', true)], anchors: [] })).toBe('두께 약 12.35 mm');
    expect(formatResult({ ok: true, values: [v('각도', 30, '°')], anchors: [] })).toBe('각도 30.00°');
    expect(formatResult({ ok: true, values: [v('중량', 1234, 'g', true)], anchors: [] })).toBe('중량 약 1.23 kg');
  });
  test('실패는 이유 그대로', () => {
    expect(formatResult({ ok: false, reason: '원통 면이 아닙니다' })).toBe('원통 면이 아닙니다');
  });
  test('3D 글자는 대표값(첫 값)만', () => {
    expect(formatShort(v('지름', 8))).toBe('Ø8.00 mm');
    expect(formatShort(v('R', 5))).toBe('R5.00 mm');
    expect(formatShort(v('거리', 60))).toBe('60.00 mm');
  });
  test('전체 크기', () => {
    expect(formatBbox([120, 80, 25])).toBe('전체 120.00 × 80.00 × 25.00 mm');
  });
});

test('skippedMessage: 읽지 못한 부품 수와 중량에서 빠진다는 안내, 0이면 null', () => {
  expect(skippedMessage(0)).toBeNull();
  expect(skippedMessage(undefined)).toBeNull();
  expect(skippedMessage(2)).toBe('일부 부품을 읽지 못했습니다 (2개). 전체 크기·중량에서 빠집니다');
});

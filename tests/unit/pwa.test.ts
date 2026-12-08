import { describe, expect, test, vi } from 'vitest';
import { updatePolicy } from '../../src/pwa';

describe('서비스 워커 업데이트 새로고침', () => {
  test('모델이 열려 있으면 새로고침을 미루고, 모델이 없을 때 화면으로 돌아오면 한 번만 새로고침', () => {
    let model = true;
    const reload = vi.fn();
    const p = updatePolicy(true, () => model, reload);
    p.controllerChanged();
    expect(reload).not.toHaveBeenCalled();
    p.visible();
    expect(reload).not.toHaveBeenCalled();
    model = false;
    p.visible();
    expect(reload).toHaveBeenCalledTimes(1);
    p.controllerChanged();
    p.visible();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('모델이 없으면 바로 새로고침, 첫 설치(이전 제어 SW 없음)는 새로고침하지 않음', () => {
    const reload = vi.fn();
    updatePolicy(true, () => false, reload).controllerChanged();
    expect(reload).toHaveBeenCalledTimes(1);
    const first = vi.fn();
    const p = updatePolicy(false, () => false, first);
    p.controllerChanged();
    p.visible();
    expect(first).not.toHaveBeenCalled();
  });
});

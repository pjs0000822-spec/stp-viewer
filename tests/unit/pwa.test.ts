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

  test('업데이트가 미뤄진 채 파일을 열려 하면 먼저 새로고침하고 열기를 그만두게 한다 (beforeOpen → true)', () => {
    const reload = vi.fn();
    const p = updatePolicy(true, () => true, reload);
    expect(p.beforeOpen()).toBe(false); // 업데이트 없음 → 그대로 연다
    expect(reload).not.toHaveBeenCalled();
    p.controllerChanged();
    expect(reload).not.toHaveBeenCalled();
    expect(p.beforeOpen()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // 새로고침을 이미 했으면 다시 하지 않는다 (열기도 막아 둔다)
    expect(p.beforeOpen()).toBe(true);
    p.visible();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('첫 설치(이전 제어 SW 없음)에서는 파일 열기를 막지 않는다', () => {
    const reload = vi.fn();
    const p = updatePolicy(false, () => true, reload);
    p.controllerChanged();
    expect(p.beforeOpen()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

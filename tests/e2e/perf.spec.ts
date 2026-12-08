import { expect, test } from '@playwright/test';
import { openFixture } from './helpers';

test.beforeEach(async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
});

test('block.step 열기 완료까지 15초 미만', async ({ page }) => {
  await page.goto('/');
  const t0 = Date.now();
  await openFixture(page, 'block.step');
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 120.00 × 80.00 × 25.00 mm');
  expect(Date.now() - t0).toBeLessThan(15000);
});

test('회전 30프레임의 평균 프레임 시간 50ms 미만', async ({ page }) => {
  await page.goto('/');
  await openFixture(page, 'block.step');
  const avg = await page.evaluate(async () => {
    const v = (window as any).__stp.viewer;
    const raf = () => new Promise<number>((r) => requestAnimationFrame(r));
    await raf();
    const t0 = performance.now();
    for (let i = 0; i < 30; i++) {
      v.rotateBy(8, 3);
      await raf();
    }
    return (performance.now() - t0) / 30;
  });
  console.log(`avg frame ${avg.toFixed(1)} ms`);
  expect(avg).toBeLessThan(50);
});

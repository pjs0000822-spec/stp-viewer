import { expect, type Page } from '@playwright/test';
import path from 'node:path';

export const fixture = (name: string) => path.resolve('fixtures', name);

export async function openFixture(page: Page, name: string) {
  await page.getByTestId('file-input').setInputFiles(fixture(name));
  await expect(page.getByTestId('file-name')).toHaveText(name);
  await expect(page.getByTestId('loading')).toBeHidden();
}

/** block.step을 연 뒤 Ø8 구멍 안쪽 면을 탭해 "지름 Ø8.00 mm"가 나오는지 확인 */
export async function measureHole(page: Page) {
  await openFixture(page, 'block.step');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.getByTestId('tool-diameter').click();
  const wall = [30 - 4 * Math.SQRT1_2, 40 + 4 * Math.SQRT1_2, 21];
  await page.evaluate(([q]) => {
    const v = (window as any).__stp.viewer;
    const s = v.project(q);
    v.zoomBy(10, s.x, s.y);
  }, [wall]);
  const s = await page.evaluate(([q]) => (window as any).__stp.viewer.project(q), [wall]);
  const box = (await page.getByTestId('view').boundingBox())!;
  await page.touchscreen.tap(box.x + s.x, box.y + s.y);
  await expect(page.getByTestId('result-measure')).toContainText('지름 Ø8.00 mm');
}

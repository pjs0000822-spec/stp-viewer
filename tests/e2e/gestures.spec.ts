import { expect, test, type CDPSession, type Page } from '@playwright/test';
import path from 'node:path';

const BLOCK = path.resolve('fixtures/block.step');

async function openBlock(page: Page) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(BLOCK);
  await page.waitForFunction(() => (window as any).__stp?.ctx);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** 캔버스 가운데(뷰포트 좌표) */
async function canvasCenter(page: Page) {
  const box = (await page.getByTestId('view').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** 고정된 한 점의 화면 투영: 회전하면 바뀐다 */
const probe = (page: Page) => page.evaluate(() => (window as any).__stp.viewer.project([3, 7, 11]));
const log = (page: Page): Promise<{ type: string; x: number; y: number }[]> =>
  page.evaluate(() => (window as any).__stp.gestureLog.slice());
const setMeasuring = (page: Page, on: boolean) => page.evaluate((v) => (window as any).__stp.setMeasuring(v), on);

type Pt = { x: number; y: number };
const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', pts: Pt[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y })) });

async function drag(cdp: CDPSession, from: Pt, to: Pt, steps = 8) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await touch(cdp, 'touchMove', [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }]);
  }
}

const moved = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

test('측정 중이 아닐 때 한 손가락 끌기는 회전 (project 결과가 바뀜)', async ({ page }) => {
  await openBlock(page);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  const before = await probe(page);
  await touch(cdp, 'touchStart', [c]);
  await drag(cdp, c, { x: c.x + 80, y: c.y + 30 });
  await touch(cdp, 'touchEnd', []);
  expect(moved(before, await probe(page))).toBeGreaterThan(5);
  expect(await log(page)).toEqual([]);
});

test('측정 중 짧은 탭 → onTap 1회, 회전 없음', async ({ page }) => {
  await openBlock(page);
  await setMeasuring(page, true);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  const before = await probe(page);
  await touch(cdp, 'touchStart', [c]);
  await touch(cdp, 'touchEnd', []);
  const l = await log(page);
  expect(l.map((e) => e.type)).toEqual(['tap']);
  const box = (await page.getByTestId('view').boundingBox())!;
  expect(l[0]!.x).toBeCloseTo(c.x - box.x, 0);
  expect(l[0]!.y).toBeCloseTo(c.y - box.y, 0);
  expect(moved(before, await probe(page))).toBeLessThan(0.01);
});

test('측정 중 400ms 누른 뒤 끌고 떼기 → onAimEnd 1회, 그동안 확대창 보임, 회전 없음', async ({ page }) => {
  await openBlock(page);
  await setMeasuring(page, true);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  const before = await probe(page);
  const mag = page.getByTestId('magnifier');
  await touch(cdp, 'touchStart', [c]);
  await page.waitForTimeout(400);
  await expect(mag).toBeVisible();
  const end = { x: c.x + 40, y: c.y + 20 };
  await drag(cdp, c, end);
  await expect(mag).toBeVisible();
  // 확대창은 손가락 위 80px, 지름 120px
  // 마지막 pointermove는 다음 프레임에 전달되므로 기다린다
  await expect.poll(async () => {
    const mb = (await mag.boundingBox())!;
    return [Math.round(mb.width), Math.round(mb.x + mb.width / 2), Math.round(mb.y + mb.height / 2)];
  }).toEqual([120, Math.round(end.x), Math.round(end.y - 80)]);
  await touch(cdp, 'touchEnd', []);
  await expect(mag).toBeHidden();
  const l = await log(page);
  const types = l.map((e) => e.type);
  expect(types.filter((t) => t === 'aimEnd')).toHaveLength(1);
  expect(types).not.toContain('tap');
  expect(types).toContain('aimMove');
  const box = (await page.getByTestId('view').boundingBox())!;
  const last = l[l.length - 1]!;
  expect(last.type).toBe('aimEnd');
  expect(last.x).toBeCloseTo(end.x - box.x, 0);
  expect(last.y).toBeCloseTo(end.y - box.y, 0);
  expect(moved(before, await probe(page))).toBeLessThan(0.01);
});

test('측정 중 바로 끌기 → 회전, onTap 없음', async ({ page }) => {
  await openBlock(page);
  await setMeasuring(page, true);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  const before = await probe(page);
  await touch(cdp, 'touchStart', [c]);
  await drag(cdp, c, { x: c.x + 80, y: c.y + 30 });
  await touch(cdp, 'touchEnd', []);
  expect(moved(before, await probe(page))).toBeGreaterThan(5);
  const types = (await log(page)).map((e) => e.type);
  expect(types).not.toContain('tap');
  expect(types).not.toContain('aimEnd');
  await expect(page.getByTestId('magnifier')).toBeHidden();
});

test('두 손가락 벌리기 → 확대', async ({ page }) => {
  await openBlock(page);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  const span = () => page.evaluate(() => {
    const v = (window as any).__stp.viewer;
    const a = v.project([0, 0, 0]), b = v.project([10, 0, 0]);
    return Math.hypot(a.x - b.x, a.y - b.y);
  });
  const before = await span();
  await touch(cdp, 'touchStart', [{ x: c.x - 30, y: c.y }, { x: c.x + 30, y: c.y }]);
  for (let i = 1; i <= 6; i++) await touch(cdp, 'touchMove', [{ x: c.x - 30 - 10 * i, y: c.y }, { x: c.x + 30 + 10 * i, y: c.y }]);
  await touch(cdp, 'touchEnd', []);
  expect(await span()).toBeGreaterThan(before * 1.5);
});

test('측정 중 320ms 가만히 눌렀다 떼기 → 탭 1회 (탭과 조준 사이 빈 구간 없음)', async ({ page }) => {
  await openBlock(page);
  await setMeasuring(page, true);
  const cdp = await page.context().newCDPSession(page);
  const c = await canvasCenter(page);
  await touch(cdp, 'touchStart', [c]);
  await page.waitForTimeout(320);
  await touch(cdp, 'touchEnd', []);
  expect((await log(page)).map((e) => e.type)).toEqual(['tap']);
  await expect(page.getByTestId('magnifier')).toHaveCount(0);
});

for (const [name, at] of [
  ['위쪽 끝', (b: { x: number; y: number; width: number }) => ({ x: b.x + b.width / 2, y: b.y + 20 })],
  ['왼쪽 끝', (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + 10, y: b.y + b.height / 2 })],
  ['왼쪽 위 구석', (b: { x: number; y: number }) => ({ x: b.x + 10, y: b.y + 20 })],
] as const) {
  test(`${name}에서 조준해도 확대창이 화면 안에 있고 손가락을 가리지 않는다`, async ({ page }) => {
    await openBlock(page);
    await setMeasuring(page, true);
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.getByTestId('view').boundingBox())!;
    const p = at(box as any);
    await touch(cdp, 'touchStart', [p]);
    await page.waitForTimeout(400);
    const mag = page.getByTestId('magnifier');
    await expect(mag).toBeVisible();
    const mb = (await mag.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(mb.x).toBeGreaterThanOrEqual(0);
    expect(mb.y).toBeGreaterThanOrEqual(0);
    expect(mb.x + mb.width).toBeLessThanOrEqual(vp.width);
    expect(mb.y + mb.height).toBeLessThanOrEqual(vp.height);
    const covers = p.x >= mb.x && p.x <= mb.x + mb.width && p.y >= mb.y && p.y <= mb.y + mb.height;
    expect(covers).toBe(false);
    await touch(cdp, 'touchEnd', []);
    await expect(mag).toBeHidden();
  });
}

test('조준을 시작하고 가만히 있어도 확대창에 지금 붙을 대상 강조(주황)가 보인다', async ({ page }) => {
  await openBlock(page);
  await page.getByTestId('tool-thickness').click();
  const cdp = await page.context().newCDPSession(page);
  const s = await page.evaluate(() => (window as any).__stp.viewer.project([60, 60, 25]));
  const box = (await page.getByTestId('view').boundingBox())!;
  const p = { x: box.x + s.x, y: box.y + s.y };
  await touch(cdp, 'touchStart', [p]);
  await page.waitForTimeout(450);
  await expect(page.getByTestId('magnifier')).toBeVisible();
  // 강조를 그린 프레임 뒤까지 기다린다 (손가락은 움직이지 않음)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const orange = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid=magnifier]')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 200 && d[i + 1]! > 100 && d[i + 1]! < 180 && d[i + 2]! < 90) n++;
    return n;
  });
  await touch(cdp, 'touchEnd', []);
  expect(orange).toBeGreaterThan(20);
});

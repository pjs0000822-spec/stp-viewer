import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

const BLOCK = path.resolve('fixtures/block.step');

async function openBlock(page: Page) {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(BLOCK);
  await page.waitForFunction(() => (window as any).__stp?.ctx);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test('block.step을 열면 캔버스에 형상이 그려진다', async ({ page }) => {
  await openBlock(page);
  expect(await page.evaluate(() => (window as any).__stp.ctx.model.parts.length)).toBe(1);
  const diff = await page.evaluate(() => {
    const c = document.querySelector('canvas')!;
    const copy = document.createElement('canvas');
    copy.width = c.width;
    copy.height = c.height;
    const g = copy.getContext('2d')!;
    g.drawImage(c, 0, 0);
    const px = (x: number, y: number) => Array.from(g.getImageData(x, y, 1, 1).data);
    const mid = px(c.width >> 1, c.height >> 1);
    const corner = px(2, 2);
    return { mid, corner };
  });
  expect(diff.mid).not.toEqual(diff.corner);
});

test('맞춤 후 bbox의 8개 모서리가 모두 화면 안에 투영된다', async ({ page }) => {
  await openBlock(page);
  const r = await page.evaluate(() => {
    const { viewer, ctx } = (window as any).__stp;
    viewer.fit();
    const c = document.querySelector('canvas')!;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const pc of ctx.parts) {
      const p = pc.part.positions;
      for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); }
    }
    const pts = [];
    for (let i = 0; i < 8; i++) pts.push(viewer.project([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]));
    return { pts, w: c.clientWidth, h: c.clientHeight };
  });
  expect(r.pts).toHaveLength(8);
  for (const p of r.pts) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(r.w);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(r.h);
  }
});

test('setView("top") 후 (0,0,25)와 (0,0,0)이 같은 화면 점에 투영된다', async ({ page }) => {
  await openBlock(page);
  const [a, b] = await page.evaluate(() => {
    const { viewer } = (window as any).__stp;
    viewer.setView('top');
    return [viewer.project([0, 0, 25]), viewer.project([0, 0, 0])];
  });
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
});

test('zoomBy: 커서 아래 점은 제자리, 바라보는 점의 깊이는 그대로', async ({ page }) => {
  await openBlock(page);
  const r = await page.evaluate(() => {
    const { viewer } = (window as any).__stp;
    const P = [100, 10, 25];
    const depth = () => {
      const d = viewer.rayAt(0, 0).dir;
      const t = viewer.target;
      return t.x * d[0] + t.y * d[1] + t.z * d[2];
    };
    const s0 = viewer.project(P);
    const d0 = depth();
    for (const f of [3, 0.5, 4, 0.2, 2]) viewer.zoomBy(f, s0.x, s0.y);
    return { s0, s1: viewer.project(P), d0, d1: depth() };
  });
  expect(Math.abs(r.s1.x - r.s0.x)).toBeLessThan(0.01);
  expect(Math.abs(r.s1.y - r.s0.y)).toBeLessThan(0.01);
  expect(Math.abs(r.d1 - r.d0)).toBeLessThan(1e-6);
});

test('화면 비율이 크게 바뀌면(가로 → 세로) 다시 맞춘다', async ({ page }) => {
  await page.setViewportSize({ width: 839, height: 412 });
  await openBlock(page);
  await page.setViewportSize({ width: 412, height: 839 });
  await page.waitForFunction(() => {
    const c = document.querySelector('canvas')!;
    return c.clientWidth < c.clientHeight;
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const r = await page.evaluate(() => {
    const { viewer } = (window as any).__stp;
    const c = document.querySelector('canvas')!;
    const pts = [];
    for (let i = 0; i < 8; i++) pts.push(viewer.project([i & 1 ? 120 : 0, i & 2 ? 80 : 0, i & 4 ? 25 : 0]));
    return { pts, w: c.clientWidth, h: c.clientHeight };
  });
  for (const p of r.pts) {
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x).toBeLessThanOrEqual(r.w);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeLessThanOrEqual(r.h);
  }
});

test('카메라에 붙은 조명의 target도 카메라에 붙어 (0,0,-1)에 있다', async ({ page }) => {
  await openBlock(page);
  const r = await page.evaluate(() => {
    const { viewer } = (window as any).__stp;
    const light = viewer.camera.children.find((o: any) => o.isDirectionalLight);
    return { parentIsCamera: light.target.parent === viewer.camera, pos: light.target.position.toArray() };
  });
  expect(r.parentIsCamera).toBe(true);
  expect(r.pos).toEqual([0, 0, -1]);
});

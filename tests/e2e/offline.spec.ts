import { expect, test } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fixture, measureHole, openFixture } from './helpers';

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};

async function ready(page: import('@playwright/test').Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('한 번 접속 후 context.setOffline(true) 하고 새로고침해도 block.step을 열어 Ø8.00을 잰다', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('file-input')).toBeAttached();
  await measureHole(page);
});

test('빌드 결과가 하위 경로에서도 동작: dist를 /sub/ 아래에서 서빙해 열기', async ({ page }) => {
  const root = path.resolve('dist');
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    if (!u.pathname.startsWith('/sub/')) { res.writeHead(404).end(); return; }
    let f = path.join(root, decodeURIComponent(u.pathname.slice(5)));
    if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
    if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' });
    createReadStream(f).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = (server.address() as { port: number }).port;
    await page.goto(`http://127.0.0.1:${port}/sub/`);
    await measureHole(page);
    const sw = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(sw).toBe(`http://127.0.0.1:${port}/sub/`);
  } finally {
    server.close();
  }
});

test('파일을 여는 동안 외부로 나가는 요청이 0건 (page.on("request")로 origin 외 요청 수집)', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const external: string[] = [];
  let same = 0;
  page.on('request', (r) => {
    const u = r.url();
    if (u.startsWith(origin)) same++;
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
  });
  await page.goto('/');
  await openFixture(page, 'block.step');
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 120.00 × 80.00 × 25.00 mm');
  expect(same).toBeGreaterThan(0);
  expect(external).toEqual([]);
});

test('서비스 워커가 즉시 활성화·제어한다 (skipWaiting, clientsClaim)', () => {
  const sw = readFileSync(path.resolve('dist/sw.js'), 'utf8');
  expect(sw).toContain('clientsClaim');
  expect(sw).toMatch(/skipWaiting\(\)/);
});

/** 새 서비스 워커가 넘겨받은 것처럼 controllerchange를 보낸다 (이미 SW가 제어 중인 페이지) */
const fakeUpdate = (page: import('@playwright/test').Page) =>
  page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));

test('모델이 열린 채 업데이트가 미뤄졌으면 [열기]를 누를 때 고르기 대신 새로고침하고 다시 열어 달라고 알린다', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openFixture(page, 'block.step');
  await fakeUpdate(page);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('file-name')).toHaveText('block.step'); // 측정 중인 화면은 그대로
  let chooser = false;
  page.on('filechooser', () => (chooser = true));
  await Promise.all([page.waitForEvent('load'), page.getByTestId('btn-open').click()]);
  await expect(page.getByTestId('empty-hint')).toHaveText('새 버전으로 바뀌었습니다. 파일을 다시 열어 주세요.');
  await expect(page.getByTestId('file-name')).toHaveText('');
  expect(chooser).toBe(false);
  // 알림은 한 번만, 새 버전에서는 그대로 열린다
  await measureHole(page);
  await page.reload();
  await expect(page.getByTestId('empty-hint')).toHaveText('[열기]를 눌러 STP 파일을 고르세요');
});

test('파일을 고르는 동안 업데이트가 들어왔으면 옛 워커로 읽지 않고 새로고침한다', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openFixture(page, 'block.step');
  await fakeUpdate(page);
  await Promise.all([page.waitForEvent('load'), page.getByTestId('file-input').setInputFiles(fixture('block.step'))]);
  await expect(page.getByTestId('empty-hint')).toHaveText('새 버전으로 바뀌었습니다. 파일을 다시 열어 주세요.');
  await expect(page.getByTestId('error-banner')).toBeHidden();
});

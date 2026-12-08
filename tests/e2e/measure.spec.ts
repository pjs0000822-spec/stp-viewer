import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const fixture = (name: string) => path.resolve('fixtures', name);
const expected = JSON.parse(readFileSync(fixture('expected.json'), 'utf8'));

type Vec3 = [number, number, number];

async function open(page: Page, name: string) {
  await page.getByTestId('file-input').setInputFiles(fixture(name));
  await expect(page.getByTestId('file-name')).toHaveText(name);
  await expect(page.getByTestId('loading')).toBeHidden();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function start(page: Page, name = 'block.step') {
  await page.goto('/');
  await open(page, name);
}

/** 월드 점 p를 화면(뷰포트)에서 탭 */
async function tapAt(page: Page, p: Vec3) {
  const s = await page.evaluate((q) => (window as any).__stp.viewer.project(q), p);
  const box = (await page.getByTestId('view').boundingBox())!;
  expect(s.x).toBeGreaterThan(0);
  expect(s.y).toBeGreaterThan(0);
  expect(s.x).toBeLessThan(box.width);
  expect(s.y).toBeLessThan(box.height);
  await page.touchscreen.tap(box.x + s.x, box.y + s.y);
}

/** 월드 점 p의 화면 위치를 기준으로 factor배 확대 */
async function zoomAt(page: Page, p: Vec3, factor: number) {
  await page.evaluate(([q, f]) => {
    const v = (window as any).__stp.viewer;
    const s = v.project(q);
    v.zoomBy(f, s.x, s.y);
  }, [p, factor] as const);
}

const tool = (page: Page, id: string) => page.getByTestId(`tool-${id}`).click();
const result = (page: Page) => page.getByTestId('result-measure');
const annotationCount = (page: Page): Promise<number> => page.evaluate(() => (window as any).__stp.annotations.count());

/** "중량 약 1.85 kg" → 그램 */
async function massGrams(page: Page): Promise<number> {
  const text = (await result(page).textContent()) ?? '';
  const m = /중량 (약 )?([\d.]+) (k?g)/.exec(text);
  expect(m, text).not.toBeNull();
  expect(m![1]).toBe('약 ');
  return Number(m![2]) * (m![3] === 'kg' ? 1000 : 1);
}

test('block.step: result-bbox가 "전체 120.00 × 80.00 × 25.00 mm"', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 120.00 × 80.00 × 25.00 mm');
});

test('지름·R: Ø8 구멍 안쪽 면 탭 → result-measure에 "Ø8.00 mm"', async ({ page }) => {
  await start(page);
  await tool(page, 'diameter');
  await expect(result(page)).toHaveText('원통 면이나 원 모서리를 탭하세요');
  // iso(+X −Y +Z 쪽)에서 보이는 구멍 벽: 축 (30,40)에서 (−X +Y) 쪽
  const wall: Vec3 = [30 - 4 * Math.SQRT1_2, 40 + 4 * Math.SQRT1_2, 21];
  await zoomAt(page, wall, 10); // 위 원 모서리에 붙지 않을 만큼 (약 35px 떨어짐)
  await tapAt(page, wall);
  await expect(result(page)).toContainText('지름 Ø8.00 mm');
  await expect(result(page)).toContainText('원통 길이 25.00 mm');
  expect(await annotationCount(page)).toBe(1);
});

test('거리: 윗면에서 두 Ø8 구멍 가장자리(원 모서리) 탭 → "60.00 mm"', async ({ page }) => {
  await start(page);
  await tool(page, 'distance');
  await expect(result(page)).toHaveText('첫 번째 위치를 탭하세요');
  await tapAt(page, [30, 36, 25]);
  await expect(result(page)).toHaveText('두 번째 위치를 탭하세요');
  await tapAt(page, [90, 36, 25]);
  await expect(result(page)).toContainText('거리 60.00 mm');
});

test('두께: 윗면 탭 → "25.00 mm"', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  await expect(result(page)).toHaveText('면을 탭하세요');
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('두께 25.00 mm');
});

test('지름·R: 평평한 윗면 탭 → "원통 면이 아닙니다"', async ({ page }) => {
  await start(page);
  await tool(page, 'diameter');
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('원통 면이 아닙니다');
  expect(await annotationCount(page)).toBe(0);
});

test('중량: 강 선택 → 중량이 expected 부피×7.85의 0.5% 이내, "약" 포함; 알루미늄으로 바꾸면 값이 바뀜', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('material-select')).toBeHidden();
  await tool(page, 'mass');
  await expect(page.getByTestId('material-select')).toBeVisible();
  await expect(page.getByTestId('density-input')).toBeVisible();
  await page.getByTestId('material-select').selectOption('steel');
  await expect(result(page)).toContainText('중량 약');
  const steel = await massGrams(page);
  const want = (expected.block.volume / 1000) * 7.85;
  // kg 표시(소수 둘째 자리)의 반올림 오차 5g도 함께 허용
  expect(Math.abs(steel - want)).toBeLessThanOrEqual(want * 0.005 + 5);
  await page.getByTestId('material-select').selectOption('aluminum');
  await expect.poll(() => massGrams(page)).not.toBe(steel);
  const alu = await massGrams(page);
  expect(Math.abs(alu - (expected.block.volume / 1000) * 2.7)).toBeLessThanOrEqual((expected.block.volume / 1000) * 2.7 * 0.005);
  // 마지막 재질을 기억한다
  await page.reload();
  await tool(page, 'mass');
  await expect(page.getByTestId('material-select')).toHaveValue('aluminum');
});

test('중량: 직접 입력에 빈 값 → "밀도를 입력하세요"', async ({ page }) => {
  await start(page);
  await tool(page, 'mass');
  await page.getByTestId('material-select').selectOption('custom');
  await page.getByTestId('density-input').fill('');
  await expect(result(page)).toHaveText('밀도를 입력하세요');
  await page.getByTestId('density-input').fill('1');
  await expect(result(page)).toContainText('중량 약 235.8');
});

test('되돌리기는 마지막 측정만, 지우기는 전부 지운다 (annotation 개수로 확인)', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('두께 25.00 mm');
  await tapAt(page, [100, 60, 25]);
  await expect.poll(() => annotationCount(page)).toBe(2);
  await page.getByTestId('btn-undo').click();
  expect(await annotationCount(page)).toBe(1);
  // 진행 중인 pick 하나는 측정을 지우지 않고 그 pick만 지운다
  await tool(page, 'distance');
  await tapAt(page, [30, 36, 25]);
  await expect(result(page)).toHaveText('두 번째 위치를 탭하세요');
  await page.getByTestId('btn-undo').click();
  await expect(result(page)).toHaveText('첫 번째 위치를 탭하세요');
  expect(await annotationCount(page)).toBe(1);
  await tapAt(page, [30, 36, 25]);
  await tapAt(page, [90, 36, 25]);
  await expect.poll(() => annotationCount(page)).toBe(2);
  await page.getByTestId('btn-clear').click();
  expect(await annotationCount(page)).toBe(0);
  // 도구를 다시 누르면 해제: 보기 전용
  await tool(page, 'distance');
  await expect(page.getByTestId('tool-distance')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => (window as any).__stp.isMeasuring())).toBe(false);
});

test('새 파일을 열면 측정과 표시를 모두 비운다', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  await tapAt(page, [60, 60, 25]);
  await expect.poll(() => annotationCount(page)).toBe(1);
  await open(page, 'wedge.step');
  expect(await annotationCount(page)).toBe(0);
  await expect(result(page)).toHaveText('면을 탭하세요');
});

test('surface.step: 중량 → "닫힌 형상이 아니라 부피를 계산할 수 없습니다", bbox는 표시', async ({ page }) => {
  await start(page, 'surface.step');
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 50.00 × 50.00 × 0.00 mm');
  await tool(page, 'mass');
  await expect(result(page)).toHaveText('닫힌 형상이 아니라 부피를 계산할 수 없습니다');
});

test('조립품: 중량에서 부품을 탭하면 "선택 부품:" 값을 추가로 보인다', async ({ page }) => {
  await start(page, 'assembly.step');
  await tool(page, 'mass');
  await expect(result(page)).toContainText('중량 약');
  await expect(result(page)).not.toContainText('선택 부품:');
  await page.evaluate(() => (window as any).__stp.viewer.setView('top'));
  await tapAt(page, [5, 5, 10]); // 10 mm 정육면체 윗면
  await expect(result(page)).toContainText('선택 부품: 부피 약 1000.00 mm³');
});

test('깨진 파일: error-banner 표시, 이어서 block.step을 열면 정상', async ({ page }) => {
  await start(page);
  await page.getByTestId('file-input').setInputFiles({ name: 'broken.step', mimeType: 'application/octet-stream', buffer: Buffer.from('this is not a STEP file') });
  await expect(page.getByTestId('error-banner')).toBeVisible();
  await expect(page.getByTestId('error-banner')).toContainText('파일을 읽을 수 없습니다');
  // 이전 모델은 유지
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 120.00 × 80.00 × 25.00 mm');
  await expect(page.getByTestId('loading')).toBeHidden();
  await page.getByTestId('file-input').setInputFiles(fixture('wedge.step'));
  await expect(page.getByTestId('error-banner')).toBeHidden();
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 50.00 × 28.87 × 20.00 mm');
  await open(page, 'block.step');
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 120.00 × 80.00 × 25.00 mm');
});

test('50MB 초과 파일(가짜 File 크기): size-warning 표시, 취소하면 읽지 않음', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const f = new File(['x'], 'huge.step');
    Object.defineProperty(f, 'size', { value: 60 * 1024 * 1024 });
    f.arrayBuffer = () => {
      (window as any).__readHuge = true;
      return Promise.reject(new Error('읽으면 안 됨'));
    };
    (window as any).__stp.openFile(f);
  });
  await expect(page.getByTestId('size-warning')).toBeVisible();
  await expect(page.getByTestId('size-warning')).toContainText('60.0 MB');
  await page.getByTestId('size-cancel').click();
  await expect(page.getByTestId('size-warning')).toBeHidden();
  await expect(page.getByTestId('loading')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__readHuge ?? false)).toBe(false);
  expect(await page.evaluate(() => (window as any).__stp.ctx)).toBeNull();

  // 계속하면 읽는다
  await page.evaluate(() => {
    const f = new File(['x'], 'huge.step');
    Object.defineProperty(f, 'size', { value: 60 * 1024 * 1024 });
    f.arrayBuffer = () => {
      (window as any).__readHuge = true;
      return Promise.reject(new Error('테스트'));
    };
    (window as any).__stp.openFile(f);
  });
  await page.getByTestId('size-continue').click();
  await expect(page.getByTestId('error-banner')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__readHuge)).toBe(true);
});

test('화면 가로 넘침 없음: document.documentElement.scrollWidth <= innerWidth', async ({ page }) => {
  await start(page);
  for (const id of ['mass', 'distance']) {
    await tool(page, id);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(r.sw).toBeLessThanOrEqual(r.iw);
  }
  // 누르는 요소는 44×44 이상, 글자는 14px 이상
  const small = await page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, select, input:not([type=file])')) {
      if (el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) bad.push(`${el.dataset.testid} ${r.width}x${r.height}`);
    }
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (el.offsetParent === null || !el.childNodes.length) continue;
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(el).fontSize) < 14) bad.push(`font ${el.dataset.testid ?? el.tagName}`);
    }
    return bad;
  });
  expect(small).toEqual([]);
});

test('길게 눌러 조준하고 떼면 그 자리를 고른다 (두께)', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  const s = await page.evaluate(() => (window as any).__stp.viewer.project([60, 60, 25]));
  const box = (await page.getByTestId('view').boundingBox())!;
  const p = { x: box.x + s.x, y: box.y + s.y };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, pts: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: pts });
  await touch('touchStart', [p]);
  await page.waitForTimeout(450);
  await expect(page.getByTestId('magnifier')).toBeVisible();
  await touch('touchMove', [{ x: p.x + 10, y: p.y }]);
  await touch('touchMove', [{ x: p.x + 20, y: p.y }]);
  await touch('touchEnd', []);
  await expect(result(page)).toHaveText('두께 25.00 mm');
  await expect.poll(() => annotationCount(page)).toBe(1);
});

test('[방향] 메뉴에서 윗면을 고르면 위에서 본다, [맞춤]은 전체 보기', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('view-top')).toBeHidden();
  await page.getByTestId('btn-views').click();
  await page.getByTestId('view-top').click();
  await expect(page.getByTestId('view-top')).toBeHidden();
  const [a, b] = await page.evaluate(() => {
    const v = (window as any).__stp.viewer;
    return [v.project([0, 0, 25]), v.project([0, 0, 0])];
  });
  expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThanOrEqual(1);
  await page.evaluate(() => (window as any).__stp.viewer.zoomBy(8, 10, 10));
  await page.getByTestId('btn-fit').click();
  const box = (await page.getByTestId('view').boundingBox())!;
  const pts = await page.evaluate(() => {
    const v = (window as any).__stp.viewer;
    return [v.project([0, 0, 0]), v.project([120, 80, 25])];
  });
  for (const q of pts) {
    expect(q.x).toBeGreaterThanOrEqual(0);
    expect(q.x).toBeLessThanOrEqual(box.width);
    expect(q.y).toBeGreaterThanOrEqual(0);
    expect(q.y).toBeLessThanOrEqual(box.height);
  }
});

test.describe('맞춤 배율(확대 없음)에서 도구에 맞는 대상에 붙는다 (R13)', () => {
  test('지름·R: R5 필렛 한가운데 → "R5.00 mm"', async ({ page }) => {
    await start(page);
    await tool(page, 'diameter');
    const s = 5 * Math.SQRT1_2;
    await tapAt(page, [115 + s, 5 - s, 12.5]);
    await expect(result(page)).toContainText('R5.00 mm');
  });

  test('길이: 110 mm 모서리를 끝 가까이에서 탭 → "길이 110.00 mm"', async ({ page }) => {
    await start(page);
    await tool(page, 'length');
    await tapAt(page, [111, 0, 25]);
    await expect(result(page)).toHaveText('길이 110.00 mm');
  });

  test('두께: 윗면 모서리에서 6 mm 안쪽 → "두께 25.00 mm"', async ({ page }) => {
    await start(page);
    await tool(page, 'thickness');
    await tapAt(page, [60, 6, 25]);
    await expect(result(page)).toHaveText('두께 25.00 mm');
  });

  test('각도: 윗면과 앞면 → "각도 90.00°"', async ({ page }) => {
    await start(page);
    await tool(page, 'angle');
    await tapAt(page, [60, 60, 25]);
    await tapAt(page, [60, 0, 12.5]);
    await expect(result(page)).toHaveText('각도 90.00°');
  });
});

test('읽는 중에 다른 파일을 열면 이전 읽기는 조용히 취소되고 새 파일이 열린다 (R14)', async ({ page }) => {
  await page.goto('/');
  const [block, wedge] = ['block.step', 'wedge.step'].map((n) => readFileSync(fixture(n), 'latin1'));
  const errors = await page.evaluate(async ([a, b]) => {
    const toFile = (s: string, name: string) => new File([Uint8Array.from(s, (c) => c.charCodeAt(0))], name);
    const stp = (window as any).__stp;
    const first = stp.openFile(toFile(a!, 'block.step'));
    const second = stp.openFile(toFile(b!, 'wedge.step'));
    await Promise.all([first, second]);
    return null;
  }, [block, wedge]);
  expect(errors).toBeNull();
  await expect(page.getByTestId('loading')).toBeHidden();
  await expect(page.getByTestId('file-name')).toHaveText('wedge.step');
  await expect(page.getByTestId('result-bbox')).toHaveText('전체 50.00 × 28.87 × 20.00 mm');
  await expect(page.getByTestId('error-banner')).toBeHidden();
});

test('측정 계산이 예외를 던지면 "측정할 수 없습니다"를 보이고 다음 측정은 된다', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  await page.evaluate(() => {
    const pc = (window as any).__stp.ctx.parts[0];
    (window as any).__orig = pc.faceClass;
    pc.faceClass = () => {
      throw new RangeError('test');
    };
  });
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('측정할 수 없습니다');
  expect(await annotationCount(page)).toBe(0);
  await page.evaluate(() => {
    (window as any).__stp.ctx.parts[0].faceClass = (window as any).__orig;
  });
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('두께 25.00 mm');
});

test('측정 중 빈 곳을 탭하면 "형상을 탭하세요"를 잠깐 보이고 원래 문구(결과)로 돌아간다', async ({ page }) => {
  await start(page);
  await tool(page, 'thickness');
  await tapAt(page, [60, 60, 25]);
  await expect(result(page)).toHaveText('두께 25.00 mm');
  const box = (await page.getByTestId('view').boundingBox())!;
  await page.touchscreen.tap(box.x + 6, box.y + 6); // 왼쪽 위 구석: 형상 없음
  await expect(result(page)).toHaveText('형상을 탭하세요');
  await expect(result(page)).toHaveText('두께 25.00 mm', { timeout: 4000 });
  expect(await annotationCount(page)).toBe(1);
  // 진행 중 안내도 같은 방식
  await tool(page, 'distance');
  await page.touchscreen.tap(box.x + 6, box.y + 6);
  await expect(result(page)).toHaveText('형상을 탭하세요');
  await expect(result(page)).toHaveText('첫 번째 위치를 탭하세요', { timeout: 4000 });
});

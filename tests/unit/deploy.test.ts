// GitHub Pages 배포 워크플로가 단위 테스트 → 빌드 → dist/ 업로드·배포를 하는지 (e2e는 CI에서 돌리지 않음)
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const WF = '.github/workflows/pages.yml';

describe('GitHub Pages 배포 워크플로', () => {
  test('main push → npm ci, npm test, npm run build → dist/를 Pages에 배포', () => {
    expect(existsSync(WF)).toBe(true);
    const y = readFileSync(WF, 'utf8');
    expect(y).toMatch(/push:\s*\n\s*branches: \[main\]/);
    expect(y).toMatch(/pages: write/);
    expect(y).toMatch(/id-token: write/);
    expect(y).toMatch(/concurrency:\s*\n\s*group: pages/);
    expect(y).toMatch(/node-version: 22/);
    const order = ['npm ci', 'npm test', 'npm run build', 'actions/upload-pages-artifact', 'actions/deploy-pages'].map((s) => y.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(y).toMatch(/path: dist/);
    expect(y).not.toMatch(/e2e|playwright/i);
  });
});

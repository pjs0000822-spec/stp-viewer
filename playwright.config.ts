import { defineConfig, devices } from '@playwright/test';

const built = /(offline|perf)\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  workers: 1, // 프레임 시간 측정이 다른 테스트와 CPU를 다투지 않도록
  use: { ...devices['Pixel 7'], trace: 'off' },
  projects: [
    { name: 'dev', testIgnore: built, use: { baseURL: 'http://localhost:5173' } },
    { name: 'built', testMatch: built, use: { baseURL: 'http://localhost:4173' } },
  ],
  webServer: [
    { command: 'npm run dev -- --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true },
    { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false, timeout: 120000 },
  ],
});

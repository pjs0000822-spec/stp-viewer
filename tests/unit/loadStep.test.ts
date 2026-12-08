import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Model } from '../../src/geom/types';

/** 응답을 직접 보내는 가짜 Worker. 받은 요청과 종료 여부를 기록한다 */
class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  posted: unknown[] = [];
  terminated = false;
  constructor() {
    super();
    FakeWorker.all.push(this);
  }
  postMessage(msg: unknown) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: unknown) {
    this.dispatchEvent(Object.assign(new Event('message'), { data }));
  }
}

const model: Model = { parts: [] };
const file = (text = 'x') => new File([text], 'a.step');
const flush = () => new Promise((r) => setTimeout(r, 0));

let mod: typeof import('../../src/io/loadStep');
beforeEach(async () => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.resetModules();
  mod = await import('../../src/io/loadStep');
});
afterEach(() => vi.unstubAllGlobals());

describe('loadStep 취소 (R14)', { timeout: 5000 }, () => {
  test('응답 없는 변환 중 새로 열면: 이전 Worker 종료, 이전 작업은 LoadCancelledError, 새 작업은 새 Worker로 끝난다', async () => {
    const first = mod.loadStep(file());
    const firstErr = first.catch((e) => e);
    await flush();
    expect(FakeWorker.all.length).toBe(1);
    expect(FakeWorker.all[0]!.posted.length).toBe(1); // 첫 변환이 시작됐고 응답이 없음

    const second = mod.loadStep(file());
    const err = await firstErr;
    expect(err).toBeInstanceOf(mod.LoadCancelledError);
    expect(mod.isLoadCancelled(err)).toBe(true);
    expect(FakeWorker.all[0]!.terminated).toBe(true);

    await flush();
    expect(FakeWorker.all.length).toBe(2);
    expect(FakeWorker.all[1]!.posted.length).toBe(1);
    FakeWorker.all[1]!.reply({ ok: true, model });
    await expect(second).resolves.toBe(model);
  });

  test('파일을 읽는 중에 새로 열어도 이전 작업은 취소되고 Worker에 보내지 않는다', async () => {
    let release!: (b: ArrayBuffer) => void;
    const slow = file();
    slow.arrayBuffer = () => new Promise<ArrayBuffer>((r) => (release = r));
    const first = mod.loadStep(slow).catch((e) => e);
    await flush();
    const second = mod.loadStep(file());
    release(new ArrayBuffer(1));
    expect(mod.isLoadCancelled(await first)).toBe(true);
    await flush();
    const posted = FakeWorker.all.reduce((n, w) => n + w.posted.length, 0);
    expect(posted).toBe(1);
    FakeWorker.all.at(-1)!.reply({ ok: true, model });
    await expect(second).resolves.toBe(model);
  });

  test('변환 실패는 취소가 아닌 "파일을 읽을 수 없습니다" 오류, 다음 요청은 같은 Worker 재사용', async () => {
    const p = mod.loadStep(file());
    await flush();
    FakeWorker.all[0]!.reply({ ok: false, error: '형식 오류' });
    const err = await p.catch((e) => e);
    expect(mod.isLoadCancelled(err)).toBe(false);
    expect(String(err.message)).toContain('파일을 읽을 수 없습니다');
    const q = mod.loadStep(file());
    await flush();
    expect(FakeWorker.all.length).toBe(1);
    FakeWorker.all[0]!.reply({ ok: true, model });
    await expect(q).resolves.toBe(model);
  });
});

// 브라우저 전용: Worker에서 STEP을 읽는다. node 테스트는 이 파일 대신 convert.ts를 직접 쓴다.
import type { Model } from '../geom/types';
import { UNREADABLE } from './convert';
import type { WorkerResponse } from './worker';

/** 이보다 큰 파일은 열기 전에 경고 */
export const SIZE_WARN_BYTES = 50 * 1024 * 1024;

/** 새 파일을 열어 이전 읽기를 그만둔 것. 화면은 이 오류를 알리지 않는다 */
export class LoadCancelledError extends Error {
  constructor() {
    super('읽기를 취소했습니다');
    this.name = 'LoadCancelledError';
  }
}
export const isLoadCancelled = (err: unknown): boolean => err instanceof LoadCancelledError;

let worker: Worker | null = null;

function getWorker(): Worker {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

function drop(w: Worker) {
  w.terminate();
  if (worker === w) worker = null;
}

/** 진행 중인 읽기 하나. abort는 Worker에 보낸 뒤에만 있다 */
interface Job { cancelled: boolean; abort: (() => void) | null }
let active: Job | null = null;

function run(buffer: ArrayBuffer, job: Job): Promise<Model> {
  return new Promise<Model>((resolve, reject) => {
    let w: Worker;
    try {
      w = getWorker();
    } catch (err) {
      reject(new Error(`${UNREADABLE}: ${err instanceof Error ? err.message : String(err)}`));
      return;
    }
    const done = () => {
      job.abort = null;
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      w.removeEventListener('messageerror', onMessageError);
    };
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      done();
      if (e.data.ok) resolve(e.data.model);
      else reject(new Error(`${UNREADABLE}: ${e.data.error}`));
    };
    // Worker가 죽거나(메모리 부족 등) 스크립트 오류가 나면 Worker를 버리고 reject
    const onError = (e: ErrorEvent) => {
      e.preventDefault?.();
      done();
      drop(w);
      reject(new Error(`${UNREADABLE}: ${e.message || '변환 작업이 중단되었습니다'}`));
    };
    const onMessageError = () => {
      done();
      drop(w);
      reject(new Error(`${UNREADABLE}: 결과를 받지 못했습니다`));
    };
    // 새 파일을 열면: 응답을 기다리지 않고 Worker를 버린다(멈춘 변환도 끊는다)
    job.abort = () => {
      done();
      drop(w);
      reject(new LoadCancelledError());
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.addEventListener('messageerror', onMessageError);
    w.postMessage({ buffer }, [buffer]);
  });
}

/**
 * 파일 하나를 읽어 Model로. 읽는 중에 다시 부르면 이전 읽기는 LoadCancelledError로 끝나고
 * (변환 중이면 Worker를 종료한다) 새 읽기를 바로 시작한다.
 */
export async function loadStep(file: File): Promise<Model> {
  if (active) {
    active.cancelled = true;
    active.abort?.();
  }
  const job: Job = { cancelled: false, abort: null };
  active = job;
  try {
    let buffer: ArrayBuffer;
    try {
      buffer = await file.arrayBuffer();
    } catch (err) {
      if (job.cancelled) throw new LoadCancelledError();
      throw new Error(`${UNREADABLE}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (job.cancelled) throw new LoadCancelledError();
    return await run(buffer, job);
  } finally {
    if (active === job) active = null;
  }
}

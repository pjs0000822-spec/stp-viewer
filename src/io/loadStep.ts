// 브라우저 전용: Worker에서 STEP을 읽는다. node 테스트는 이 파일 대신 convert.ts를 직접 쓴다.
import type { Model } from '../geom/types';
import type { WorkerResponse } from './worker';

/** 이보다 큰 파일은 열기 전에 경고 */
export const SIZE_WARN_BYTES = 50 * 1024 * 1024;

const PREFIX = '파일을 읽을 수 없습니다';
let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();

function getWorker(): Worker {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

function drop(w: Worker) {
  w.terminate();
  if (worker === w) worker = null;
}

function run(buffer: ArrayBuffer): Promise<Model> {
  return new Promise<Model>((resolve, reject) => {
    let w: Worker;
    try {
      w = getWorker();
    } catch (err) {
      reject(new Error(`${PREFIX}: ${err instanceof Error ? err.message : String(err)}`));
      return;
    }
    const done = () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      w.removeEventListener('messageerror', onMessageError);
    };
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      done();
      if (e.data.ok) resolve(e.data.model);
      else reject(new Error(`${PREFIX}: ${e.data.error}`));
    };
    // Worker가 죽거나(메모리 부족 등) 스크립트 오류가 나면 Worker를 버리고 reject
    const onError = (e: ErrorEvent) => {
      e.preventDefault?.();
      done();
      drop(w);
      reject(new Error(`${PREFIX}: ${e.message || '변환 작업이 중단되었습니다'}`));
    };
    const onMessageError = () => {
      done();
      drop(w);
      reject(new Error(`${PREFIX}: 결과를 받지 못했습니다`));
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.addEventListener('messageerror', onMessageError);
    w.postMessage({ buffer }, [buffer]);
  });
}

/** 파일 하나를 읽어 Model로. 요청은 한 번에 하나씩 처리한다. */
export function loadStep(file: File): Promise<Model> {
  const job = queue.then(async () => {
    let buffer: ArrayBuffer;
    try {
      buffer = await file.arrayBuffer();
    } catch (err) {
      throw new Error(`${PREFIX}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return run(buffer);
  });
  queue = job.catch(() => undefined);
  return job;
}

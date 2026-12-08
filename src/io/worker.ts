// Web Worker: STEP 바이트 → occt-import-js → Model. 요청 { buffer }, 응답 { ok: true, model } | { ok: false, error }.
import occtimportjs from 'occt-import-js';
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url';
import type { Model } from '../geom/types';
import { READ_PARAMS, toModel } from './convert';

interface Occt { ReadStepFile(content: Uint8Array, params: object | null): unknown }
export type WorkerRequest = { buffer: ArrayBuffer };
export type WorkerResponse = { ok: true; model: Model } | { ok: false; error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let occtP: Promise<Occt> | null = null;

scope.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  let res: WorkerResponse;
  try {
    occtP ??= occtimportjs({ locateFile: () => wasmUrl });
    const occt = await occtP;
    let raw: unknown;
    try {
      raw = occt.ReadStepFile(new Uint8Array(e.data.buffer), READ_PARAMS);
    } catch (err) {
      throw new Error(`변환 중 오류 (${err instanceof Error ? err.message : String(err)})`);
    }
    try {
      res = { ok: true, model: toModel(raw) };
    } catch {
      throw new Error('STEP 형식이 아니거나 형상이 없습니다');
    }
  } catch (err) {
    occtP = null; // 다음 요청에서 다시 초기화
    scope.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) } satisfies WorkerResponse);
    return;
  }
  const transfer = res.model.parts.flatMap((p) => [p.positions.buffer, p.indices.buffer]);
  scope.postMessage(res, transfer);
};

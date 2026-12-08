import type { Vec3 } from '../geom/types';

export type Unit = 'mm' | '°' | 'mm²' | 'mm³' | 'g';
export interface Value { label: string; value: number; unit: Unit; approx: boolean }
export type MeasureResult =
  | { ok: true; values: Value[]; anchors: Vec3[] } // anchors: 화면에 그릴 선의 점들 (2개씩 한 선)
  | { ok: false; reason: string };

export const fail = (reason: string): MeasureResult => ({ ok: false, reason });

/** 두 방향이 평행(또는 반대 방향)으로 볼 만큼 가까운가 */
export const PARALLEL_COS = 1 - 1e-6;

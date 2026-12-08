import type { FaceRange, Model, Part } from '../geom/types';

/** Task 1 스파이크에서 통과한 읽기 값 (docs/superpowers/plans/spike-notes.md) */
export const READ_PARAMS = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.001,
  angularDeflection: 0.1,
} as const;

export const UNREADABLE = '파일을 읽을 수 없습니다';

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null;
const numArray = (x: unknown): ArrayLike<number> | null =>
  Array.isArray(x) || ArrayBuffer.isView(x) ? (x as ArrayLike<number>) : null;

function color(x: unknown): [number, number, number] | null {
  const a = numArray(x);
  if (!a || a.length < 3) return null;
  const c: [number, number, number] = [Number(a[0]), Number(a[1]), Number(a[2])];
  return c.every(Number.isFinite) ? c : null;
}

/**
 * occt-import-js ReadStepFile 결과 → Model. mesh 하나가 Part 하나.
 * 조립 배치는 occt가 이미 좌표에 반영해 둔다(spike-notes (a)). brep_faces는 양끝 포함 삼각형 범위.
 * 형식이 깨진 mesh는 건너뛰고 그 수를 skipped에 둔다(중량·전체 크기에서 빠진다).
 */
export function toModel(occtResult: unknown): Model {
  if (!isRec(occtResult) || occtResult.success !== true || !Array.isArray(occtResult.meshes)) throw new Error(UNREADABLE);
  const parts: Part[] = [];
  let skipped = 0;
  occtResult.meshes.forEach((m: unknown, mi: number) => {
    const part = toPart(m, mi);
    if (part) parts.push(part);
    else skipped++;
  });
  if (parts.length === 0) throw new Error(UNREADABLE);
  return { parts, skipped };
}

/** mesh 하나 → Part. 형식이 깨졌으면 null */
function toPart(m: unknown, mi: number): Part | null {
  if (!isRec(m) || !isRec(m.attributes) || !isRec(m.attributes.position) || !isRec(m.index)) return null;
  const pos = numArray(m.attributes.position.array);
  const idx = numArray(m.index.array);
  if (!pos || !idx || pos.length < 9 || idx.length < 3) return null;
  const nVert = pos.length / 3;
  const nTri = Math.floor(idx.length / 3);
  const positions = Float64Array.from(pos);
  const indices = Uint32Array.from(idx);
  if (!positions.every(Number.isFinite) || indices.some((i) => i >= nVert)) return null;
  const faces: FaceRange[] = [];
  if (Array.isArray(m.brep_faces))
    for (const f of m.brep_faces as unknown[]) {
      if (!isRec(f)) continue;
      const first = Number(f.first), last = Number(f.last);
      if (Number.isInteger(first) && Number.isInteger(last) && first >= 0 && last >= first && last < nTri)
        faces.push({ first, last });
    }
  // 면 정보가 없으면 전체를 면 하나로 본다
  if (faces.length === 0) faces.push({ first: 0, last: nTri - 1 });
  return {
    name: typeof m.name === 'string' && m.name ? m.name : `부품 ${mi + 1}`,
    positions,
    indices: nTri * 3 === indices.length ? indices : indices.slice(0, nTri * 3),
    faces,
    color: color(m.color),
  };
}

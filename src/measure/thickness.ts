import { bboxOf } from '../geom/mass';
import { raycastPart, type Hit } from '../geom/ray';
import { add, cross, dot, length, normalize, scale, sub } from '../geom/vec';
import type { Part, Pick, Vec3 } from '../geom/types';
import type { ModelCtx } from './context';
import { fail, PARALLEL_COS, type MeasureResult } from './types';

/** 어느 축과도 나란하지 않은 방향: 모서리·꼭짓점을 정확히 스치는 일이 거의 없다 */
const PROBE_DIR = normalize([0.5381, 0.6312, 0.5586]);

/** 점이 재료 안인가: 비스듬한 광선이 표면을 몇 번 지나는지의 홀짝. 삼각형 감김 방향과 무관하다. */
function inside(part: Part, point: Vec3, eps: number): boolean {
  let count = 0;
  let tMin = 0;
  for (let hit = raycastPart(part, point, PROBE_DIR, tMin); hit; hit = raycastPart(part, point, PROBE_DIR, tMin)) {
    count++;
    tMin = hit.t + eps; // 이웃 삼각형의 같은 교점을 두 번 세지 않는다
  }
  return count % 2 === 1;
}

/**
 * 고른 삼각형의 법선 방향 ±n 중 재료를 지나는 쪽(−n 먼저)으로 같은 부품에 광선을 쏜다.
 * "재료를 지난다" = 출발점과 첫 교점의 가운데가 재료 안. 그래서 감김이 뒤집힌 면이어도
 * 틈(공기)을 두께로 재지 않는다.
 * 맞은 면과 출발 면이 평행한 평면이면 평면 사이 거리(정확), 아니면 광선 거리(approx).
 */
export function measureThickness(ctx: ModelCtx, p: Pick): MeasureResult {
  if (p.type !== 'face') return fail('면을 선택하세요');
  const pc = ctx.parts[p.part];
  if (!pc) return fail('면을 선택하세요');
  const { positions: P, indices: I } = pc.part;
  const at = (k: number): Vec3 => {
    const i = I[3 * p.triangle + k];
    return [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  };
  const a = at(0);
  const n = cross(sub(at(1), a), sub(at(2), a));
  if (!(length(n) > 0)) return fail('반대편 면을 찾지 못했습니다');
  const diag = length(bboxOf([pc.part]).size);
  const tMin = 1e-6 * diag;

  let hit: Hit | null = null;
  for (const dir of [normalize(scale(n, -1)), normalize(n)]) {
    const h = raycastPart(pc.part, p.point, dir, tMin);
    if (h && inside(pc.part, scale(add(p.point, h.point), 0.5), 1e-7 * diag)) {
      hit = h;
      break;
    }
  }
  if (!hit) return fail('반대편 면을 찾지 못했습니다');

  let value = hit.t;
  let approx = true;
  const start = pc.faceClass(p.face);
  const hitFace = pc.topo.faceOfTriangle[hit.triangle];
  if (start.kind === 'plane' && hitFace >= 0) {
    const end = pc.faceClass(hitFace);
    if (end.kind === 'plane' && Math.abs(dot(normalize(start.normal), normalize(end.normal))) >= PARALLEL_COS) {
      value = Math.abs(dot(sub(end.point, start.point), normalize(start.normal)));
      approx = false;
    }
  }
  return {
    ok: true,
    values: [{ label: '두께', value, unit: 'mm', approx }],
    anchors: [p.point, hit.point],
  };
}

import { classifyEdge, classifyFace, type EdgeClass, type FaceClass } from '../geom/fit';
import { buildTopology } from '../geom/topology';
import type { Model, Part, Topology } from '../geom/types';

/** 부품별 계산 결과를 한 번만 만들어 재사용 */
export interface PartCtx { part: Part; topo: Topology; faceClass(i: number): FaceClass; edgeClass(i: number): EdgeClass }
export interface ModelCtx { model: Model; parts: PartCtx[] }

function partCtx(part: Part): PartCtx {
  const topo = buildTopology(part);
  const faces = new Map<number, FaceClass>();
  const edges = new Map<number, EdgeClass>();
  return {
    part,
    topo,
    faceClass(i) {
      let c = faces.get(i);
      if (!c) faces.set(i, (c = classifyFace(part, i)));
      return c;
    },
    edgeClass(i) {
      let c = edges.get(i);
      if (!c) {
        const e = topo.edges[i];
        edges.set(i, (c = e ? classifyEdge(e) : { kind: 'other' }));
      }
      return c;
    },
  };
}

export function makeContext(model: Model): ModelCtx {
  return { model, parts: model.parts.map(partCtx) };
}

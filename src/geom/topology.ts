import type { Edge, Part, Topology, Vec3 } from './types';

/** 면 경계에서 모서리 폴리라인을 뽑는다. OCCT 메쉬는 면끼리 꼭짓점을 공유하지 않으므로 좌표로 용접한다. */
export function buildTopology(part: Part): Topology {
  const { positions, indices, faces } = part;
  const nTri = indices.length / 3;
  const nVert = positions.length / 3;

  // 1. 꼭짓점 용접
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < nVert; i++) {
    const x = positions[3 * i], y = positions[3 * i + 1], z = positions[3 * i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const diag = nVert ? Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) : 0;
  const eps = 1e-6 * (diag || 1);
  const weldOf = new Int32Array(nVert);
  const weldPos: Vec3[] = [];
  const seen = new Map<string, number>();
  for (let i = 0; i < nVert; i++) {
    const x = positions[3 * i], y = positions[3 * i + 1], z = positions[3 * i + 2];
    const key = `${Math.round(x / eps)},${Math.round(y / eps)},${Math.round(z / eps)}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = weldPos.length;
      weldPos.push([x, y, z]);
      seen.set(key, id);
    }
    weldOf[i] = id;
  }

  const faceOfTriangle = new Int32Array(nTri).fill(-1);
  faces.forEach((f, fi) => {
    for (let t = f.first; t <= f.last && t < nTri; t++) faceOfTriangle[t] = fi;
  });

  const ekey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  // 6. closed 판정용: 전체 변 사용 횟수
  const globalCount = new Map<string, number>();
  // 2. 면별 변 사용 횟수
  const faceEdges = new Map<number, Map<string, [number, number, number]>>(); // face -> key -> [a,b,count]
  for (let t = 0; t < nTri; t++) {
    const w = [0, 1, 2].map((k) => weldOf[indices[3 * t + k]]);
    const f = faceOfTriangle[t];
    for (let k = 0; k < 3; k++) {
      const a = w[k], b = w[(k + 1) % 3];
      if (a === b) continue;
      const key = ekey(a, b);
      globalCount.set(key, (globalCount.get(key) ?? 0) + 1);
      let m = faceEdges.get(f);
      if (!m) faceEdges.set(f, (m = new Map()));
      const e = m.get(key);
      if (e) e[2]++;
      else m.set(key, [Math.min(a, b), Math.max(a, b), 1]);
    }
  }
  let closed = true;
  for (const c of globalCount.values()) if (c !== 2) closed = false;

  // 3. 짝짓기
  const boundary = new Map<string, { a: number; b: number; faces: number[] }>();
  for (const [f, m] of faceEdges) {
    for (const [key, [a, b, c]] of m) {
      if (c !== 1) continue;
      let e = boundary.get(key);
      if (!e) boundary.set(key, (e = { a, b, faces: [] }));
      e.faces.push(f);
    }
  }
  const groups = new Map<string, { pair: [number, number]; segs: [number, number][] }>();
  for (const e of boundary.values()) {
    if (e.faces.length !== 2) continue; // 열린 경계(또는 비다양체)
    const [f1, f2] = e.faces;
    if (f1 === f2) continue; // 이음선
    const pair: [number, number] = f1 < f2 ? [f1, f2] : [f2, f1];
    const gk = `${pair[0]}_${pair[1]}`;
    let g = groups.get(gk);
    if (!g) groups.set(gk, (g = { pair, segs: [] }));
    g.segs.push([e.a, e.b]);
  }

  // 4. 폴리라인으로 잇기
  const edges: Edge[] = [];
  const edgeEnds: [number, number][] = [];
  for (const g of groups.values()) {
    const adj = new Map<number, number[]>();
    g.segs.forEach(([a, b], i) => {
      (adj.get(a) ?? adj.set(a, []).get(a)!).push(i);
      (adj.get(b) ?? adj.set(b, []).get(b)!).push(i);
    });
    const used = new Array(g.segs.length).fill(false);
    const walk = (start: number, first: number) => {
      const chain = [start];
      let cur = start;
      let si = first;
      while (si >= 0) {
        used[si] = true;
        const [a, b] = g.segs[si];
        cur = a === cur ? b : a;
        chain.push(cur);
        si = (adj.get(cur) ?? []).find((s) => !used[s]) ?? -1;
      }
      return chain;
    };
    const emit = (chain: number[]) => {
      const isClosed = chain.length > 2 && chain[0] === chain[chain.length - 1];
      const ids = isClosed ? chain.slice(0, -1) : chain;
      edges.push({ faces: g.pair, points: ids.map((id) => weldPos[id]), closed: isClosed });
      edgeEnds.push([chain[0], chain[chain.length - 1]]);
    };
    for (const [v, list] of adj) {
      if (list.length !== 1 || used[list[0]]) continue;
      emit(walk(v, list[0]));
    }
    for (let i = 0; i < g.segs.length; i++) {
      if (used[i]) continue;
      emit(walk(g.segs[i][0], i));
    }
  }

  // 5. 꼭짓점 = 닫히지 않은 모서리의 끝점
  const vertIds = new Set<number>();
  edges.forEach((e, i) => {
    if (e.closed) return;
    vertIds.add(edgeEnds[i][0]);
    vertIds.add(edgeEnds[i][1]);
  });
  const vertices = [...vertIds].map((id) => weldPos[id]);

  return { edges, vertices, faceOfTriangle, closed };
}

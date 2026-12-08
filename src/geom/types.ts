export type Vec3 = [number, number, number];
export interface FaceRange { first: number; last: number } // 삼각형 번호, 양끝 포함
export interface Part {
  name: string;
  positions: Float64Array; // xyz, mm, 조립 배치가 이미 적용된 좌표
  indices: Uint32Array;
  faces: FaceRange[];
  color: [number, number, number] | null; // 0..1
}
export interface Model { parts: Part[]; skipped?: number } // skipped: 읽지 못해 건너뛴 mesh 수
export interface Edge { faces: [number, number]; points: Vec3[]; closed: boolean } // points는 이어진 순서
export interface Topology { edges: Edge[]; vertices: Vec3[]; faceOfTriangle: Int32Array; closed: boolean }
export type Pick =
  | { part: number; type: 'vertex'; point: Vec3 }
  | { part: number; type: 'edge'; edge: number; point: Vec3 }
  | { part: number; type: 'face'; face: number; triangle: number; point: Vec3 };

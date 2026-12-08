import type { Part, Vec3 } from '../../src/geom/types';

/** OCCT처럼 면마다 자기 꼭짓점을 따로 갖는 Part 빌더 */
class Builder {
  pos: number[] = [];
  idx: number[] = [];
  faces: { first: number; last: number }[] = [];
  private first = 0;
  vert(p: Vec3): number {
    this.pos.push(p[0], p[1], p[2]);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  beginFace() { this.first = this.idx.length / 3; }
  endFace() { this.faces.push({ first: this.first, last: this.idx.length / 3 - 1 }); }
  /** 면 하나를 한 번에 추가: 다각형 꼭짓점 4개짜리 */
  quadFace(p: [Vec3, Vec3, Vec3, Vec3]) {
    this.beginFace();
    const v = p.map((q) => this.vert(q));
    this.tri(v[0], v[1], v[2]);
    this.tri(v[0], v[2], v[3]);
    this.endFace();
  }
  build(name: string): Part {
    return {
      name,
      positions: new Float64Array(this.pos),
      indices: new Uint32Array(this.idx),
      faces: this.faces,
      color: null,
    };
  }
}

export function makeBox(w: number, d: number, h: number): Part {
  const b = new Builder();
  const P = (x: number, y: number, z: number): Vec3 => [x, y, z];
  // -X, +X, -Y, +Y, -Z, +Z
  b.quadFace([P(0, 0, 0), P(0, 0, h), P(0, d, h), P(0, d, 0)]);
  b.quadFace([P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h)]);
  b.quadFace([P(0, 0, 0), P(w, 0, 0), P(w, 0, h), P(0, 0, h)]);
  b.quadFace([P(0, d, 0), P(0, d, h), P(w, d, h), P(w, d, 0)]);
  b.quadFace([P(0, 0, 0), P(0, d, 0), P(w, d, 0), P(w, 0, 0)]);
  b.quadFace([P(0, 0, h), P(w, 0, h), P(w, d, h), P(0, d, h)]);
  return b.build('box');
}

/** 곡면: 반지름 r, 높이 z0..z1, 이음선을 위해 segments+1 열의 꼭짓점 (첫 열과 마지막 열이 같은 자리) */
function sideFace(b: Builder, r: number, z0: number, z1: number, n: number) {
  b.beginFace();
  const bot: number[] = [], top: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    bot.push(b.vert([r * Math.cos(a), r * Math.sin(a), z0]));
    top.push(b.vert([r * Math.cos(a), r * Math.sin(a), z1]));
  }
  for (let i = 0; i < n; i++) {
    b.tri(bot[i], bot[i + 1], top[i + 1]);
    b.tri(bot[i], top[i + 1], top[i]);
  }
  b.endFace();
}

function discFace(b: Builder, r: number, z: number, n: number) {
  b.beginFace();
  const c = b.vert([0, 0, z]);
  const ring: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    ring.push(b.vert([r * Math.cos(a), r * Math.sin(a), z]));
  }
  for (let i = 0; i < n; i++) b.tri(c, ring[i], ring[(i + 1) % n]);
  b.endFace();
}

function annulusFace(b: Builder, ro: number, ri: number, z: number, n: number) {
  b.beginFace();
  const o: number[] = [], inn: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    o.push(b.vert([ro * Math.cos(a), ro * Math.sin(a), z]));
    inn.push(b.vert([ri * Math.cos(a), ri * Math.sin(a), z]));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.tri(o[i], o[j], inn[j]);
    b.tri(o[i], inn[j], inn[i]);
  }
  b.endFace();
}

export function makeCylinder(r: number, h: number, segments: number): Part {
  const b = new Builder();
  sideFace(b, r, 0, h, segments);
  discFace(b, r, 0, segments);
  discFace(b, r, h, segments);
  return b.build('cylinder');
}

export function makeTube(ro: number, ri: number, h: number, segments: number): Part {
  const b = new Builder();
  sideFace(b, ro, 0, h, segments);
  sideFace(b, ri, 0, h, segments);
  annulusFace(b, ro, ri, 0, segments);
  annulusFace(b, ro, ri, h, segments);
  return b.build('tube');
}

export function makeOpenSquare(size: number): Part {
  const b = new Builder();
  b.quadFace([[0, 0, 0], [size, 0, 0], [size, size, 0], [0, size, 0]]);
  return b.build('square');
}

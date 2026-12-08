# 핸드폰용 STP 뷰어 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 핸드폰 브라우저에서 STP 파일을 열어 3D로 보고 거리·지름/R·두께·길이·각도·중량을 재는 설치형 웹앱을 만든다.

**Architecture:** occt-import-js(WASM)가 Web Worker에서 STP를 면(face)별 삼각형 범위가 붙은 메시로 바꾼다. 화면과 무관한 순수 계산 모듈(`src/geom`, `src/measure`)이 그 메시에서 모서리·평면·원통을 찾아 측정값을 낸다. three.js 화면과 UI는 그 결과를 그리기만 한다.

**Tech Stack:** Vite, TypeScript(strict), three.js, occt-import-js, vite-plugin-pwa, Vitest, Playwright(사전 설치된 것 사용, 새로 설치 금지). 시험용 STP 생성에만 Python + cadquery.

**Spec:** `stp-viewer/docs/superpowers/specs/2026-12-08-stp-viewer-design.md` — 실행자는 계획과 함께 반드시 읽는다.

## Global Constraints

- 모든 파일은 `stp-viewer/` 안에 둔다. 바깥 파일을 참조하지 않는다. 아래 경로와 명령은 모두 `stp-viewer/` 기준이다.
- 서버 없음. `npm run build` 결과(`dist/`)가 정적 파일만으로 동작. Vite `base: './'`.
- 파일 내용은 네트워크로 나가지 않는다. `fetch`/`XMLHttpRequest`로 사용자 파일을 보내는 코드 금지.
- 화면 문구는 한국어. 길이 mm, 각도 °, 중량 g(1000g 이상은 kg), 소수 둘째 자리.
- 내부 좌표는 항상 mm (`linearUnit: 'millimeter'`).
- 정확도: 정확값 종류 0.01mm 이내, "약" 종류 0.1% 이내, 중량 0.5% 이내.
- 확신할 수 없는 값은 숫자 대신 `{ ok: false, reason }`. 문구는 Task 5의 표를 그대로 쓴다.
- 50MB(= 50 × 1024 × 1024 바이트) 초과 파일은 열기 전에 경고.
- 재질 밀도(g/cm³): 강 7.85, 스테인리스 7.93, 알루미늄 2.70, 황동 8.50, 구리 8.96, ABS 1.05, 직접 입력.
- 커밋은 작업 브랜치 `ccr-83826a3c-16j0d4`에만. 커밋 메시지 끝에 저장소 규칙의 Co-Authored-By / Claude-Session 줄을 붙인다.

## Review Focus

1. **mm가 아닌 단위의 파일** (m, inch): 치수가 mm로 환산되어 나와야 한다. → Task 6 `metre unit` 테스트.
2. **면만 있는(닫히지 않은) 파일**: 보기와 치수 측정은 되고, 중량만 "계산할 수 없음"이어야 한다. → Task 4·6 `open shell` 테스트.
3. **STP가 아니거나 손상·빈 파일**: 오류 문구가 뜨고 앱은 계속 쓸 수 있어야 한다. → Task 6 `garbage input`, Task 10 e2e.
4. **부품이 이동·회전되어 배치된 조립품**: 각 부품이 제자리에 보이고 전체 크기가 맞아야 한다. → Task 1·6 `assembly placement` 테스트.
5. **빈 곳 탭, 같은 곳 두 번 탭**: 아무 일도 없거나 거리 0.00이 나오고, 오류가 나지 않아야 한다. → Task 5 `same pick twice`, Task 8 `tap on empty space`.

---

## 파일 구성

```
stp-viewer/
  index.html  package.json  tsconfig.json  vite.config.ts  playwright.config.ts
  tools/make_fixtures.py        시험용 STP + expected.json 생성 (개발용)
  fixtures/*.step, expected.json
  src/
    geom/types.ts     Vec3, Part, Model, Edge, Topology, Pick
    geom/vec.ts       벡터 연산, 3×3 대칭행렬 고유분해
    geom/topology.ts  면 경계 → 모서리·꼭짓점
    geom/fit.ts       평면·원통·원 맞춤, 면/모서리 분류
    geom/mass.ts      bbox, 부피, 표면적, 닫힘 판정
    geom/ray.ts       광선-삼각형 교차
    measure/*.ts      도구별 측정 (distance, diameter, thickness, length, angle, mass), format.ts
    io/convert.ts     occt 결과 → Model
    io/worker.ts      Web Worker
    io/loadStep.ts    Worker 호출 래퍼
    view/scene.ts     three.js 장면·카메라
    view/picking.ts   자동 붙기
    view/gestures.ts  탭 / 길게 눌러 끌기 / 회전 구분
    view/annotations.ts  측정 표시
    ui/app.ts  ui/toolbar.ts  ui/results.ts  ui/magnifier.ts  ui/styles.css
    main.ts
  tests/helpers/shapes.ts, loadFixture.ts
  tests/unit/*.test.ts   tests/e2e/*.spec.ts
```

---

### Task 1: 프로젝트 뼈대, 시험용 파일, 위험 확인

스펙 12장의 두 위험을 여기서 확인한다. **실패하면 멈추고 사용자에게 보고한다(스펙 6.2 B로의 전환은 사용자 결정).**

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`(빈 화면), `.gitignore`(`node_modules`, `dist`, `test-results`)
- Create: `tools/make_fixtures.py`, `fixtures/*.step`, `fixtures/expected.json`
- Create: `tests/unit/spike.test.ts`

**Interfaces:**
- Produces: `npm test`(vitest run), `npm run dev`, `npm run build`, `npm run e2e`. 아래 fixture 파일과 `expected.json`.

- [ ] **Step 1: 뼈대 만들기.** Vite vanilla-ts. 의존성: `three`, `occt-import-js`; dev: `vite`, `typescript`, `vitest`, `vite-plugin-pwa`, `@types/three`. `@playwright/test`는 전역에 설치된 버전과 같은 버전을 devDependency로 적는다(`npx playwright --version`으로 확인, `playwright install` 실행 금지).
- [ ] **Step 2: `tools/make_fixtures.py` 작성 후 실행.** `pip install cadquery`. 원점 기준 치수는 아래 그대로. 각 파일의 정확한 부피(mm³)·표면적(mm²)을 cadquery로 계산해 `fixtures/expected.json`에 `{ "<name>": { "volume": n, "area": n, "bbox": [x,y,z] } }`로 쓴다.

| 파일 | 내용 |
|---|---|
| `block.step` | 120 × 80 × 25 상자(X×Y×Z). 세로(Z방향) 모서리 4개에 R5 필렛. 관통 구멍 Ø8 두 개, 중심 (30,40)과 (90,40) (피치 60). 윗면에서 막힌 구멍 Ø12 깊이 10, 중심 (60,20). |
| `wedge.step` | XY평면의 직각삼각형 (0,0),(50,0),(0,50·tan30°)을 Z로 20 돌출. 빗면과 바닥면(Y=0 면)의 사이 각 30°. |
| `tube.step` | 외경 40, 내경 30, 길이 100 관. 축은 Z. |
| `assembly.step` | 부품 2개 조립품: 10×10×10 상자(원점 모서리)와, (100,0,0)으로 이동하고 Y축으로 90° 회전한 반지름 5·길이 20 원통. |
| `surface.step` | 50 × 50 평면 면 하나(솔리드 아님). |
| `block_m.step` | `block.step`의 텍스트에서 `SI_UNIT(.MILLI.,.METRE.)`를 `SI_UNIT($,.METRE.)`로 바꾼 것 (같은 숫자가 미터 단위가 됨). |

- [ ] **Step 3: 위험 확인 테스트 작성** — `tests/unit/spike.test.ts`. node에서 occt-import-js를 직접 불러 `block.step`을 `{ linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.1 }`로 읽는다.

```ts
test('면별 삼각형 범위가 온다', …)        // 모든 mesh에 brep_faces가 있고 범위가 삼각형 전체를 빈틈없이 덮는다
test('Ø8 구멍 면의 꼭짓점은 반지름 4.000 ± 0.001 위에 있다', …) // 축 (30,40,z)에서의 거리로 직접 확인
test('메시 부피가 expected.json의 0.5% 이내', …)   // block, tube 둘 다
test('assembly placement: 전체 bbox가 expected와 0.01 이내', …)
test('block_m: bbox가 120000 × 80000 × 25000', …)
```

- [ ] **Step 4: 실행.** `npm test` → 모두 PASS. 부피 테스트만 실패하면 `angularDeflection`을 줄여 다시 시도하고, 통과한 값과 `block.step` 변환 시간(ms)을 `docs/superpowers/plans/spike-notes.md`에 적는다. 다른 테스트가 실패하면 **중단하고 보고**.
- [ ] **Step 5: Commit** — `feat: scaffold project, fixtures, feasibility spike`

---

### Task 2: 형상 타입, 벡터, 모서리 추출

**Files:**
- Create: `src/geom/types.ts`, `src/geom/vec.ts`, `src/geom/topology.ts`, `tests/helpers/shapes.ts`
- Test: `tests/unit/vec.test.ts`, `tests/unit/topology.test.ts`

**Interfaces:**
- Produces:

```ts
// types.ts
export type Vec3 = [number, number, number];
export interface FaceRange { first: number; last: number }   // 삼각형 번호, 양끝 포함
export interface Part {
  name: string;
  positions: Float64Array;      // xyz, mm, 조립 배치가 이미 적용된 좌표
  indices: Uint32Array;
  faces: FaceRange[];
  color: [number, number, number] | null;   // 0..1
}
export interface Model { parts: Part[] }
export interface Edge { faces: [number, number]; points: Vec3[]; closed: boolean }  // points는 이어진 순서
export interface Topology { edges: Edge[]; vertices: Vec3[]; faceOfTriangle: Int32Array; closed: boolean }
export type Pick =
  | { part: number; type: 'vertex'; point: Vec3 }
  | { part: number; type: 'edge'; edge: number; point: Vec3 }
  | { part: number; type: 'face'; face: number; triangle: number; point: Vec3 };

// vec.ts
add, sub, scale, dot, cross, length, normalize, distance  // 모두 Vec3 기반
export function eigenSym3(m: number[][]): { values: Vec3; vectors: [Vec3, Vec3, Vec3] } // 값 오름차순, Jacobi 회전

// topology.ts
export function buildTopology(part: Part): Topology

// tests/helpers/shapes.ts — OCCT처럼 면끼리 꼭짓점을 공유하지 않는 Part를 만든다
export function makeBox(w: number, d: number, h: number): Part          // 면 6개, 면 순서 -X,+X,-Y,+Y,-Z,+Z
export function makeCylinder(r: number, h: number, segments: number): Part  // 면 0 옆면, 1 아래 뚜껑, 2 위 뚜껑, 축 Z
export function makeTube(ro: number, ri: number, h: number, segments: number): Part // 면 0 바깥, 1 안쪽, 2 아래, 3 위
export function makeOpenSquare(size: number): Part                       // 면 1개, 열려 있음
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// vec.test.ts
test('eigenSym3: diag(3,1,2) → values [1,2,3]', …)
test('eigenSym3: 회전시킨 대칭행렬의 고유벡터가 M·v = λ·v를 1e-9로 만족', …)
// topology.test.ts
test('상자: 모서리 12개, 꼭짓점 8개, closed=true', …)
test('상자: 각 모서리 길이는 w, d, h 중 하나', …)
test('원통(32분할): 모서리 2개 모두 closed, 점 32개, 이음선(seam)은 모서리가 아님', …)
test('열린 사각형: closed=false, 모서리 0개', …)
```

- [ ] **Step 2:** `npm test -- vec topology` → FAIL (모듈 없음)
- [ ] **Step 3: 구현.** `buildTopology` 알고리즘 (시그니처와 테스트만으로는 정해지지 않으므로 명시):
  1. 꼭짓점 용접: 좌표를 `eps = 1e-6 × bbox 대각선`으로 양자화해 같은 자리의 꼭짓점에 같은 번호를 준다.
  2. 면마다, 그 면 안에서 한 번만 쓰인 삼각형 변을 그 면의 경계 변으로 모은다.
  3. 용접 번호 쌍이 같은 경계 변끼리 짝짓는다. 서로 다른 면 A,B의 변이 짝이면 (A,B) 모서리 조각. 같은 면끼리 짝이면 이음선이므로 버린다. 짝이 없으면 열린 경계.
  4. 같은 (A,B)의 조각을 끝점으로 이어 폴리라인으로 만든다. 시작과 끝이 같으면 `closed: true`(끝점을 중복 저장하지 않는다).
  5. `vertices` = 닫히지 않은 모서리들의 끝점(중복 제거).
  6. `closed` = 용접된 모든 변이 정확히 두 삼각형에 쓰임.
- [ ] **Step 4:** `npm test -- vec topology` → PASS
- [ ] **Step 5: Commit** — `feat: geometry types and edge topology`

---

### Task 3: 평면·원통·원 맞춤과 분류

**Files:**
- Create: `src/geom/fit.ts`
- Test: `tests/unit/fit.test.ts`

**Interfaces:**
- Consumes: Task 2의 타입, `eigenSym3`, shapes 헬퍼.
- Produces:

```ts
export type FaceClass =
  | { kind: 'plane'; point: Vec3; normal: Vec3 }
  | { kind: 'cylinder'; axisPoint: Vec3; axisDir: Vec3; radius: number; sweep: number; length: number } // sweep: 라디안, length: 축 방향 범위
  | { kind: 'other' };
export type EdgeClass =
  | { kind: 'line'; a: Vec3; b: Vec3 }
  | { kind: 'circle'; center: Vec3; normal: Vec3; radius: number; sweep: number }
  | { kind: 'other' };
export function classifyFace(part: Part, face: number): FaceClass
export function classifyEdge(edge: Edge): EdgeClass
export const FULL_SWEEP = 2 * Math.PI - 0.02;   // 이 이상이면 한 바퀴로 본다
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('상자의 +Z 면: plane, normal ≈ (0,0,1)', …)
test('makeCylinder(4, 25, 48) 옆면: cylinder, radius 4 ± 1e-6, sweep ≥ FULL_SWEEP, length 25, axisDir ≈ ±Z', …)
test('기울어진 축(임의 회전)의 원통도 radius가 1e-6 이내', …)
test('1/4 원통 조각(R5): cylinder, sweep ≈ π/2 ± 0.05', …)
test('구 조각, 원뿔 조각: other', …)
test('원통 뚜껑 모서리: circle, radius 4, sweep ≥ FULL_SWEEP', …)
test('상자 모서리: line', …)
test('점 3개 미만 / 일직선 점들의 원 맞춤: other', …)
```

- [ ] **Step 2:** `npm test -- fit` → FAIL
- [ ] **Step 3: 구현.** 허용 오차 `tol = max(1e-3, 1e-4 × 면 bbox 대각선)` mm.
  - 평면: 면의 삼각형 법선(면적 가중)이 모두 평균 법선과 1e-6 이내로 같은 방향이고 모든 꼭짓점의 평면 거리 < tol.
  - 원통: 삼각형 법선들의 3×3 공분산 `Σ n nᵀ`의 최소 고유벡터가 축 방향. 최소 고유값/최대 고유값 > 1e-6 이면 `other`(원뿔·구 배제). 꼭짓점을 축에 수직인 평면에 투영해 대수적 원 맞춤(Kåsa)으로 중심·반지름. 모든 꼭짓점의 반지름 잔차 < tol 이어야 한다. `sweep`은 중심에서 본 각도를 정렬해 가장 큰 빈틈을 2π에서 뺀 값에 분할 간격 하나를 더한 것(최대 2π).
  - 모서리의 원: 점들에 평면을 맞추고 그 평면에서 같은 원 맞춤. 직선: 모든 점이 양 끝점을 잇는 선에서 tol 이내.
- [ ] **Step 4:** `npm test -- fit` → PASS
- [ ] **Step 5: Commit** — `feat: plane/cylinder/circle fitting`

---

### Task 4: 전체 크기, 부피, 표면적, 광선

**Files:**
- Create: `src/geom/mass.ts`, `src/geom/ray.ts`
- Test: `tests/unit/mass.test.ts`, `tests/unit/ray.test.ts`

**Interfaces:**
- Produces:

```ts
export function bboxOf(parts: Part[]): { min: Vec3; max: Vec3; size: Vec3 }
export function volumeOf(part: Part): number      // mm³, 부호 있는 사면체 합의 절댓값
export function areaOf(part: Part): number        // mm²
export interface Hit { t: number; triangle: number; point: Vec3 }
export function raycastPart(part: Part, origin: Vec3, dir: Vec3, tMin: number): Hit | null  // t > tMin 중 가장 가까운 것, 양면 판정
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('상자 2×3×4: 부피 24, 표면적 52, bbox size [2,3,4]', …)
test('원점에서 멀리 옮긴 상자도 부피 24 (1e-6)', …)
test('makeCylinder(10, 5, 256): 부피가 π·100·5의 0.1% 이내', …)
test('open shell: makeOpenSquare의 areaOf는 size², buildTopology(...).closed는 false', …)
test('상자 +Z 면 중심에서 -Z로 쏘면 t = h, 반대편 면의 삼각형', …)
test('빗나가는 광선: null', …)
```

- [ ] **Step 2:** `npm test -- mass ray` → FAIL
- [ ] **Step 3: 구현.** 광선은 Möller–Trumbore, 삼각형 전수 검사(가속 구조는 Task 10의 속도 기준을 못 맞출 때만 추가).
- [ ] **Step 4:** `npm test -- mass ray` → PASS
- [ ] **Step 5: Commit** — `feat: bbox, volume, area, raycast`

---

### Task 5: 측정 도구 (순수 계산)

**Files:**
- Create: `src/measure/types.ts`, `distance.ts`, `diameter.ts`, `thickness.ts`, `length.ts`, `angle.ts`, `mass.ts`, `format.ts`, `context.ts`
- Test: `tests/unit/measure.test.ts`, `tests/unit/format.test.ts`

**Interfaces:**
- Consumes: Task 2–4 전부.
- Produces:

```ts
// context.ts — 부품별 계산 결과를 한 번만 만들어 재사용
export interface PartCtx { part: Part; topo: Topology; faceClass(i: number): FaceClass; edgeClass(i: number): EdgeClass }
export interface ModelCtx { model: Model; parts: PartCtx[] }
export function makeContext(model: Model): ModelCtx

// types.ts
export type Unit = 'mm' | '°' | 'mm²' | 'mm³' | 'g';
export interface Value { label: string; value: number; unit: Unit; approx: boolean }
export type MeasureResult =
  | { ok: true; values: Value[]; anchors: Vec3[] }   // anchors: 화면에 그릴 선의 점들 (2개씩 한 선)
  | { ok: false; reason: string };

export function measureDistance(ctx: ModelCtx, a: Pick, b: Pick): MeasureResult
export function measureDiameter(ctx: ModelCtx, p: Pick): MeasureResult
export function measureThickness(ctx: ModelCtx, p: Pick): MeasureResult
export function measureLength(ctx: ModelCtx, p: Pick): MeasureResult
export function measureAngle(ctx: ModelCtx, a: Pick, b: Pick): MeasureResult
export function measureMass(ctx: ModelCtx, densityGPerCm3: number, partIndex?: number): MeasureResult

// format.ts
export function formatValue(v: Value): string   // "Ø8.00 mm" 형태가 아니라 "약 12.35 mm", "1.24 kg" 등 숫자+단위만
export const MATERIALS: { id: string; name: string; density: number | null }[]  // Global Constraints의 7개, 직접 입력은 null
```

규칙 (스펙 8장):

| 도구 | 규칙 | 라벨 |
|---|---|---|
| 거리 | 기준점: vertex·face·직선/기타 모서리 = `pick.point`; 원 모서리 = 원 중심; 원통 면 = `pick.point`를 축에 내린 발. 두 원통의 축이 평행하면 축 사이 수직 거리. 두 pick이 평행한 평면 면이면 평면 사이 수직 거리. `approx`는 기준점이 평면도 원통도 아닌 면 위의 점이거나 `other` 모서리 위의 점일 때만 true. | `거리`, `ΔX`, `ΔY`, `ΔZ` |
| 지름·R | 원통 면 또는 원 모서리만. `sweep ≥ FULL_SWEEP`이면 `지름` = 2r, 아니면 `R` = r. 원통 면이면 `원통 길이`도. | `지름` / `R`, `원통 길이` |
| 두께 | face pick만. 그 삼각형 법선의 반대 방향으로 같은 부품에 `raycastPart(…, tMin = 1e-6 × bbox 대각선)`. 맞은 면과 출발 면이 평행한 평면이면 정확, 아니면 approx. | `두께` |
| 길이 | edge pick만. 직선은 끝점 거리(정확), 원은 `r × sweep`(정확), 기타는 폴리라인 합(approx). | `길이` |
| 각도 | 평면 면 둘 또는 직선 모서리 둘(섞어도 됨). 0–180° 중 작은 쪽이 아니라 방향 벡터 사이 각을 0–90°로 접은 값. | `각도` |
| 중량 | `partIndex` 없으면 전체 합. 부피 mm³ ÷ 1000 × 밀도 = g. 모두 approx. | `부피`, `표면적`, `중량` |

실패 문구 (그대로 사용):

| 상황 | reason |
|---|---|
| 지름·R에 원통/원이 아닌 것 | `원통 면이 아닙니다` |
| 두께에 면이 아닌 것 | `면을 선택하세요` |
| 두께에서 광선이 아무것도 못 맞힘 | `반대편 면을 찾지 못했습니다` |
| 길이에 모서리가 아닌 것 | `모서리를 선택하세요` |
| 각도에 평면/직선이 아닌 것 | `평면이나 직선 모서리를 선택하세요` |
| 중량에서 닫히지 않은 부품 포함 | `닫힌 형상이 아니라 부피를 계산할 수 없습니다` |
| 밀도 ≤ 0 또는 NaN | `밀도를 입력하세요` |

- [ ] **Step 1: 실패하는 테스트 작성** — 합성 형상 사용. Pick은 테스트에서 직접 만든다.

```ts
test('거리: 상자 2×3×4의 대각 꼭짓점 → √29, ΔX 2, ΔY 3, ΔZ 4, approx false', …)
test('거리: 상자의 -X 면과 +X 면 → 2 (면 위 어디를 찍든)', …)
test('거리: 60 떨어진 두 원통의 옆면 → 60 (축 간 거리)', …)
test('same pick twice: 같은 꼭짓점 두 번 → ok, 거리 0', …)
test('지름: makeCylinder(4,25,48) 옆면 → 지름 8.00, 원통 길이 25', …)
test('지름: 1/4 원통 R5 → R 5.00, 지름 라벨 없음', …)
test('지름: 상자 면 → ok false, "원통 면이 아닙니다"', …)
test('두께: 상자 +Z 면 → 4, approx false', …)
test('두께: makeTube(20,15,100,256) 바깥 면 → 5 ± 0.1%, approx true', …)
test('두께: 열린 사각형 → "반대편 면을 찾지 못했습니다"', …)
test('길이: 상자 모서리 → 정확, 원 모서리(r=4) → 2π·4 ± 1e-6, approx false', …)
test('각도: 상자의 이웃한 두 면 → 90, 마주보는 두 면 → 0', …)
test('중량: 상자 10×10×10, 밀도 7.85 → 부피 1000, 중량 7.85 g', …)
test('중량: 열린 사각형 포함 → "닫힌 형상이 아니라 부피를 계산할 수 없습니다"', …)
test('중량: 밀도 0 → "밀도를 입력하세요"', …)
// format.test.ts
test('{12.3456, mm, approx:false} → "12.35 mm"', …)
test('{12.3456, mm, approx:true} → "약 12.35 mm"', …)
test('{1234.5, g} → "1.23 kg" (approx면 "약 1.23 kg"), {999.4, g} → "999.40 g"', …)
test('{30, °} → "30.00°"', …)
```

- [ ] **Step 2:** `npm test -- measure format` → FAIL
- [ ] **Step 3: 구현** (위 두 표대로)
- [ ] **Step 4:** `npm test -- measure format` → PASS
- [ ] **Step 5: Commit** — `feat: measurement tools`

---

### Task 6: STP 읽기와 실제 파일 검증

**Files:**
- Create: `src/io/convert.ts`, `src/io/worker.ts`, `src/io/loadStep.ts`, `tests/helpers/loadFixture.ts`
- Test: `tests/unit/fixtures.test.ts`
- Delete: `tests/unit/spike.test.ts` (여기 테스트가 대체)

**Interfaces:**
- Produces:

```ts
// convert.ts
export const READ_PARAMS  // Task 1에서 통과한 값 (spike-notes.md)
export function toModel(occtResult: unknown): Model   // success=false 또는 메시 0개면 throw new Error('파일을 읽을 수 없습니다')
// loadStep.ts (브라우저)
export const SIZE_WARN_BYTES = 50 * 1024 * 1024;
export function loadStep(file: File): Promise<Model>  // Worker 사용, 실패 시 Error('파일을 읽을 수 없습니다: <이유>')로 reject, Worker가 죽어도 reject
// tests/helpers/loadFixture.ts (node)
export function loadFixture(name: string): Promise<ModelCtx>
export function pickFaceNear(ctx: ModelCtx, point: Vec3): Pick   // point에 가장 가까운 삼각형의 face pick
export function pickEdgeNear(ctx: ModelCtx, point: Vec3): Pick
```

- Worker 메시지: 요청 `{ buffer: ArrayBuffer }`(transfer), 응답 `{ ok: true, model }`(배열 버퍼 transfer) 또는 `{ ok: false, error: string }`. WASM 경로는 `occt-import-js/dist/occt-import-js.wasm?url` import를 `locateFile`로 넘긴다.

- [ ] **Step 1: 실패하는 테스트 작성** — `fixtures.test.ts`, 기대값은 Task 1의 치수와 `expected.json`.

```ts
test('block: bbox 120 × 80 × 25 (0.01)', …)
test('block: 구멍 (30,40) 옆면 → 지름 8.00 (0.01), 원통 길이 25', …)
test('block: 막힌 구멍 (60,20) 옆면 → 지름 12.00, 원통 길이 10', …)
test('block: 필렛 면 → R 5.00, 지름 라벨 없음', …)
test('block: 두 Ø8 구멍 옆면 사이 거리 → 60.00', …)
test('block: 윗면 (10,10,25)에서 두께 → 25.00, approx false', …)
test('block: 길이 120 쪽의 직선 모서리 길이 → 110.00 (필렛 R5 두 개 제외)', …)
test('block: 부피·표면적이 expected의 0.5% 이내, 강 7.85 중량 = 부피/1000×7.85', …)
test('wedge: 빗면과 Y=0 면의 각도 → 30.00 (0.01)', …)
test('tube: 바깥 면 두께 → 5 ± 0.1%, approx true; 부피 0.5% 이내', …)
test('assembly placement: 부품 2개, bbox가 expected와 0.01 이내, 원통 지름 10.00', …)
test('open shell: surface.step은 열리고 bbox 50×50×0, 중량은 ok false', …)
test('metre unit: block_m.step의 bbox 120000 × 80000 × 25000', …)
test('garbage input: "hello" 바이트와 빈 바이트 → toModel이 "파일을 읽을 수 없습니다"로 throw', …)
```

- [ ] **Step 2:** `npm test -- fixtures` → FAIL
- [ ] **Step 3: 구현.** `toModel`은 occt 결과의 mesh 하나를 Part 하나로 옮긴다(이름, 색, `brep_faces` → `faces`). 조립 배치가 좌표에 이미 반영되는지는 Task 1의 `assembly placement`로 확인된 사실을 따른다.
- [ ] **Step 4:** `npm test` → 전체 PASS
- [ ] **Step 5: Commit** — `feat: STEP loading and fixture verification`

---

### Task 7: 3D 화면

**Files:**
- Create: `src/view/scene.ts`
- Modify: `src/main.ts`, `index.html`
- Test: `tests/e2e/view.spec.ts`, `playwright.config.ts`(기기 `Pixel 7`, `webServer: npm run dev`, trace off)

**Interfaces:**
- Consumes: `Model`, `ModelCtx`, `loadStep`.
- Produces:

```ts
export type StdView = 'front' | 'top' | 'right' | 'iso';
export class Viewer {
  constructor(canvas: HTMLCanvasElement)
  setModel(ctx: ModelCtx): void          // 부품별 메시(파일 색, 없으면 회색) + 모서리 선(Topology.edges)
  fit(): void
  setView(v: StdView): void
  project(p: Vec3): { x: number; y: number }      // 캔버스 기준 CSS px
  rayAt(x: number, y: number): { origin: Vec3; dir: Vec3 }
  readonly camera: THREE.Camera; readonly scene: THREE.Scene
  requestRender(): void
  rotateBy(dx: number, dy: number): void; panBy(dx: number, dy: number): void; zoomBy(factor: number, cx: number, cy: number): void
}
```

- 직교 투영 카메라(치수 확인용이라 원근 왜곡 없음). 변화가 있을 때만 다시 그린다. `devicePixelRatio`는 최대 2.
- 테스트용 훅: `window.__stp = { viewer, ctx }` (e2e가 `project`로 3D 점의 화면 위치를 얻는다).
- 임시 UI: `<input type="file" data-testid="file-input" accept=".stp,.step,.STP,.STEP">` 하나와 캔버스.

- [ ] **Step 1: 실패하는 e2e 작성**

```ts
test('block.step을 열면 캔버스에 형상이 그려진다', …)   // setInputFiles 후 __stp.ctx.model.parts.length === 1, 캔버스 중앙 픽셀이 배경색이 아님
test('맞춤 후 bbox의 8개 모서리가 모두 화면 안에 투영된다', …)
test('setView("top") 후 (0,0,25)와 (0,0,0)이 같은 화면 점에 투영된다 (1px)', …)
```

- [ ] **Step 2:** `npm run e2e -- --trace off view` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5: Commit** — `feat: 3D viewer`

---

### Task 8: 자동 붙기와 손가락 조작

**Files:**
- Create: `src/view/picking.ts`, `src/view/gestures.ts`, `src/ui/magnifier.ts`
- Test: `tests/unit/picking.test.ts`, `tests/e2e/gestures.spec.ts`

**Interfaces:**
- Produces:

```ts
// picking.ts — 화면 좌표 기준 순수 함수 (project 함수를 인자로 받아 node에서 테스트 가능)
export const SNAP_PX = 24;
export function pickAt(
  ctx: ModelCtx, ray: { origin: Vec3; dir: Vec3 },
  project: (p: Vec3) => { x: number; y: number }, x: number, y: number,
): Pick | null
// gestures.ts
export interface GestureHandlers {
  onTap(x: number, y: number): void
  onAimMove(x: number, y: number): void     // 길게 눌러 끄는 중
  onAimEnd(x: number, y: number): void      // 손을 뗌 → 선택
  onAimCancel(): void
}
export function attachGestures(canvas: HTMLElement, viewer: Viewer, isMeasuring: () => boolean, h: GestureHandlers): () => void
// magnifier.ts
export class Magnifier { show(x: number, y: number, source: HTMLCanvasElement): void; hide(): void }
```

- `pickAt` 순서: (1) 광선이 맞힌 가장 앞 삼각형을 구한다. 없으면 `null`. (2) 그 부품의 꼭짓점 중 화면 거리 `SNAP_PX` 이내이고 맞은 점보다 뒤로 가려지지 않은 가장 가까운 것 → vertex. (3) 없으면 모서리 폴리라인의 화면상 최근접점이 `SNAP_PX` 이내인 것 → edge(`point`는 폴리라인 위의 3D 최근접점). (4) 없으면 face.
- 조작 구분: 한 손가락, 이동 8px 미만, 300ms 미만 → 탭. 측정 중이고 8px 안 움직인 채 350ms 유지 → 조준 시작(확대창은 손가락 위 80px, 지름 120px, 2배). 그 밖의 한 손가락 끌기 → 회전. 두 손가락 → 확대/이동. 측정 중이 아니면 탭·조준 없음.

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
// picking.test.ts (상자 + 단순 직교 project 함수)
test('꼭짓점에서 10px 떨어진 곳 → vertex pick, 그 꼭짓점 좌표', …)
test('모서리 중간에서 10px → edge pick, point가 모서리 위', …)
test('면 한가운데 → face pick', …)
test('tap on empty space: 형상 밖 → null', …)
test('뒷면에 가려진 꼭짓점에는 붙지 않는다', …)
// gestures.spec.ts
test('측정 중이 아닐 때 한 손가락 끌기는 회전 (project 결과가 바뀜)', …)
test('측정 중 짧은 탭 → onTap 1회, 회전 없음', …)
test('측정 중 400ms 누른 뒤 끌고 떼기 → onAimEnd 1회, 그동안 확대창 보임, 회전 없음', …)
test('측정 중 바로 끌기 → 회전, onTap 없음', …)
```

- [ ] **Step 2:** `npm test -- picking` 과 `npm run e2e -- --trace off gestures` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5: Commit** — `feat: snapping and touch gestures`

---

### Task 9: 화면 구성과 측정 흐름

**Files:**
- Create: `src/ui/app.ts`, `src/ui/toolbar.ts`, `src/ui/results.ts`, `src/ui/styles.css`, `src/view/annotations.ts`
- Modify: `src/main.ts`, `index.html`
- Test: `tests/e2e/measure.spec.ts`

**Interfaces:**
- Consumes: Task 5–8 전부.
- Produces: 스펙 7장의 배치. `data-testid`:

| testid | 요소 |
|---|---|
| `btn-open`, `file-input`, `file-name` | 열기 버튼, 숨긴 입력, 파일 이름 |
| `btn-fit`, `btn-views` | 맞춤, 방향(누르면 정면/윗면/우측면/입체 메뉴: `view-front|top|right|iso`) |
| `tool-distance`, `tool-diameter`, `tool-thickness`, `tool-length`, `tool-angle`, `tool-mass` | 하단 도구. 다시 누르면 해제 |
| `result-bbox` | `전체 120.00 × 80.00 × 25.00 mm` |
| `result-measure` | 현재 측정 결과 또는 실패 문구 또는 안내 문구 |
| `btn-undo`, `btn-clear` | 되돌리기, 지우기 |
| `material-select`, `density-input` | 중량 도구에서만 보임 |
| `loading`, `error-banner`, `size-warning` (`size-continue`, `size-cancel`) | 진행 표시, 오류, 50MB 경고 |

- 흐름: 도구 선택 → 안내 문구(`첫 번째 위치를 탭하세요` / `두 번째 위치를 탭하세요` / `면을 탭하세요` / `모서리를 탭하세요` / `원통 면이나 원 모서리를 탭하세요`) → 필요한 pick 수(거리·각도 2, 나머지 1)가 차면 측정 함수 호출 → `result-measure`에 `라벨 값` 들을 ` · `로 이어 표시(지름은 `Ø8.00 mm`, R은 `R5.00 mm`로 표기) + `annotations`가 `anchors` 선과 대표값 글자를 3D에 표시. 다음 탭은 새 측정을 시작하고 이전 표시는 남는다. `btn-undo`는 마지막 pick 또는 마지막 측정 하나를 지운다. `btn-clear`는 전부.
- 중량 도구는 탭 없이 바로 전체 값을 보인다. 부품이 2개 이상일 때 부품을 탭하면 `선택 부품:` 값을 추가로 보인다. 마지막 재질·밀도는 `localStorage`(try/catch)에 기억.
- 새 파일을 열면 측정·표시를 모두 비운다. 읽기 실패 시 `error-banner`에 문구, 이전 모델은 유지.
- 글자 크기 최소 14px, 누르는 요소 최소 44 × 44px, 하단 도구줄은 `env(safe-area-inset-bottom)` 반영.

- [ ] **Step 1: 실패하는 e2e 작성** (Pixel 7, `__stp.viewer.project`로 탭 위치 계산)

```ts
test('block.step: result-bbox가 "전체 120.00 × 80.00 × 25.00 mm"', …)
test('지름·R: Ø8 구멍 안쪽 면 탭 → result-measure에 "Ø8.00 mm"', …)
test('거리: 윗면에서 두 Ø8 구멍 가장자리(원 모서리) 탭 → "60.00 mm"', …)
test('두께: 윗면 탭 → "25.00 mm"', …)
test('지름·R: 평평한 윗면 탭 → "원통 면이 아닙니다"', …)
test('중량: 강 선택 → 중량이 expected 부피×7.85의 0.5% 이내, "약" 포함; 알루미늄으로 바꾸면 값이 바뀜', …)
test('중량: 직접 입력에 빈 값 → "밀도를 입력하세요"', …)
test('되돌리기는 마지막 측정만, 지우기는 전부 지운다 (annotation 개수로 확인)', …)
test('surface.step: 중량 → "닫힌 형상이 아니라 부피를 계산할 수 없습니다", bbox는 표시', …)
test('깨진 파일: error-banner 표시, 이어서 block.step을 열면 정상', …)
test('50MB 초과 파일(가짜 File 크기): size-warning 표시, 취소하면 읽지 않음', …)
test('화면 가로 넘침 없음: document.documentElement.scrollWidth <= innerWidth', …)
```

- [ ] **Step 2:** `npm run e2e -- --trace off measure` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4:** `npm test && npm run e2e -- --trace off` → 전체 PASS
- [ ] **Step 5: 화면 캡처.** Pixel 7 크기, `deviceScaleFactor: 2`로 block.step을 연 화면과 지름 측정 화면을 `docs/screenshots/`에 저장.
- [ ] **Step 6: Commit** — `feat: UI and measurement flow`

---

### Task 10: 설치·오프라인, 속도, 마무리

**Files:**
- Modify: `vite.config.ts`(vite-plugin-pwa), `index.html`
- Create: `public/icon-192.png`, `public/icon-512.png`, `README.md`
- Test: `tests/e2e/offline.spec.ts`, `tests/e2e/perf.spec.ts`

**Interfaces:**
- Consumes: 완성된 앱.
- Produces: `npm run build` → `dist/`. `npm run preview`로 확인.

- 매니페스트: `name: 'STP 뷰어'`, `short_name: 'STP 뷰어'`, `display: 'standalone'`, `lang: 'ko'`, `start_url: './'`, `scope: './'`. 서비스 워커는 WASM을 포함한 모든 빌드 산출물을 미리 저장(`globPatterns`에 `wasm` 포함, `maximumFileSizeToCacheInBytes`를 WASM 크기 이상으로).
- README(한국어): 무엇인지, 개발 실행법, 빌드, GitHub Pages에 올리는 법(새 저장소로 폴더를 옮긴 뒤 `dist/` 배포), fixture 다시 만드는 법.

- [ ] **Step 1: 실패하는 e2e 작성** — `playwright.config.ts`에 `npm run build && npm run preview`를 쓰는 프로젝트 추가.

```ts
// offline.spec.ts
test('한 번 접속 후 context.setOffline(true) 하고 새로고침해도 block.step을 열어 Ø8.00을 잰다', …)
test('빌드 결과가 하위 경로에서도 동작: dist를 /sub/ 아래에서 서빙해 열기', …)
test('파일을 여는 동안 외부로 나가는 요청이 0건 (page.on("request")로 origin 외 요청 수집)', …)
// perf.spec.ts — CDP Emulation.setCPUThrottlingRate 4
test('block.step 열기 완료까지 15초 미만', …)
test('회전 30프레임의 평균 프레임 시간 50ms 미만', …)
```

- [ ] **Step 2:** `npm run e2e -- --trace off offline perf` → FAIL
- [ ] **Step 3: 구현.** 속도 기준을 못 맞추면 `raycastPart`와 `pickAt`에 부품별 삼각형 격자 가속을 추가한다(다른 최적화는 측정 후 결정).
- [ ] **Step 4:** `npm test && npm run e2e -- --trace off` → 전체 PASS. `npm run build`의 `dist/` 총 크기를 README에 적는다.
- [ ] **Step 5: Commit & push** — `feat: PWA offline support, perf checks, README`

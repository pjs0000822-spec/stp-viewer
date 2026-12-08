# Task 1 spike notes (occt-import-js 위험 확인)

환경: occt-import-js 0.0.23 (node v22, `tests/unit/spike.test.ts`), fixture는 cadquery 2.8.0 (OCCT 7.9)로 생성.

## 결론

스펙 12장의 두 위험 모두 통과. 6.2의 B로 바꿀 필요 없음.

- 면별 삼각형 범위(`brep_faces`)가 모든 mesh에 온다. block은 면 14개.
- Ø8 관통 구멍 면의 꼭짓점 1012개가 축 (30,40,z)/(90,40,z)에서 반지름 4와 최대 7.5e-15 mm 차이. (꼭짓점은 정확히 곡면 위에 놓인다.)
- 부피 오차 0.5% 이내를 brief의 첫 값으로 통과 (아래 표).

## 통과한 읽기 값 (READ_PARAMS) — 그대로 쓴다

```ts
{ linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.001, angularDeflection: 0.1 }
```

`angularDeflection`을 줄일 필요 없었음.

| angularDeflection | block 부피 오차 | tube 부피 오차 | tube 삼각형 수 |
|---|---|---|---|
| 0.5 | +0.0071% | −0.109% | 432 |
| 0.2 | +0.0012% | −0.166% | 432 |
| **0.1 (채택)** | **+0.0003%** | **−0.041%** | **1008** |
| 0.05 | – | – | 2016 |

(0.2가 0.5보다 tube 오차가 큰 것은 linearDeflection과 함께 분할 수가 정해지기 때문. 0.1에서 분할 수가 늘어난다.)

## block.step 변환 시간

`ReadStepFile(block.step, READ_PARAMS)` 한 번(워밍업 뒤, node, 개발 컨테이너 CPU): **68–79 ms** (5회: 77.0, 78.9, 75.0, 74.1, 68.5). 결과 삼각형 2044개, 꼭짓점 2062개. 핸드폰은 이보다 몇 배 느릴 것으로 본다 (Task 10에서 실측).

## 이후 작업이 기대도 되는 사실

### (a) 조립품 배치 변환은 이미 mesh 좌표에 적용되어 있다

`assembly.step`의 원통(원점에서 Z축 방향 r5·길이20을 (100,0,0)으로 옮기고 Y축 90° 회전) mesh의 좌표 범위가 그대로 x 100..120, y −4.998..4.998, z −5..5로 나온다. 상자는 0..10. 따라서 `root` 트리의 변환을 따로 곱할 필요가 없다 (트리에는 변환 행렬이 아예 없다). 전체 bbox = 120 × 14.998 × 15 (expected 120 × 15 × 15, 0.01 이내).

### (b) 결과 모양 (관찰한 그대로)

```ts
{
  success: boolean,
  root: { name: string, meshes: number[], children: Node[] },   // meshes는 아래 배열의 인덱스
  meshes: Array<{
    name: string,                        // 부품 이름 (조립품: "box", "cylinder"; 단일 형상: "Open CASCADE STEP translator 7.9 1" 같은 값)
    color?: [r, g, b],                   // STEP에 색이 없으면 키 자체가 없음 (fixture 모두 없음)
    attributes: {
      position: { array: number[] },     // 평범한 JS Array (Float32Array 아님), xyz 연속, mm
      normal:   { array: number[] },     // 꼭짓점 법선, position과 같은 길이
    },
    index: { array: number[] },          // 평범한 JS Array, 삼각형당 3개
    brep_faces: Array<{ first: number, last: number, color: [r,g,b] | null }>,  // 색이 없으면 color: null
  }>
}
```

- 최상위 키: `success`, `root`, `meshes`. mesh 키: `name`, `attributes`, `index`, `brep_faces` (+ 색이 있을 때만 `color`).
- 조립품은 부품마다 mesh 하나 (assembly.step → 2개). 단일 솔리드/면 파일은 mesh 하나.
- 면만 있는 `surface.step`도 정상 mesh 1개(삼각형 2개, brep_faces 1개)로 온다.
- `block_m.step` (SI_UNIT($,.METRE.))은 `linearUnit: 'millimeter'`로 읽으면 120000 × 80000 × 25000 으로 환산되어 나온다.
- `ReadStepFile(content: Uint8Array, params | null)`. params를 null로 주면 기본 분할(block 삼각형 456개)로 성공.

### (c) brep_faces 범위는 양끝 포함 (inclusive)

`first`, `last`는 **삼각형 인덱스**(index 배열의 3개 단위 번호)이며 양끝 포함. 순서대로 이어 붙으면 `faces[i+1].first === faces[i].last + 1`, 첫 `first === 0`, 마지막 `last === 삼각형 수 − 1`. 예: tube 삼각형 1008개 → 마지막 면 `{first:756, last:1007}`. 테스트가 이것을 모든 mesh에서 확인한다.

## node에서 불러오는 법

```ts
const factory = require('occt-import-js');               // dist/occt-import-js.js (CommonJS)
const wasmPath = require.resolve('occt-import-js/dist/occt-import-js.wasm');
const occt = await factory({ locateFile: () => wasmPath });
```

ESM 테스트에서는 `createRequire(import.meta.url)`로 require를 만든다.

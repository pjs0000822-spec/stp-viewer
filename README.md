# STP 뷰어

휴대폰에서 STEP(.step/.stp) 파일을 열어 돌려 보고, 지름·거리·두께·중량을 재는 웹 앱입니다.
파일은 기기 안에서만 처리하며 서버로 보내지 않습니다. 한 번 접속하면 설치(홈 화면에 추가)하여 오프라인에서도 쓸 수 있습니다.

## 개발 실행

```
npm install
npm run dev        # http://localhost:5173
npm test           # 단위 테스트
npm run e2e -- --trace off   # Playwright e2e (오프라인·속도 테스트는 빌드해서 확인)
```

## 빌드

```
npm run build      # dist/ 생성 (서비스 워커·매니페스트 포함)
npm run preview    # 빌드 결과를 http://localhost:4173 에서 확인
```

`dist/` 전체 크기는 약 8.0 MB(8,266,356 바이트)입니다. 대부분이 STEP 해석용 WASM(약 7 MB)입니다.
경로는 모두 상대 경로(`base: './'`)라서 어느 하위 경로에 올려도 동작합니다.

## GitHub Pages에 올리기

1. 이 `stp-viewer/` 폴더를 새 저장소로 옮깁니다.
2. `npm install && npm run build`
3. `dist/` 폴더의 내용을 Pages로 배포합니다(예: `gh-pages` 브랜치, 또는 Actions에서 `dist/`를 Pages 아티팩트로 업로드).
4. `https://<사용자>.github.io/<저장소>/` 에 접속하면 됩니다. 처음 한 번 온라인으로 열면 이후엔 오프라인에서도 열립니다.

## fixture 다시 만들기

테스트용 STEP 파일은 `fixtures/`에 있으며 다음으로 다시 만듭니다(cadquery 필요).

```
python3 tools/make_fixtures.py
```

앱 아이콘(`public/icon-192.png`, `icon-512.png`)은 `python3 tools/make-icons.py`(Pillow 필요)로 만듭니다.

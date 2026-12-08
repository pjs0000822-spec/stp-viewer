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

`main`에 push하면 `.github/workflows/pages.yml`이 `npm ci` → `npm test`(단위 테스트) → `npm run build`를 거쳐 `dist/`를 GitHub Pages에 배포합니다. e2e 테스트는 무거워서 CI에서 돌리지 않으니 push 전에 직접 `npm run e2e`를 돌려 주세요.

1. 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿉니다(처음 한 번).
2. `main`에 push합니다(또는 Actions 탭에서 "Deploy to GitHub Pages"를 직접 실행).
3. `https://<사용자>.github.io/<저장소>/` 에 접속하면 됩니다. 처음 한 번 온라인으로 열면 이후엔 오프라인에서도 열립니다.

비공개(private) 저장소에서 Pages를 쓰려면 유료 GitHub 요금제(Pro, Team, Enterprise)가 필요합니다. 무료 계정이면 저장소를 공개(public)로 바꿔야 Pages가 켜집니다.

## fixture 다시 만들기

테스트용 STEP 파일은 `fixtures/`에 있으며 다음으로 다시 만듭니다(cadquery 필요).

```
python3 tools/make_fixtures.py
```

앱 아이콘(`public/icon-192.png`, `icon-512.png`)은 `python3 tools/make-icons.py`(Pillow 필요)로 만듭니다.

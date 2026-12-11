# 새 버전 내는 방법

1. `app/` 안의 파일을 고치고, `app/package.json`의 `"version"`을 올려요 (예: 1.1.0 → 1.1.1).
2. 빌드해요. `<runtime>`은 압축을 푼 프로그램 폴더(ClassBoard.exe가 있는 곳)예요.

   ```
   python tools/build_release.py <runtime> dist
   ```

   `dist/`에 `app.asar`, `app.asar.sha256`, `ClassBoard_v<버전>.zip`이 생겨요.
3. 커밋하고 올린 다음 릴리스를 만들어요. 태그는 `v` + 버전이어야 해요.

   ```
   git commit -am "v1.1.1"
   git push
   gh release create v1.1.1 dist/app.asar dist/app.asar.sha256 dist/ClassBoard_v1.1.1.zip --title "v1.1.1" --notes "바뀐 점을 여기에"
   ```

릴리스가 올라가면 각 교실의 보드가 6시간 안에 확인해서 받아 두고,
다음에 켤 때나 밤사이(0~5시)에 적용해요. 릴리스 설명(notes)은 보드 설정 화면에 그대로 보여요.

## 주의

- `app.asar`와 `app.asar.sha256` 두 파일이 모두 있어야 업데이트돼요. 이름을 바꾸면 안 돼요.
- `app/main.js`(시작 파일)는 자동 업데이트로 바뀌지 않아요. 이 파일을 고쳐야 할 때는
  zip을 새로 받아 설치해야 해요.
- 새 버전이 두 번 연속 제대로 켜지지 않으면 보드는 기본 버전으로 돌아가고 그 버전은 건너뛰어요.
  고친 버전을 더 높은 번호로 다시 내면 돼요.
- Electron 런타임(ClassBoard.exe, dll 등)은 저장소에 넣지 않아요. zip 안에만 들어가요.

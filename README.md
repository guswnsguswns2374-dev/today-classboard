# 오늘우리반 (ClassBoard)

교실 전자칠판에 띄워 두는 학급 보드 프로그램이에요 (Windows, Electron).
시간표, 오늘의 급식(나이스), 날씨·미세먼지(Open-Meteo), 학교 행사 달력,
안내사항, 제출현황 체크리스트, 우리반 사진을 한 화면에 보여줘요.

- **설치**: [Releases](https://github.com/guswnsguswns2374-dev/today-classboard/releases/latest)에서 `ClassBoard_v*.zip`을 받아
  압축을 풀고 `ClassBoard.exe`를 실행하세요. 자세한 사용법은 [사용설명서.txt](사용설명서.txt).
- **자동 업데이트**: v1.1.0부터 프로그램이 이 저장소의 최신 릴리스를 확인해서
  스스로 업데이트해요.
- **학급 데이터**: 학생 명단·사진 등은 각 컴퓨터의
  `%APPDATA%\classboard-app`에만 저장되고, 이 저장소에는 올라가지 않아요.

## 폴더 구성

| 경로 | 내용 |
| --- | --- |
| `app/` | 프로그램 본체 (`app.asar`로 묶여 배포돼요) |
| `app/main.js` | 시작 파일. 받아 둔 새 버전이 있으면 그걸 실행하고, 문제가 있으면 기본 버전으로 돌아가요 |
| `app/app-main.js` | Electron 메인 프로세스 (창, 날씨·급식·전북AI, 자동 업데이트) |
| `app/index.html` | 보드 화면 |
| `tools/` | 릴리스 빌드 스크립트 |

새 버전을 내는 방법은 [RELEASING.md](RELEASING.md)를 보세요.

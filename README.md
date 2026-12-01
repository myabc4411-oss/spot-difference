# 틀린그림 돋보기 🔍

틀린그림찾기 화면을 사진 한 장으로 찍으면 두 그림을 겹쳐 다른 곳 후보를 번호로 알려주는 모바일 웹앱(PWA)입니다.
빌드 도구와 외부 라이브러리 없이 정적 파일만으로 동작합니다.

- 앱 주소: https://myabc4411-oss.github.io/spot-difference/

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` / `style.css` / `app.js` | 화면과 동작 |
| `core.js` | 두 그림 정렬과 차이 탐지 엔진 |
| `job.js` / `worker.js` | 화면과 분리된 분석 작업 |
| `sw.js` | 서비스워커 (오프라인 + 자동 업데이트) |
| `manifest.webmanifest`, `icons/` | 설치형 앱 정보와 아이콘 |
| `privacy.html` | 개인정보 처리방침 |
| `PLAY_STORE.md` | 구글 플레이 등록 준비 메모 |
| `.github/workflows/pages.yml` | GitHub Pages 자동 배포 |

## 배포

1. 파일을 전부 올립니다. (`.github`, `.nojekyll`처럼 점으로 시작하는 항목도 포함)
2. 저장소 **Settings → Pages → Source** 를 **GitHub Actions** 로 바꿉니다.
3. `main`에 올리면 자동 배포됩니다. 배포할 때 커밋 해시가 `sw.js`에 들어가 설치된 앱이 새 버전을 감지합니다.

## 뒤로가기

확대 보기·영역 지정 → 결과 → 첫 화면 → 앱 종료 순서입니다. 첫 화면의 "방금 결과 다시 보기"로 돌아갈 수 있어요.

## 정확도

2026-12-01에 찍은 게임 사진 15장(확인한 다른 곳 66개)에서 번호 1~5 안에 45개(68%), 1~8 안에 52개(79%)가 들어왔습니다.
이 사진들에 맞춰 조정한 값이라 새 그림에서는 더 낮을 수 있습니다.

## 로컬에서 확인

```bash
python3 -m http.server 8000   # 후 http://localhost:8000
```
